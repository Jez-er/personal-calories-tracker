import type { DB } from "./db";

export interface Settings {
  height_cm: number;
  age: number;
  sex: "m" | "f";
  start_weight_kg: number;
  /** Дата старту; якщо порожньо — дата першого зважування. */
  start_date: string | null;
  kcal_target: number;
  protein_min_g: number;
  protein_max_g: number;
  target_weight_kg: number | null;
  pace_kg_per_week: number;
  activity_factor: number;
}

export const DEFAULT_SETTINGS: Settings = {
  height_cm: 180,
  age: 18,
  sex: "m",
  start_weight_kg: 110,
  start_date: null,
  kcal_target: 2450,
  protein_min_g: 130,
  protein_max_g: 160,
  target_weight_kg: null,
  pace_kg_per_week: -0.5,
  activity_factor: 1.375,
};

const NULLABLE = new Set<keyof Settings>(["start_date", "target_weight_kg"]);

export function getSettings(db: DB): Settings {
  const s: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of db.prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[]) {
    if (row.key in DEFAULT_SETTINGS) s[row.key] = JSON.parse(row.value);
  }
  return s as unknown as Settings;
}

/** Зберігає лише відомі ключі. Повертає перелік помилок або оновлені налаштування. */
export function saveSettings(db: DB, input: Record<string, unknown>): { settings: Settings; errors: string[] } {
  const errors: string[] = [];
  const clean: Partial<Record<keyof Settings, unknown>> = {};
  for (const [k, raw] of Object.entries(input)) {
    if (!(k in DEFAULT_SETTINGS)) continue;
    const key = k as keyof Settings;
    if (raw === "" || raw === null || raw === undefined) {
      if (NULLABLE.has(key)) clean[key] = null;
      else errors.push(`Поле «${key}» не може бути порожнім`);
      continue;
    }
    if (key === "sex") clean.sex = String(raw).toLowerCase().startsWith("f") ? "f" : "m";
    else if (key === "start_date") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) errors.push("Дата старту має бути у форматі РРРР-ММ-ДД");
      else clean.start_date = String(raw);
    } else {
      const n = Number(String(raw).replace(",", "."));
      if (!Number.isFinite(n)) errors.push(`Поле «${key}» має бути числом`);
      else clean[key] = n;
    }
  }
  if (!errors.length) {
    const stmt = db.prepare(
      "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    );
    db.transaction(() => {
      for (const [k, v] of Object.entries(clean)) stmt.run(k, JSON.stringify(v));
    })();
  }
  return { settings: getSettings(db), errors };
}
