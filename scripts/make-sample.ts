/**
 * Генерує тестові дані на 21 день у sample_data/:
 *   food_tracker_sample.xlsx  — три листи «Їжа», «Дні», «Вага»
 *   Food Tracker - Їжа.csv / Дні.csv / Вага.csv
 * Детерміновано (фіксований seed), тож повторний запуск дає ті самі файли.
 *
 *   npm run sample               — останній день = сьогодні
 *   npm run sample -- 2026-12-13 — останній день = вказана дата
 */
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";

const OUT = path.join(process.cwd(), "sample_data");
const DAYS = 21;

let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const jitter = (x: number, p = 0.12) => x * (1 + (rnd() * 2 - 1) * p);
const r1 = (x: number) => Math.round(x * 10) / 10;
const pad = (n: number) => String(n).padStart(2, "0");

type F = [item: string, amount: number, unit: string, kcal: number, p: number, f: number, c: number, fib: number, sug: number, drink?: boolean];
const BREAKFAST: F[] = [
  ["Вівсянка на молоці", 300, "г", 320, 12, 9, 48, 6, 12],
  ["Яєчня з 3 яєць", 3, "шт", 270, 19, 20, 2, 0, 1],
  ["Сирники", 200, "г", 430, 28, 18, 38, 1, 14],
  ["Гречка з молоком", 300, "г", 290, 11, 7, 46, 5, 10],
];
const LUNCH: F[] = [
  ["Борщ", 400, "мл", 260, 10, 11, 30, 6, 10],
  ["Курка з рисом", 350, "г", 560, 42, 12, 66, 2, 1],
  ["Паста болоньєзе", 350, "г", 640, 30, 22, 78, 5, 8],
  ["Вареники з картоплею", 250, "г", 480, 12, 12, 78, 4, 3],
  ["Салат Цезар", 280, "г", 450, 26, 30, 18, 4, 4],
];
const DINNER: F[] = [
  ["Індичка з овочами", 350, "г", 420, 45, 14, 22, 7, 9],
  ["Риба запечена з картоплею", 350, "г", 480, 36, 14, 50, 5, 3],
  ["Омлет з овочами", 250, "г", 330, 22, 22, 9, 3, 5],
  ["Котлета з пюре", 350, "г", 620, 28, 30, 55, 4, 4],
];
const SNACKS: F[] = [
  ["Протеїновий батончик", 60, "г", 210, 20, 7, 18, 4, 3],
  ["Банан", 1, "шт", 105, 1, 0, 27, 3, 14],
  ["Грецький йогурт", 200, "г", 190, 18, 8, 10, 0, 8],
  ["Яблуко", 1, "шт", 80, 0, 0, 21, 4, 16],
  ["Горішки", 40, "г", 250, 7, 21, 8, 3, 2],
  ["Чипси", 70, "г", 380, 5, 24, 36, 3, 1],
];
const DRINKS: F[] = [
  ["Капучино", 300, "мл", 130, 7, 6, 12, 0, 11, true],
  ["Сік апельсиновий", 250, "мл", 115, 2, 0, 26, 0, 21, true],
  ["Кола", 330, "мл", 140, 0, 0, 35, 0, 35, true],
  ["Протеїновий шейк", 400, "мл", 240, 32, 4, 18, 1, 9, true],
];

function main() {
  const endArg = process.argv[2];
  const end = endArg ? new Date(endArg + "T00:00:00Z") : new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const food: Record<string, unknown>[] = [];
  const days: Record<string, unknown>[] = [];
  const weight: Record<string, unknown>[] = [];
  let fid = 1, wid = 1;
  let trueWeight = 109.6;

  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86400000);
    const date = d.toISOString().slice(0, 10);
    const dow = d.getUTCDay(); // 0 — неділя
    const weekend = dow === 0 || dow === 6;
    const entries: { time: string; meal: string; f: F; k: number }[] = [];
    const add = (hour: number, min: number, meal: string, f: F, k = 1) =>
      entries.push({ time: `${pad(hour)}:${pad(min)}`, meal, f, k });

    add(weekend ? 10 : 8, Math.floor(rnd() * 50), "сніданок", pick(BREAKFAST));
    if (rnd() < 0.7) add(weekend ? 10 : 8, 55, "сніданок", pick(DRINKS.slice(0, 1)));
    add(13, Math.floor(rnd() * 50), "обід", pick(LUNCH), weekend ? 1.3 : 1);
    if (rnd() < 0.6) add(16, Math.floor(rnd() * 50), "перекус", pick(SNACKS));
    if (rnd() < 0.35) add(15, 30, "перекус", pick(DRINKS.slice(1)));
    add(19, Math.floor(rnd() * 50), "вечеря", pick(DINNER), weekend ? 1.25 : 1);
    if (weekend ? rnd() < 0.7 : rnd() < 0.25) add(21 + Math.floor(rnd() * 2), Math.floor(rnd() * 59), "перекус", pick(SNACKS.slice(3)));

    const tot = { kcal: 0, p: 0, f: 0, c: 0, fib: 0, sug: 0 };
    for (const e of entries) {
      const [item, amount, unit, kcal, p, f, c, fib, sug, drink] = e.f;
      const k = jitter(e.k * 1.38, 0.1);
      const row = {
        id: `f${String(fid++).padStart(4, "0")}`, date, time: e.time, meal: e.meal, item,
        amount: Math.round(amount * k), unit, kcal: Math.round(kcal * k), protein_g: r1(p * k), fat_g: r1(f * k),
        carbs_g: r1(c * k), fiber_g: r1(fib * k), sugar_g: r1(sug * k), is_drink: drink ? 1 : 0,
        source: rnd() < 0.5 ? "фото" : "етикетка", confidence: rnd() < 0.15 ? "low" : rnd() < 0.5 ? "medium" : "high",
        note: "",
      };
      food.push(row);
      tot.kcal += row.kcal; tot.p += row.protein_g; tot.f += row.fat_g; tot.c += row.carbs_g; tot.fib += row.fiber_g; tot.sug += row.sugar_g;
    }
    entries.sort((a, b) => a.time.localeCompare(b.time));
    const steps = Math.round(jitter(weekend ? 6000 : 9000, 0.35));
    days.push({
      date, kcal_total: tot.kcal, protein_g: r1(tot.p), fat_g: r1(tot.f), carbs_g: r1(tot.c), fiber_g: r1(tot.fib),
      sugar_g: r1(tot.sug), water_ml: Math.round(jitter(2200, 0.3) / 50) * 50, kcal_target: 2450,
      deficit_est: 3000 - tot.kcal, meals_count: new Set(entries.map((e) => e.meal)).size,
      first_meal_time: entries[0].time, last_meal_time: entries.at(-1)!.time, steps, note: weekend ? "вихідний" : "",
    });
    // «справжній» TDEE ≈ 3000 ккал; вага коливається через воду
    trueWeight += (tot.kcal - 3000) / 7700;
    if (rnd() < 0.8) {
      weight.push({ id: `w${String(wid++).padStart(3, "0")}`, date, time: `07:${pad(Math.floor(rnd() * 30))}`, weight_kg: r1(trueWeight + (rnd() * 2 - 1) * 0.6), note: "" });
    }
  }

  fs.mkdirSync(OUT, { recursive: true });
  const sheets: [string, Record<string, unknown>[], string[]][] = [
    ["Їжа", food, ["id", "date", "time", "meal", "item", "amount", "unit", "kcal", "protein_g", "fat_g", "carbs_g", "fiber_g", "sugar_g", "is_drink", "source", "confidence", "note"]],
    ["Дні", days, ["date", "kcal_total", "protein_g", "fat_g", "carbs_g", "fiber_g", "sugar_g", "water_ml", "kcal_target", "deficit_est", "meals_count", "first_meal_time", "last_meal_time", "steps", "note"]],
    ["Вага", weight, ["id", "date", "time", "weight_kg", "note"]],
  ];
  const csvCell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const wb = new ExcelJS.Workbook();
  for (const [name, rows, cols] of sheets) {
    fs.writeFileSync(
      path.join(OUT, `Food Tracker - ${name}.csv`),
      [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n") + "\n",
    );
    const ws = wb.addWorksheet(name);
    ws.addRow(cols);
    for (const r of rows) ws.addRow(cols.map((c) => r[c]));
  }
  return wb.xlsx.writeFile(path.join(OUT, "food_tracker_sample.xlsx")).then(() => {
    console.log(`Згенеровано: ${food.length} записів їжі, ${days.length} днів, ${weight.length} зважувань → ${OUT}`);
  });
}

main();
