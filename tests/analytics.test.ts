import { describe, expect, it } from "vitest";
import { openDb } from "../src/lib/db";
import { saveSettings } from "../src/lib/settings";
import * as A from "../src/lib/analytics";
import { addDays } from "../src/lib/dates";

/** Синтетика: TDEE рівно 3000, їмо 2450 → −550 ккал/день ≈ −0,5 кг/тиж. */
function seed(days = 28, tdee = 3000, intake = 2450) {
  const db = openDb(":memory:");
  const start = "2026-11-01";
  let w = 110;
  const insD = db.prepare("INSERT INTO days(date, kcal_total, protein_g, kcal_target, steps, row_hash) VALUES (?, ?, ?, 2450, ?, 'x')");
  const insW = db.prepare("INSERT INTO weight(id, date, time, weight_kg, row_hash) VALUES (?, ?, '07:00', ?, 'x')");
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    insW.run(`w${i}`, d, Math.round(w * 100) / 100);
    insD.run(d, intake, i % 2 ? 150 : 120, 8000);
    w += (intake - tdee) / A.KCAL_PER_KG;
  }
  return db;
}

describe("аналітика", () => {
  it("EMA тягнеться до значень і не змінюється у дні без зважувань", () => {
    const t = A.emaTrend(new Map([["2026-01-01", 100], ["2026-01-03", 110]]), 0.5);
    expect(t.get("2026-01-01")).toBe(100);
    expect(t.get("2026-01-02")).toBe(100);
    expect(t.get("2026-01-03")).toBe(105);
  });

  it("регресія і кореляція", () => {
    expect(A.slope([[0, 0], [1, 2], [2, 4]])).toBeCloseTo(2);
    expect(A.correlation([[1, 1], [2, 2], [3, 3], [4, 4]])).toBeCloseTo(1);
  });

  it("темп ваги ≈ −0,5 кг/тиж", () => {
    const ctx = A.loadCtx(seed());
    expect(A.paceKgPerWeek(ctx, 28)!).toBeCloseTo(-0.5, 1);
    expect(A.paceKgPerWeek(ctx, 14)!).toBeCloseTo(-0.5, 1);
  });

  it("адаптивний TDEE відновлює справжні витрати", () => {
    const ctx = A.loadCtx(seed());
    const t = A.adaptiveTdee(ctx, 28)!;
    expect(t.enough).toBe(true);
    expect(Math.abs(t.tdee! - 3000)).toBeLessThan(30);
  });

  it("TDEE не рахується, якщо даних замало", () => {
    const ctx = A.loadCtx(seed(5));
    expect(A.adaptiveTdee(ctx, 28)!.tdee).toBeNull();
  });

  it("Міффлін–Сан Жеор для налаштувань за замовчуванням", () => {
    const ctx = A.loadCtx(openDb(":memory:"));
    // 10·110 + 6.25·180 − 5·18 + 5 = 2140
    expect(A.mifflin(ctx.s, 110)).toBe(2140);
  });

  it("прогноз досягнення цільової ваги", () => {
    const db = seed();
    saveSettings(db, { target_weight_kg: 100 });
    const ctx = A.loadCtx(db);
    const f = A.forecast(ctx);
    expect(f.status).toBe("ok");
    // ~108 кг тренду, 8 кг при 0,5 кг/тиж ≈ 16 тижнів
    expect(f.weeks!).toBeGreaterThan(12);
    expect(f.weeks!).toBeLessThan(20);
    expect(f.date! > "2027-01-01").toBe(true);
  });

  it("прогноз чесно каже, коли тренду немає", () => {
    const db = seed(28, 2450, 2450);
    saveSettings(db, { target_weight_kg: 100 });
    expect(A.forecast(A.loadCtx(db)).status).toBe("not_trending");
  });

  it("розподіл днів відносно цілі і білок", () => {
    const ctx = A.loadCtx(seed());
    const c = A.calories(ctx, { from: null, to: null });
    expect(c.distribution.within).toBe(28);
    const m = A.macros(ctx, { from: null, to: null });
    expect(m.protein.hitDays).toBe(14);
    expect(m.protein.hitPct).toBe(50);
  });

  it("фільтр періоду", () => {
    const ctx = A.loadCtx(seed());
    const c = A.calories(ctx, { from: "2026-11-10", to: "2026-11-16" });
    expect(c.series).toHaveLength(7);
  });

  it("тижневий звіт містить інсайти", () => {
    const ctx = A.loadCtx(seed());
    const r = A.weekReport(ctx, "2026-11-16");
    expect(r.week.monday).toBe("2026-11-16");
    expect(r.week.days).toBe(7);
    expect(r.insights.length).toBeGreaterThanOrEqual(2);
    expect(r.insights.length).toBeLessThanOrEqual(3);
  });
});
