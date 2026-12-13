/**
 * Нормалізація і валідація рядків з таблиці «Food Tracker».
 * Кожен конвертер повертає нормалізоване значення або кидає RowError
 * з поясненням українською — воно потрапляє у звіт імпорту.
 */

export class RowError extends Error {}

export type Raw = Record<string, unknown>;
type Converter = (v: unknown) => unknown;

const pad = (n: number) => String(n).padStart(2, "0");

export function isEmpty(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

export function toStr(v: unknown): string | null {
  if (isEmpty(v)) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v).trim();
}

function isoDate(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function toDate(v: unknown): string | null {
  if (isEmpty(v)) return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) throw new RowError("некоректна дата");
    // ExcelJS віддає дати як UTC-момент із «настінними» значеннями
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000); // серійний номер Excel
    return dt.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/);
  if (m) {
    const r = isoDate(+m[1], +m[2], +m[3]);
    if (r) return r;
  }
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); // ДД.ММ.РРРР як запасний варіант
  if (m) {
    const r = isoDate(+m[3], +m[2], +m[1]);
    if (r) return r;
  }
  throw new RowError(`некоректна дата «${s}» (очікується РРРР-ММ-ДД)`);
}

export function toTime(v: unknown): string | null {
  if (isEmpty(v)) return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) throw new RowError("некоректний час");
    return `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  }
  if (typeof v === "number" && v >= 0 && v < 1) {
    const mins = Math.round(v * 1440) % 1440; // частка доби з Excel
    return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
  }
  const s = String(v).trim();
  const m = s.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?$/);
  if (m && +m[1] < 24 && +m[2] < 60) return `${pad(+m[1])}:${m[2]}`;
  throw new RowError(`некоректний час «${s}» (очікується ГГ:ХХ)`);
}

export function toNum(v: unknown): number | null {
  if (isEmpty(v)) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new RowError(`не число: «${v}»`);
    return v;
  }
  const s = String(v).trim().replace(/[\s ]/g, "").replace(",", ".");
  const n = Number(s);
  if (s === "" || !Number.isFinite(n)) throw new RowError(`не число: «${String(v).trim()}»`);
  return n;
}

export function toInt(v: unknown): number | null {
  const n = toNum(v);
  return n === null ? null : Math.round(n);
}

const TRUE_WORDS = new Set(["1", "true", "так", "т", "yes", "y", "да", "+", "x", "✓", "істина", "напій"]);
const FALSE_WORDS = new Set(["0", "false", "ні", "н", "no", "n", "нет", "-", "хибність"]);

export function toBool(v: unknown): number {
  if (isEmpty(v)) return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return v !== 0 ? 1 : 0;
  const s = String(v).trim().toLowerCase();
  if (TRUE_WORDS.has(s)) return 1;
  if (FALSE_WORDS.has(s)) return 0;
  throw new RowError(`некоректне значення is_drink «${v}» (очікується 1/0 або так/ні)`);
}

export function toConfidence(v: unknown): string | null {
  const s = toStr(v);
  return s ? s.toLowerCase() : null;
}

const LOW_WORDS = new Set(["low", "l", "низька", "низький", "низ", "погана", "?", "оцінка", "приблизно"]);

/** Розпізнає «низьку впевненість» у різних форматах: low/низька, 0–1, 1–5, відсотки. */
export function isLowConfidence(conf: string | null | undefined): boolean {
  if (!conf) return false;
  const c = conf.trim().toLowerCase();
  if (LOW_WORDS.has(c)) return true;
  const x = Number(c.replace(",", ".").replace(/%$/, ""));
  if (!Number.isFinite(x)) return false;
  if (c.endsWith("%") || x > 5) return x < 60;
  if (x <= 1) return x < 0.6;
  return x <= 2; // шкала 1–5
}

export const FOOD_COLUMNS: Record<string, Converter> = {
  id: toStr, date: toDate, time: toTime, meal: toStr, item: toStr, amount: toNum, unit: toStr,
  kcal: toNum, protein_g: toNum, fat_g: toNum, carbs_g: toNum, fiber_g: toNum, sugar_g: toNum,
  is_drink: toBool, source: toStr, confidence: toConfidence, note: toStr,
};

export const DAYS_COLUMNS: Record<string, Converter> = {
  date: toDate, kcal_total: toNum, protein_g: toNum, fat_g: toNum, carbs_g: toNum, fiber_g: toNum,
  sugar_g: toNum, water_ml: toNum, kcal_target: toNum, deficit_est: toNum, meals_count: toInt,
  first_meal_time: toTime, last_meal_time: toTime, steps: toInt, note: toStr,
};

export const WEIGHT_COLUMNS: Record<string, Converter> = {
  id: toStr, date: toDate, time: toTime, weight_kg: toNum, note: toStr,
};

const NON_NEGATIVE = new Set([
  "amount", "kcal", "protein_g", "fat_g", "carbs_g", "fiber_g", "sugar_g",
  "kcal_total", "water_ml", "kcal_target", "meals_count", "steps",
]);

export type Row = Record<string, string | number | null>;

function convert(raw: Raw, columns: Record<string, Converter>): Row {
  const out: Row = {};
  const problems: string[] = [];
  for (const [col, conv] of Object.entries(columns)) {
    try {
      const val = conv(raw[col]) as string | number | null;
      if (NON_NEGATIVE.has(col) && typeof val === "number" && val < 0) {
        problems.push(`${col}: від'ємне значення ${val}`);
        continue;
      }
      out[col] = val;
    } catch (e) {
      if (e instanceof RowError) problems.push(`${col}: ${e.message}`);
      else throw e;
    }
  }
  if (problems.length) throw new RowError(problems.join("; "));
  return out;
}

export function validateFood(raw: Raw): Row {
  const row = convert(raw, FOOD_COLUMNS);
  if (!row.id) throw new RowError("немає id");
  if (!row.date) throw new RowError("немає дати");
  if (row.kcal === null) throw new RowError("немає kcal");
  if ((row.kcal as number) > 10000) throw new RowError(`kcal = ${row.kcal} виглядає нереалістично (> 10000)`);
  return row;
}

export function validateDays(raw: Raw): Row {
  const row = convert(raw, DAYS_COLUMNS);
  if (!row.date) throw new RowError("немає дати");
  return row;
}

export function validateWeight(raw: Raw): Row {
  const row = convert(raw, WEIGHT_COLUMNS);
  if (!row.id) throw new RowError("немає id");
  if (!row.date) throw new RowError("немає дати");
  const w = row.weight_kg as number | null;
  if (w === null) throw new RowError("немає weight_kg");
  if (w < 30 || w > 300) throw new RowError(`вага ${w} кг поза межами 30–300`);
  return row;
}
