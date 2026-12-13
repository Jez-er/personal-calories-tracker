import { describe, expect, it, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import fs from "node:fs";
import path from "node:path";
import { openDb, type DB } from "../src/lib/db";
import { importFiles } from "../src/lib/importer";
import { isLowConfidence, toDate, toTime, toNum } from "../src/lib/validation";

const FOOD_H = "id,date,time,meal,item,amount,unit,kcal,protein_g,fat_g,carbs_g,fiber_g,sugar_g,is_drink,source,confidence,note";
const DAYS_H = "date,kcal_total,protein_g,fat_g,carbs_g,fiber_g,sugar_g,water_ml,kcal_target,deficit_est,meals_count,first_meal_time,last_meal_time,steps,note";
const WEIGHT_H = "id,date,time,weight_kg,note";

const csv = (name: string, lines: string[]) => ({ name, data: Buffer.from(lines.join("\n"), "utf8") });

const foodCsv = (rows: string[]) => csv("Food Tracker - Їжа.csv", [FOOD_H, ...rows]);
const daysCsv = (rows: string[]) => csv("Food Tracker - Дні.csv", [DAYS_H, ...rows]);
const weightCsv = (rows: string[]) => csv("Food Tracker - Вага.csv", [WEIGHT_H, ...rows]);

const BASE_FOOD = [
  "f1,2026-12-01,08:15,сніданок,Вівсянка,300,г,320,12,9,48,6,12,0,фото,high,",
  "f2,2026-12-01,13:00,обід,Борщ,400,мл,260,10,11,30,6,10,0,фото,medium,",
  "f3,2026-12-01,21:30,перекус,Кола,330,мл,140,0,0,35,0,35,1,етикетка,low,",
];
const BASE_DAYS = ["2026-12-01,720,22,20,113,12,57,2000,2450,1500,3,08:15,21:30,8000,"];
const BASE_WEIGHT = ["w1,2026-12-01,07:10,109.4,", "w2,2026-12-02,07:05,109.1,"];

let db: DB;
beforeEach(() => { db = openDb(":memory:"); });

const count = (t: string) => (db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n;

describe("імпорт", () => {
  it("додає всі рядки при першому імпорті", async () => {
    const r = await importFiles(db, [foodCsv(BASE_FOOD), daysCsv(BASE_DAYS), weightCsv(BASE_WEIGHT)]);
    expect(r.sheets.food.added).toBe(3);
    expect(r.sheets.days.added).toBe(1);
    expect(r.sheets.weight.added).toBe(2);
    expect(r.errors).toEqual([]);
    expect(count("food")).toBe(3);
  });

  it("повторний імпорт не створює дублів", async () => {
    const files = [foodCsv(BASE_FOOD), daysCsv(BASE_DAYS), weightCsv(BASE_WEIGHT)];
    await importFiles(db, files);
    const r = await importFiles(db, files);
    expect(r.totals.added).toBe(0);
    expect(r.totals.updated).toBe(0);
    expect(r.totals.unchanged).toBe(6);
    expect(count("food")).toBe(3);
    expect(count("days")).toBe(1);
    expect(count("weight")).toBe(2);
  });

  it("оновлює змінені рядки й додає нові", async () => {
    await importFiles(db, [foodCsv(BASE_FOOD)]);
    const changed = [...BASE_FOOD];
    changed[1] = "f2,2026-12-01,13:00,обід,Борщ зі сметаною,450,мл,330,11,16,31,6,10,0,фото,medium,";
    changed.push("f4,2026-12-02,09:00,сніданок,Яєчня,3,шт,270,19,20,2,0,1,0,фото,high,");
    const r = await importFiles(db, [foodCsv(changed)]);
    expect(r.sheets.food).toMatchObject({ added: 1, updated: 1, unchanged: 2, skipped: 0 });
    const row = db.prepare("SELECT item, kcal FROM food WHERE id = 'f2'").get() as { item: string; kcal: number };
    expect(row).toEqual({ item: "Борщ зі сметаною", kcal: 330 });
  });

  it("«Дні» upsert-яться за датою", async () => {
    await importFiles(db, [daysCsv(BASE_DAYS)]);
    const r = await importFiles(db, [daysCsv(["2026-12-01,900,30,25,120,12,57,2500,2450,1300,4,08:15,21:30,9000,змінено"])]);
    expect(r.sheets.days.updated).toBe(1);
    expect(count("days")).toBe(1);
    expect((db.prepare("SELECT steps FROM days").get() as { steps: number }).steps).toBe(9000);
  });

  it("биті рядки пропускаються з причинами, решта імпортується", async () => {
    const r = await importFiles(db, [
      foodCsv([
        ...BASE_FOOD,
        "f5,2026-13-45,10:00,обід,Суп,300,мл,200,5,5,20,2,2,0,фото,high,", // погана дата
        "f6,2026-12-02,10:00,обід,Суп,300,мл,багато,5,5,20,2,2,0,фото,high,", // текст у kcal
        ",2026-12-02,10:00,обід,Суп,300,мл,200,5,5,20,2,2,0,фото,high,", // без id
        "f7,2026-12-02,25:99,обід,Суп,300,мл,200,5,5,20,2,2,0,фото,high,", // поганий час
        "f8,2026-12-02,10:00,обід,Суп,300,мл,-50,5,5,20,2,2,0,фото,high,", // від'ємні ккал
      ]),
      weightCsv([...BASE_WEIGHT, "w3,2026-12-03,07:00,500,", "w4,2026-12-04,07:00,,"]),
    ]);
    expect(r.sheets.food).toMatchObject({ added: 3, skipped: 5, total: 8 });
    expect(r.sheets.weight).toMatchObject({ added: 2, skipped: 2 });
    const reasons = r.errors.map((e) => e.reason).join(" | ");
    expect(reasons).toContain("некоректна дата");
    expect(reasons).toContain("не число");
    expect(reasons).toContain("немає id");
    expect(reasons).toContain("некоректний час");
    expect(reasons).toContain("від'ємне");
    expect(reasons).toContain("поза межами");
    expect(reasons).toContain("немає weight_kg");
    expect(r.errors.find((e) => e.key === "f6")?.row).toBe(6);
    expect(count("food")).toBe(3);
  });

  it("дубль id у файлі: береться останній рядок і пишеться попередження", async () => {
    const r = await importFiles(db, [foodCsv([...BASE_FOOD, "f1,2026-12-01,08:15,сніданок,Вівсянка велика,400,г,420,15,11,60,8,14,0,фото,high,"])]);
    expect(r.sheets.food).toMatchObject({ added: 3, skipped: 1 });
    expect((db.prepare("SELECT kcal FROM food WHERE id='f1'").get() as { kcal: number }).kcal).toBe(420);
  });

  it("dry-run нічого не записує, але звітує", async () => {
    const r = await importFiles(db, [foodCsv(BASE_FOOD)], { dryRun: true });
    expect(r.sheets.food.added).toBe(3);
    expect(count("food")).toBe(0);
  });

  it("пише історію імпортів", async () => {
    await importFiles(db, [foodCsv(BASE_FOOD)], { source: "web" });
    await importFiles(db, [foodCsv(BASE_FOOD)]);
    const runs = db.prepare("SELECT source, added, unchanged FROM import_runs ORDER BY id").all();
    expect(runs).toEqual([
      { source: "web", added: 3, unchanged: 0 },
      { source: "cli", added: 0, unchanged: 3 },
    ]);
  });

  it("CSV з крапкою з комою, десятковою комою і так/ні", async () => {
    const data = [FOOD_H.replaceAll(",", ";"), "f1;2026-12-01;8:05;сніданок;Сир;200;г;210,5;24;9;6;0;4;ні;фото;high;", "f2;2026-12-01;9:00;сніданок;Сік;250;мл;115;2;0;26;0;21;так;фото;high;"].join("\n");
    const r = await importFiles(db, [{ name: "їжа.csv", data: Buffer.from(data) }]);
    expect(r.sheets.food.added).toBe(2);
    const rows = db.prepare("SELECT id, time, kcal, is_drink FROM food ORDER BY id").all();
    expect(rows).toEqual([
      { id: "f1", time: "08:05", kcal: 210.5, is_drink: 0 },
      { id: "f2", time: "09:00", kcal: 115, is_drink: 1 },
    ]);
  });

  it("xlsx і csv з однаковими даними дають однаковий результат", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Їжа");
    ws.addRow(FOOD_H.split(","));
    for (const line of BASE_FOOD) {
      const c: (string | number | Date)[] = line.split(",");
      c[1] = new Date(Date.UTC(2026, 11, 1)); // справжня дата Excel
      for (const i of [5, 7, 8, 9, 10, 11, 12, 13]) c[i] = Number(c[i]);
      ws.addRow(c);
    }
    const ws2 = wb.addWorksheet("Вага");
    ws2.addRow(WEIGHT_H.split(","));
    ws2.addRow(["w1", "2026-12-01", "07:10", 109.4]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const r1 = await importFiles(db, [{ name: "Food Tracker.xlsx", data: buf }]);
    expect(r1.sheets.food.added).toBe(3);
    expect(r1.sheets.weight.added).toBe(1);
    expect(r1.warnings.some((w) => w.includes("«Дні» не знайдено"))).toBe(true);
    const r2 = await importFiles(db, [foodCsv(BASE_FOOD)]);
    expect(r2.sheets.food.unchanged).toBe(3);
  });

  it("невідомий файл і биті файли не ламають імпорт", async () => {
    const r = await importFiles(db, [
      { name: "notes.txt", data: Buffer.from("hello,world\n1,2") },
      { name: "broken.xlsx", data: Buffer.from("not a zip") },
      foodCsv(BASE_FOOD),
    ]);
    expect(r.sheets.food.added).toBe(3);
    expect(r.warnings.some((w) => w.startsWith("notes.txt"))).toBe(true);
    expect(r.warnings.some((w) => w.startsWith("broken.xlsx"))).toBe(true);
  });

  it("імпортує згенеровані тестові дані з sample_data", async () => {
    const dir = path.join(process.cwd(), "sample_data");
    if (!fs.existsSync(path.join(dir, "food_tracker_sample.xlsx"))) return;
    const r = await importFiles(db, [{ name: "s.xlsx", data: fs.readFileSync(path.join(dir, "food_tracker_sample.xlsx")) }]);
    expect(r.totals.skipped).toBe(0);
    expect(r.sheets.days.added).toBe(21);
  });
});

describe("нормалізація", () => {
  it("дати", () => {
    expect(toDate("2026-12-01")).toBe("2026-12-01");
    expect(toDate("2026-12-01 00:00:00")).toBe("2026-12-01");
    expect(toDate("01.12.2026")).toBe("2026-12-01");
    expect(toDate(46357)).toBe("2026-12-01");
    expect(() => toDate("2026-02-30")).toThrow();
  });
  it("час", () => {
    expect(toTime("8:05")).toBe("08:05");
    expect(toTime(0.5)).toBe("12:00");
    expect(toTime(new Date(Date.UTC(1899, 11, 30, 21, 45)))).toBe("21:45");
    expect(() => toTime("24:00")).toThrow();
  });
  it("числа", () => {
    expect(toNum("1 234,5")).toBe(1234.5);
    expect(toNum("")).toBeNull();
    expect(() => toNum("abc")).toThrow();
  });
  it("низька впевненість", () => {
    expect(isLowConfidence("low")).toBe(true);
    expect(isLowConfidence("низька")).toBe(true);
    expect(isLowConfidence("0.4")).toBe(true);
    expect(isLowConfidence("0.9")).toBe(false);
    expect(isLowConfidence("2")).toBe(true);
    expect(isLowConfidence("4")).toBe(false);
    expect(isLowConfidence("50%")).toBe(true);
    expect(isLowConfidence("high")).toBe(false);
  });
});

describe("SQLite", () => {
  it("ulower працює з кирилицею", () => {
    const db = openDb(":memory:");
    expect((db.prepare("SELECT ulower('Борщ ЇЖА') v").get() as { v: string }).v).toBe("борщ їжа");
  });
});
