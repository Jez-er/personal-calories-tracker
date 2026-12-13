/**
 * Ідемпотентний імпорт з .xlsx або .csv у SQLite.
 * Спільний для веб-API (POST /api/import) і CLI (npm run import).
 * Upsert за id (для «Дні» — за date): повторний імпорт нічого не дублює,
 * змінені рядки оновлюються, биті рядки потрапляють у звіт і не ламають імпорт.
 */
import crypto from "node:crypto";
import path from "node:path";
import ExcelJS from "exceljs";
import Papa from "papaparse";
import type { DB } from "./db";
import {
  DAYS_COLUMNS, FOOD_COLUMNS, WEIGHT_COLUMNS, RowError, isEmpty, toStr,
  validateDays, validateFood, validateWeight, type Raw, type Row,
} from "./validation";

export type SheetKey = "food" | "days" | "weight";

interface SheetSpec {
  title: string;
  aliases: string[];
  table: SheetKey;
  key: "id" | "date";
  columns: string[];
  validate: (raw: Raw) => Row;
  signature: string[];
}

export const SHEETS: Record<SheetKey, SheetSpec> = {
  food: {
    title: "Їжа", aliases: ["їжа", "food", "еда", "meals"], table: "food", key: "id",
    columns: Object.keys(FOOD_COLUMNS), validate: validateFood, signature: ["item", "kcal"],
  },
  days: {
    title: "Дні", aliases: ["дні", "days", "дни", "daily"], table: "days", key: "date",
    columns: Object.keys(DAYS_COLUMNS), validate: validateDays, signature: ["kcal_total"],
  },
  weight: {
    title: "Вага", aliases: ["вага", "weight", "вес"], table: "weight", key: "id",
    columns: Object.keys(WEIGHT_COLUMNS), validate: validateWeight, signature: ["weight_kg"],
  },
};
const SHEET_KEYS = Object.keys(SHEETS) as SheetKey[];

export interface SheetStats {
  title: string; found: boolean; total: number;
  added: number; updated: number; unchanged: number; skipped: number;
}
export interface RowIssue { sheet: string; row: number; key: string | null; reason: string }
export interface ImportReport {
  run_id: number | null;
  files: string[];
  dry_run: boolean;
  sheets: Record<SheetKey, SheetStats>;
  totals: { total: number; added: number; updated: number; unchanged: number; skipped: number };
  errors: RowIssue[];
  warnings: string[];
}

interface ParsedSheet { key: SheetKey; source: string; headers: string[]; rows: [number, Raw][] }

// ---------- читання файлів ----------

const normHeader = (h: unknown) => String(h ?? "").trim().toLowerCase().replace(/\s+/g, "_");

function rowsFromMatrix(matrix: unknown[][]): { headers: string[]; rows: [number, Raw][] } {
  const headerIdx = matrix.findIndex((r) => r.some((c) => !isEmpty(c)));
  if (headerIdx < 0) return { headers: [], rows: [] };
  const headers = matrix[headerIdx].map(normHeader);
  const rows: [number, Raw][] = [];
  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const cells = matrix[i] ?? [];
    if (cells.every((c) => isEmpty(c))) continue;
    const rec: Raw = {};
    headers.forEach((h, j) => { if (h) rec[h] = cells[j] ?? null; });
    rows.push([i + 1, rec]); // номер рядка як у таблиці (1 — заголовок)
  }
  return { headers, rows };
}

function sheetByName(name: string): SheetKey | null {
  const n = name.trim().toLowerCase();
  for (const k of SHEET_KEYS) if (SHEETS[k].aliases.includes(n)) return k;
  // «Food Tracker - Їжа.csv»
  for (const k of SHEET_KEYS) if (SHEETS[k].aliases.some((a) => n.includes(a))) return k;
  return null;
}

function sheetByHeaders(headers: string[]): SheetKey | null {
  for (const k of SHEET_KEYS) if (SHEETS[k].signature.every((s) => headers.includes(s))) return k;
  return null;
}

/** Розгортає складні значення клітинок ExcelJS (формули, rich text, посилання). */
function cellValue(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (v instanceof Date || typeof v !== "object") return v;
  const o = v as Record<string, unknown>;
  if ("result" in o) return cellValue(o.result);
  if ("richText" in o) return (o.richText as { text: string }[]).map((t) => t.text).join("");
  if ("text" in o) return o.text;
  if ("error" in o) return null;
  return String(v);
}

export async function readXlsx(data: Buffer | Uint8Array): Promise<{ name: string; headers: string[]; rows: [number, Raw][] }[]> {
  const wb = new ExcelJS.Workbook();
  // @ts-expect-error — типи ExcelJS очікують старий Buffer
  await wb.xlsx.load(data);
  const out = [];
  for (const ws of wb.worksheets) {
    const matrix: unknown[][] = [];
    for (let r = 1; r <= ws.rowCount; r++) {
      const vals = ws.getRow(r).values as unknown[];
      matrix.push(Array.isArray(vals) ? Array.from(vals.slice(1), cellValue) : []);
    }
    out.push({ name: ws.name, ...rowsFromMatrix(matrix) });
  }
  return out;
}

export function readCsv(data: Buffer | Uint8Array): { headers: string[]; rows: [number, Raw][] } {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    text = new TextDecoder("windows-1251").decode(data);
  }
  text = text.replace(/^﻿/, "");
  const parsed = Papa.parse<string[]>(text, { delimitersToGuess: [",", ";", "\t"], skipEmptyLines: false });
  return rowsFromMatrix(parsed.data);
}

// ---------- запис у БД ----------

export function rowHash(row: Row, columns: string[]): string {
  return crypto.createHash("sha1").update(JSON.stringify(columns.map((c) => row[c] ?? null))).digest("hex");
}

type UpsertResult = "added" | "updated" | "unchanged";

function makeUpserter(db: DB, spec: SheetSpec) {
  const { table, key, columns } = spec;
  const nonKey = columns.filter((c) => c !== key);
  const select = db.prepare(`SELECT row_hash FROM ${table} WHERE ${key} = ?`);
  const insert = db.prepare(
    `INSERT INTO ${table} (${columns.join(", ")}, row_hash) VALUES (${columns.map(() => "?").join(", ")}, ?)`,
  );
  const update = db.prepare(
    `UPDATE ${table} SET ${nonKey.map((c) => `${c} = ?`).join(", ")}, row_hash = ?, updated_at = datetime('now') WHERE ${key} = ?`,
  );
  return (row: Row): UpsertResult => {
    const h = rowHash(row, columns);
    const existing = select.get(row[key]) as { row_hash: string } | undefined;
    if (existing?.row_hash === h) return "unchanged";
    if (existing) {
      update.run(...nonKey.map((c) => row[c] ?? null), h, row[key]);
      return "updated";
    }
    insert.run(...columns.map((c) => row[c] ?? null), h);
    return "added";
  };
}

function processSheet(db: DB, sheet: ParsedSheet, report: ImportReport): void {
  const spec = SHEETS[sheet.key];
  const stats = report.sheets[sheet.key];
  stats.found = true;
  if (!sheet.headers.includes(spec.key)) {
    report.warnings.push(`${sheet.source}: лист «${spec.title}» без обов'язкової колонки «${spec.key}» — пропущено.`);
    stats.total += sheet.rows.length;
    stats.skipped += sheet.rows.length;
    return;
  }
  const unknown = sheet.headers.filter((h) => h && !spec.columns.includes(h));
  if (unknown.length) {
    report.warnings.push(`${sheet.source}: лист «${spec.title}» — невідомі колонки проігноровано: ${unknown.join(", ")}.`);
  }
  const valid = new Map<string, { line: number; row: Row }>();
  for (const [line, raw] of sheet.rows) {
    stats.total++;
    let row: Row;
    try {
      row = spec.validate(raw);
    } catch (e) {
      if (!(e instanceof RowError)) throw e;
      stats.skipped++;
      let key: string | null = null;
      try { key = toStr(raw[spec.key]); } catch { /* ignore */ }
      report.errors.push({ sheet: spec.title, row: line, key, reason: e.message });
      continue;
    }
    const k = String(row[spec.key]);
    const prev = valid.get(k);
    if (prev) {
      stats.skipped++;
      report.errors.push({
        sheet: spec.title, row: prev.line, key: k,
        reason: `дублікат ${spec.key} у файлі (також рядок ${line}) — взято останній`,
      });
    }
    valid.set(k, { line, row });
  }
  const upsert = makeUpserter(db, spec);
  for (const { row } of valid.values()) stats[upsert(row)]++;
}

export async function importFiles(
  db: DB,
  files: { name: string; data: Buffer | Uint8Array }[],
  opts: { source?: string; dryRun?: boolean } = {},
): Promise<ImportReport> {
  const dryRun = !!opts.dryRun;
  const report: ImportReport = {
    run_id: null,
    files: files.map((f) => f.name),
    dry_run: dryRun,
    sheets: Object.fromEntries(
      SHEET_KEYS.map((k) => [k, { title: SHEETS[k].title, found: false, total: 0, added: 0, updated: 0, unchanged: 0, skipped: 0 }]),
    ) as Record<SheetKey, SheetStats>,
    totals: { total: 0, added: 0, updated: 0, unchanged: 0, skipped: 0 },
    errors: [],
    warnings: [],
  };

  // 1. Розбір файлів (асинхронно, поза транзакцією)
  const parsed: ParsedSheet[] = [];
  for (const f of files) {
    const ext = path.extname(f.name).toLowerCase();
    try {
      if (ext === ".xlsx" || ext === ".xlsm") {
        const sheets = await readXlsx(f.data);
        let any = false;
        for (const s of sheets) {
          const key = sheetByName(s.name) ?? sheetByHeaders(s.headers);
          if (!key) continue;
          any = true;
          parsed.push({ key, source: `${f.name} / ${s.name}`, headers: s.headers, rows: s.rows });
        }
        if (!any) report.warnings.push(`${f.name}: не знайдено листів «Їжа», «Дні» або «Вага».`);
      } else if (ext === ".csv" || ext === ".tsv" || ext === ".txt") {
        const { headers, rows } = readCsv(f.data);
        const key = sheetByHeaders(headers) ?? sheetByName(path.basename(f.name, ext));
        if (!key) {
          report.warnings.push(`${f.name}: не вдалося визначити лист (ні за колонками, ні за назвою файлу) — пропущено.`);
          continue;
        }
        parsed.push({ key, source: f.name, headers, rows });
      } else {
        report.warnings.push(`${f.name}: непідтримуваний формат (потрібен .xlsx або .csv).`);
      }
    } catch (e) {
      report.warnings.push(`${f.name}: не вдалося прочитати файл (${(e as Error).message}).`);
    }
  }

  // 2. Запис однією транзакцією; при dry-run — відкат
  const DRY = Symbol("dry-run");
  try {
    db.transaction(() => {
      for (const s of parsed) processSheet(db, s, report);
      if (dryRun) throw DRY;
    })();
  } catch (e) {
    if (e !== DRY) throw e;
  }

  for (const k of SHEET_KEYS) {
    const s = report.sheets[k];
    if (!s.found) report.warnings.push(`Лист «${s.title}» не знайдено у файлах.`);
    for (const f of ["total", "added", "updated", "unchanged", "skipped"] as const) report.totals[f] += s[f];
  }

  const t = report.totals;
  const res = db
    .prepare(
      `INSERT INTO import_runs(source, filenames, dry_run, added, updated, unchanged, skipped, report)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(opts.source ?? "cli", JSON.stringify(report.files), dryRun ? 1 : 0, t.added, t.updated, t.unchanged, t.skipped, "{}");
  report.run_id = Number(res.lastInsertRowid);
  db.prepare("UPDATE import_runs SET report = ? WHERE id = ?").run(JSON.stringify(report), report.run_id);
  return report;
}

export function formatReport(r: ImportReport): string {
  const L: string[] = [];
  L.push(`${r.dry_run ? "ПРОБНИЙ ПРОГІН (нічого не записано)" : "Імпорт завершено"}. Файли: ${r.files.join(", ")}`);
  L.push("");
  const row = (a: string, ...n: (string | number)[]) =>
    a.padEnd(8) + n.map((x, i) => String(x).padStart([8, 9, 10, 10, 11][i])).join("");
  L.push(row("Лист", "рядків", "додано", "оновлено", "без змін", "пропущено"));
  for (const s of Object.values(r.sheets)) {
    if (s.found) L.push(row(s.title, s.total, s.added, s.updated, s.unchanged, s.skipped));
  }
  const t = r.totals;
  L.push(row("Разом", t.total, t.added, t.updated, t.unchanged, t.skipped));
  if (r.warnings.length) L.push("", "Попередження:", ...r.warnings.map((w) => `  • ${w}`));
  if (r.errors.length) {
    L.push("", "Пропущені рядки:");
    for (const e of r.errors) L.push(`  • ${e.sheet}, рядок ${e.row}${e.key ? ` [${e.key}]` : ""}: ${e.reason}`);
  }
  return L.join("\n");
}
