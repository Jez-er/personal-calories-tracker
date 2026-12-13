/**
 * Усі розрахунки статистики. Кожна публічна функція повертає готові ряди
 * для графіків і агрегати, щоб фронтенд лише малював.
 */
import type { DB } from "./db";
import { getSettings, type Settings } from "./settings";
import { isLowConfidence } from "./validation";
import {
  addDays, diffDays, eachDay, isWeekend, minToTime, mondayOf, monthOf, timeToMin, todayLocal, weekday,
} from "./dates";

export const KCAL_PER_KG = 7700;
export const EMA_ALPHA = 0.15;
export const TARGET_BAND = 100;
export const LATE_FROM = "21:00";

// ---------- базові типи ----------

export interface Day {
  date: string;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  fiber: number | null;
  sugar: number | null;
  water: number | null;
  steps: number | null;
  target: number;
  deficitEst: number | null;
  liquidKcal: number;
  lateKcal: number;
  first: string | null;
  last: string | null;
  entries: number;
}

export interface Period { from: string | null; to: string | null }

interface WeighIn { date: string; time: string | null; weight: number }

export interface Ctx {
  db: DB;
  s: Settings;
  days: Day[]; // уся історія, за датою
  weighIns: WeighIn[];
  dailyWeight: Map<string, number>;
  trend: Map<string, number>; // EMA на кожен календарний день від першого зважування
  firstDate: string | null;
  lastDate: string | null; // останній день з будь-якими даними
}

const r = (x: number | null | undefined, d = 1) =>
  x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d;
const avg = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const sum = (xs: (number | null | undefined)[]) =>
  xs.reduce<number>((a, b) => a + (typeof b === "number" && Number.isFinite(b) ? b : 0), 0);
const pct = (a: number, b: number) => (b ? r((a / b) * 100, 0) : null);

/** Лінійна регресія y(x). Повертає нахил за одиницю x. */
export function slope(points: [number, number][]): number | null {
  if (points.length < 3) return null;
  const n = points.length;
  const mx = points.reduce((a, p) => a + p[0], 0) / n;
  const my = points.reduce((a, p) => a + p[1], 0) / n;
  let num = 0, den = 0;
  for (const [x, y] of points) { num += (x - mx) * (y - my); den += (x - mx) ** 2; }
  return den ? num / den : null;
}

export function correlation(points: [number, number][]): number | null {
  if (points.length < 4) return null;
  const n = points.length;
  const mx = points.reduce((a, p) => a + p[0], 0) / n;
  const my = points.reduce((a, p) => a + p[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of points) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

/** EMA по календарних днях: у дні без зважування тренд не змінюється. */
export function emaTrend(daily: Map<string, number>, alpha = EMA_ALPHA): Map<string, number> {
  const dates = [...daily.keys()].sort();
  const out = new Map<string, number>();
  if (!dates.length) return out;
  let ema = daily.get(dates[0])!;
  for (const d of eachDay(dates[0], dates.at(-1)!)) {
    const w = daily.get(d);
    if (w !== undefined) ema = ema + alpha * (w - ema);
    out.set(d, ema);
  }
  return out;
}

export function mifflin(s: Settings, weightKg: number): number {
  return 10 * weightKg + 6.25 * s.height_cm - 5 * s.age + (s.sex === "f" ? -161 : 5);
}

export const bmi = (weightKg: number, heightCm: number) => weightKg / (heightCm / 100) ** 2;

export function bmiLabel(b: number): string {
  if (b < 18.5) return "нижче норми";
  if (b < 25) return "норма";
  if (b < 30) return "надмірна вага";
  if (b < 35) return "ожиріння I ступеня";
  if (b < 40) return "ожиріння II ступеня";
  return "ожиріння III ступеня";
}

// ---------- завантаження ----------

export function loadCtx(db: DB): Ctx {
  const s = getSettings(db);
  type FoodAgg = {
    date: string; kcal: number; protein: number | null; fat: number | null; carbs: number | null;
    fiber: number | null; sugar: number | null; liquid: number; late: number;
    first: string | null; last: string | null; n: number;
  };
  const foodAgg = new Map(
    (db.prepare(`
      SELECT date, SUM(kcal) kcal, SUM(protein_g) protein, SUM(fat_g) fat, SUM(carbs_g) carbs,
             SUM(fiber_g) fiber, SUM(sugar_g) sugar,
             COALESCE(SUM(CASE WHEN is_drink = 1 THEN kcal END), 0) liquid,
             COALESCE(SUM(CASE WHEN time >= ? THEN kcal END), 0) late,
             MIN(time) first, MAX(time) last, COUNT(*) n
      FROM food GROUP BY date`).all(LATE_FROM) as FoodAgg[]).map((f) => [f.date, f]),
  );
  type DayRow = {
    date: string; kcal_total: number | null; protein_g: number | null; fat_g: number | null;
    carbs_g: number | null; fiber_g: number | null; sugar_g: number | null; water_ml: number | null;
    kcal_target: number | null; deficit_est: number | null; first_meal_time: string | null;
    last_meal_time: string | null; steps: number | null;
  };
  const dayRows = new Map((db.prepare("SELECT * FROM days").all() as DayRow[]).map((d) => [d.date, d]));
  const dates = [...new Set([...foodAgg.keys(), ...dayRows.keys()])].sort();
  const days: Day[] = dates.map((date) => {
    const d = dayRows.get(date);
    const f = foodAgg.get(date);
    const pick = (a: number | null | undefined, b: number | null | undefined) => a ?? b ?? null;
    return {
      date,
      kcal: pick(d?.kcal_total, f?.kcal),
      protein: pick(d?.protein_g, f?.protein),
      fat: pick(d?.fat_g, f?.fat),
      carbs: pick(d?.carbs_g, f?.carbs),
      fiber: pick(d?.fiber_g, f?.fiber),
      sugar: pick(d?.sugar_g, f?.sugar),
      water: d?.water_ml ?? null,
      steps: d?.steps ?? null,
      target: d?.kcal_target ?? s.kcal_target,
      deficitEst: d?.deficit_est ?? null,
      liquidKcal: f?.liquid ?? 0,
      lateKcal: f?.late ?? 0,
      first: f?.first ?? d?.first_meal_time ?? null,
      last: f?.last ?? d?.last_meal_time ?? null,
      entries: f?.n ?? 0,
    };
  });

  const weighIns = (db.prepare("SELECT date, time, weight_kg weight FROM weight ORDER BY date, time").all() as WeighIn[]);
  const byDay = new Map<string, number[]>();
  for (const w of weighIns) byDay.set(w.date, [...(byDay.get(w.date) ?? []), w.weight]);
  const dailyWeight = new Map([...byDay].map(([d, ws]) => [d, ws.reduce((a, b) => a + b, 0) / ws.length]));
  const allDates = [...dates, ...dailyWeight.keys()].sort();
  return {
    db, s, days, weighIns, dailyWeight,
    trend: emaTrend(dailyWeight),
    firstDate: allDates[0] ?? null,
    lastDate: allDates.at(-1) ?? null,
  };
}

const inPeriod = (d: string, p: Period) => (!p.from || d >= p.from) && (!p.to || d <= p.to);
const daysIn = (ctx: Ctx, p: Period) => ctx.days.filter((d) => inPeriod(d.date, p) && d.kcal !== null);

/** Тренд ваги на дату (останнє відоме значення не пізніше дати). */
export function trendAt(ctx: Ctx, date: string): number | null {
  if (ctx.trend.has(date)) return ctx.trend.get(date)!;
  let best: number | null = null;
  for (const [d, v] of ctx.trend) if (d <= date) best = v;
  return best;
}

/** Темп зміни ваги, кг/тиждень: регресія сирих зважувань за останні N днів. */
export function paceKgPerWeek(ctx: Ctx, windowDays: number, end?: string): number | null {
  const last = end ?? [...ctx.dailyWeight.keys()].at(-1);
  if (!last) return null;
  const from = addDays(last, -windowDays + 1);
  const pts: [number, number][] = [...ctx.dailyWeight]
    .filter(([d]) => d >= from && d <= last)
    .map(([d, w]) => [diffDays(from, d), w]);
  if (pts.length < 3 || pts.at(-1)![0] - pts[0][0] < windowDays * 0.5) return null;
  const k = slope(pts);
  return k === null ? null : k * 7;
}

/** Адаптивна оцінка TDEE: середнє споживання − зміна ваги × 7700 / днів. */
export function adaptiveTdee(ctx: Ctx, windowDays: number, end?: string) {
  const lastW = [...ctx.dailyWeight.keys()].at(-1);
  const last = end ?? lastW ?? ctx.lastDate;
  if (!last) return null;
  const from = addDays(last, -windowDays + 1);
  const logged = ctx.days.filter((d) => d.date >= from && d.date <= last && d.kcal !== null);
  const weighs = [...ctx.dailyWeight.keys()].filter((d) => d >= from && d <= last).length;
  const pace = paceKgPerWeek(ctx, windowDays, last);
  const avgIntake = avg(logged.map((d) => d.kcal));
  const enough = logged.length >= windowDays * 0.6 && weighs >= 4 && pace !== null && avgIntake !== null;
  return {
    window: windowDays,
    from, to: last,
    loggedDays: logged.length,
    weighIns: weighs,
    avgIntake: r(avgIntake, 0),
    paceKgPerWeek: r(pace, 2),
    tdee: enough ? r(avgIntake! - (pace! / 7) * KCAL_PER_KG, 0) : null,
    enough,
  };
}

function currentWeight(ctx: Ctx) {
  const lastW = [...ctx.trend.keys()].at(-1);
  return lastW ? { date: lastW, trend: ctx.trend.get(lastW)!, raw: ctx.dailyWeight.get([...ctx.dailyWeight.keys()].at(-1)!)! } : null;
}

function startInfo(ctx: Ctx) {
  const firstW = [...ctx.dailyWeight.keys()][0] ?? null;
  return { date: ctx.s.start_date ?? firstW, weight: ctx.s.start_weight_kg };
}

export function forecast(ctx: Ctx) {
  const cur = currentWeight(ctx);
  const target = ctx.s.target_weight_kg;
  const pace = paceKgPerWeek(ctx, 28) ?? paceKgPerWeek(ctx, 14);
  const planned = ctx.s.pace_kg_per_week;
  const res = {
    target, current: r(cur?.trend, 1), pace: r(pace, 2), plannedPace: planned,
    remainingKg: null as number | null, date: null as string | null, weeks: null as number | null,
    plannedDate: null as string | null, status: "no_target" as
      "no_target" | "no_data" | "reached" | "not_trending" | "ok",
  };
  if (target === null || target === undefined) return res;
  if (!cur) { res.status = "no_data"; return res; }
  const remaining = cur.trend - target;
  res.remainingKg = r(remaining, 1);
  const losing = remaining > 0;
  if (Math.abs(remaining) < 0.3) { res.status = "reached"; return res; }
  if (planned && Math.sign(planned) === (losing ? -1 : 1)) {
    res.plannedDate = addDays(cur.date, Math.round((Math.abs(remaining) / Math.abs(planned)) * 7));
  }
  if (pace === null || Math.abs(pace) < 0.05 || Math.sign(pace) !== (losing ? -1 : 1)) {
    res.status = pace === null ? "no_data" : "not_trending";
    return res;
  }
  const weeks = Math.abs(remaining / pace);
  res.weeks = r(weeks, 1);
  res.date = addDays(cur.date, Math.round(weeks * 7));
  res.status = "ok";
  return res;
}

/** Еталонний TDEE для розрахунку дефіциту, якщо в «Дні» немає deficit_est. */
function referenceTdee(ctx: Ctx) {
  const a = adaptiveTdee(ctx, 28)?.tdee ?? adaptiveTdee(ctx, 14)?.tdee;
  if (a) return { value: a, source: "adaptive" as const };
  const w = currentWeight(ctx)?.trend ?? ctx.s.start_weight_kg;
  return { value: Math.round(mifflin(ctx.s, w) * ctx.s.activity_factor), source: "formula" as const };
}

// ---------- ГОЛОВНА ----------

export function dashboard(ctx: Ctx) {
  const today = todayLocal();
  const byDate = new Map(ctx.days.map((d) => [d.date, d]));
  const hasToday = byDate.get(today)?.kcal != null;
  const anchor = hasToday ? today : (ctx.days.filter((d) => d.kcal !== null).at(-1)?.date ?? today);
  const prev = addDays(anchor, -1);
  const dayCard = (date: string) => {
    const d = byDate.get(date);
    return { date, kcal: r(d?.kcal, 0), target: d?.target ?? ctx.s.kcal_target, diff: d?.kcal != null ? r(d.kcal - d.target, 0) : null };
  };
  const last7 = ctx.days.filter((d) => d.date > addDays(anchor, -7) && d.date <= anchor && d.kcal !== null);
  const prev7 = ctx.days.filter((d) => d.date > addDays(anchor, -14) && d.date <= addDays(anchor, -7) && d.kcal !== null);

  let streak = 0;
  for (let d = anchor; byDate.get(d)?.kcal != null; d = addDays(d, -1)) streak++;

  const cur = currentWeight(ctx);
  const start = startInfo(ctx);
  const spark = ctx.days.filter((d) => d.date > addDays(anchor, -30) && d.date <= anchor);
  const wFrom = cur ? addDays(cur.date, -59) : null;
  return {
    today,
    anchor,
    anchorIsToday: hasToday,
    lastDate: ctx.lastDate,
    current: dayCard(anchor),
    previous: dayCard(prev),
    avg7: { kcal: r(avg(last7.map((d) => d.kcal)), 0), days: last7.length, prevKcal: r(avg(prev7.map((d) => d.kcal)), 0), target: ctx.s.kcal_target },
    weight: cur ? {
      trend: r(cur.trend, 1), raw: r(cur.raw, 1), date: cur.date,
      lost: r(start.weight - cur.trend, 1), startWeight: start.weight, startDate: start.date,
      pace4w: r(paceKgPerWeek(ctx, 28), 2), pace2w: r(paceKgPerWeek(ctx, 14), 2),
    } : null,
    streak,
    forecast: forecast(ctx),
    protein: { avg7: r(avg(last7.map((d) => d.protein)), 0), min: ctx.s.protein_min_g, max: ctx.s.protein_max_g },
    spark: {
      kcal: spark.map((d) => ({ date: d.date, kcal: d.kcal, target: d.target })),
      weight: wFrom ? [...ctx.trend].filter(([d]) => d >= wFrom).map(([date, v]) => ({ date, trend: r(v, 2), raw: r(ctx.dailyWeight.get(date), 1) })) : [],
    },
    counts: {
      food: (ctx.db.prepare("SELECT COUNT(*) n FROM food").get() as { n: number }).n,
      days: ctx.days.length,
      weight: ctx.weighIns.length,
    },
  };
}

// ---------- КАЛОРІЇ ----------

export function calories(ctx: Ctx, p: Period) {
  const all = ctx.days.filter((d) => d.kcal !== null);
  const byDate = new Map(all.map((d) => [d.date, d]));
  const ma7 = (date: string) => avg([...Array(7)].map((_, i) => byDate.get(addDays(date, -i))?.kcal));
  const days = daysIn(ctx, p);
  const series = days.map((d) => ({
    date: d.date, kcal: r(d.kcal, 0), target: d.target, ma7: r(ma7(d.date), 0), diff: r(d.kcal! - d.target, 0),
  }));

  const group = (keyFn: (d: string) => string) => {
    const m = new Map<string, Day[]>();
    for (const d of days) m.set(keyFn(d.date), [...(m.get(keyFn(d.date)) ?? []), d]);
    return [...m].map(([key, ds]) => ({
      key, days: ds.length, avg: r(avg(ds.map((d) => d.kcal)), 0), target: r(avg(ds.map((d) => d.target)), 0),
      protein: r(avg(ds.map((d) => d.protein)), 0),
    }));
  };

  let within = 0, above = 0, below = 0;
  for (const d of days) {
    const diff = d.kcal! - d.target;
    if (Math.abs(diff) <= TARGET_BAND) within++;
    else if (diff > 0) above++;
    else below++;
  }

  const ref = referenceTdee(ctx);
  let cum = 0;
  const startTrend = days.length ? trendAt(ctx, addDays(days[0].date, -1)) ?? trendAt(ctx, days[0].date) : null;
  const deficit = days.map((d) => {
    const def = d.deficitEst ?? ref.value - d.kcal!;
    cum += def;
    const t = trendAt(ctx, d.date);
    return {
      date: d.date, deficit: r(def, 0), cumulative: r(cum, 0),
      expectedLossKg: r(cum / KCAL_PER_KG, 2),
      actualLossKg: startTrend !== null && t !== null && ctx.trend.has(d.date) ? r(startTrend - t, 2) : null,
    };
  });
  const usedEst = days.some((d) => d.deficitEst !== null);

  return {
    series,
    weekly: group(mondayOf).map((g) => ({ ...g, week: g.key })),
    monthly: group(monthOf).map((g) => ({ ...g, month: g.key })),
    distribution: {
      within, above, below, total: days.length, band: TARGET_BAND,
      withinPct: pct(within, days.length), abovePct: pct(above, days.length), belowPct: pct(below, days.length),
    },
    summary: {
      avg: r(avg(days.map((d) => d.kcal)), 0),
      median: r(median(days.map((d) => d.kcal!)), 0),
      min: days.length ? r(Math.min(...days.map((d) => d.kcal!)), 0) : null,
      max: days.length ? r(Math.max(...days.map((d) => d.kcal!)), 0) : null,
      target: ctx.s.kcal_target,
      days: days.length,
    },
    deficit: {
      series: deficit,
      total: r(cum, 0),
      expectedLossKg: r(cum / KCAL_PER_KG, 1),
      actualLossKg: deficit.filter((x) => x.actualLossKg !== null).at(-1)?.actualLossKg ?? null,
      source: usedEst ? "sheet" : ref.source,
      referenceTdee: ref.value,
    },
    heatmap: days.map((d) => ({ date: d.date, kcal: r(d.kcal, 0), diff: r(d.kcal! - d.target, 0), weekday: weekday(d.date) })),
  };
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ---------- МАКРОСИ ----------

export function macros(ctx: Ctx, p: Period) {
  const days = daysIn(ctx, p);
  const series = days.map((d) => ({
    date: d.date,
    protein: r(d.protein, 0), fat: r(d.fat, 0), carbs: r(d.carbs, 0),
    proteinKcal: r((d.protein ?? 0) * 4, 0), fatKcal: r((d.fat ?? 0) * 9, 0), carbsKcal: r((d.carbs ?? 0) * 4, 0),
    fiber: r(d.fiber, 1), sugar: r(d.sugar, 1),
    kcal: r(d.kcal, 0), liquidKcal: r(d.liquidKcal, 0),
    liquidShare: d.kcal ? r((d.liquidKcal / d.kcal) * 100, 1) : null,
  }));
  const pK = sum(days.map((d) => (d.protein ?? 0) * 4));
  const fK = sum(days.map((d) => (d.fat ?? 0) * 9));
  const cK = sum(days.map((d) => (d.carbs ?? 0) * 4));
  const macroTotal = pK + fK + cK;
  const withProtein = days.filter((d) => d.protein !== null);
  const hit = withProtein.filter((d) => d.protein! >= ctx.s.protein_min_g).length;
  const inRange = withProtein.filter((d) => d.protein! >= ctx.s.protein_min_g && d.protein! <= ctx.s.protein_max_g).length;
  const kcalTotal = sum(days.map((d) => d.kcal));
  const liquid = sum(days.map((d) => d.liquidKcal));
  const sugarKcal = sum(days.map((d) => (d.sugar ?? 0) * 4));
  const w = currentWeight(ctx)?.trend ?? ctx.s.start_weight_kg;

  // Напої — з детальних записів
  const conds = ["is_drink = 1"]; const args: string[] = [];
  if (p.from) { conds.push("date >= ?"); args.push(p.from); }
  if (p.to) { conds.push("date <= ?"); args.push(p.to); }
  const drinks = ctx.db.prepare(
    `SELECT item, COUNT(*) n, SUM(kcal) kcal FROM food WHERE ${conds.join(" AND ")} GROUP BY ulower(trim(item)) ORDER BY kcal DESC LIMIT 8`,
  ).all(...args) as { item: string; n: number; kcal: number }[];

  return {
    series,
    split: {
      proteinPct: pct(pK, macroTotal), fatPct: pct(fK, macroTotal), carbsPct: pct(cK, macroTotal),
      proteinG: r(avg(days.map((d) => d.protein)), 0), fatG: r(avg(days.map((d) => d.fat)), 0), carbsG: r(avg(days.map((d) => d.carbs)), 0),
    },
    protein: {
      min: ctx.s.protein_min_g, max: ctx.s.protein_max_g,
      avg: r(avg(withProtein.map((d) => d.protein)), 0),
      perKg: r((avg(withProtein.map((d) => d.protein)) ?? 0) / w, 2),
      hitDays: hit, inRangeDays: inRange, totalDays: withProtein.length,
      hitPct: pct(hit, withProtein.length), inRangePct: pct(inRange, withProtein.length),
    },
    fiber: { avg: r(avg(days.map((d) => d.fiber)), 1), goal: 30, daysOver25: days.filter((d) => (d.fiber ?? 0) >= 25).length },
    sugar: { avg: r(avg(days.map((d) => d.sugar)), 1), sharePct: kcalTotal ? r((sugarKcal / kcalTotal) * 100, 1) : null },
    liquid: {
      avg: r(liquid / (days.length || 1), 0), total: r(liquid, 0),
      sharePct: kcalTotal ? r((liquid / kcalTotal) * 100, 1) : null,
      daysWith: days.filter((d) => d.liquidKcal > 0).length, top: drinks.map((x) => ({ ...x, kcal: r(x.kcal, 0) })),
    },
    days: days.length,
  };
}

// ---------- ВАГА ----------

export function weight(ctx: Ctx, p: Period) {
  const raw = ctx.weighIns.filter((w) => inPeriod(w.date, p)).map((w) => ({ date: w.date, time: w.time, weight: w.weight }));
  const trend = [...ctx.trend].filter(([d]) => inPeriod(d, p)).map(([date, v]) => ({ date, trend: r(v, 2) }));
  const cur = currentWeight(ctx);
  const start = startInfo(ctx);
  const h = ctx.s.height_cm;
  const curW = cur?.trend ?? null;
  const tdee14 = adaptiveTdee(ctx, 14);
  const tdee28 = adaptiveTdee(ctx, 28);
  const bmr = mifflin(ctx.s, curW ?? start.weight);
  const firstInPeriod = trend[0]?.trend ?? null;
  const lastInPeriod = trend.at(-1)?.trend ?? null;

  // тиждень за тижнем: зміна тренду
  const weeks = new Map<string, number[]>();
  for (const t of trend) weeks.set(mondayOf(t.date), [...(weeks.get(mondayOf(t.date)) ?? []), t.trend!]);
  const weekly = [...weeks].map(([week, vs]) => ({ week, start: r(vs[0], 2), end: r(vs.at(-1)!, 2), change: r(vs.at(-1)! - vs[0], 2) }));

  return {
    raw,
    trend,
    current: cur ? { trend: r(cur.trend, 1), raw: r(cur.raw, 1), date: cur.date } : null,
    start,
    lostKg: curW !== null ? r(start.weight - curW, 1) : null,
    periodChange: firstInPeriod !== null && lastInPeriod !== null ? r(lastInPeriod - firstInPeriod, 1) : null,
    pace: { w2: r(paceKgPerWeek(ctx, 14), 2), w4: r(paceKgPerWeek(ctx, 28), 2), planned: ctx.s.pace_kg_per_week },
    bmi: curW !== null ? {
      current: r(bmi(curW, h), 1), start: r(bmi(start.weight, h), 1),
      change: r(bmi(curW, h) - bmi(start.weight, h), 1), label: bmiLabel(bmi(curW, h)),
      normalUpperKg: r(25 * (h / 100) ** 2, 1),
    } : null,
    tdee: {
      adaptive14: tdee14, adaptive28: tdee28,
      bmr: r(bmr, 0),
      sedentary: r(bmr * 1.2, 0),
      light: r(bmr * 1.375, 0),
      settingsFactor: ctx.s.activity_factor,
      formula: r(bmr * ctx.s.activity_factor, 0),
      targetDeficit: tdee28?.tdee ?? tdee14?.tdee ? r((tdee28?.tdee ?? tdee14!.tdee!) - ctx.s.kcal_target, 0) : null,
      targetPaceAtGoal: tdee28?.tdee ?? tdee14?.tdee
        ? r(((ctx.s.kcal_target - (tdee28?.tdee ?? tdee14!.tdee!)) * 7) / KCAL_PER_KG, 2)
        : null,
    },
    forecast: forecast(ctx),
    weekly,
    weighInsCount: raw.length,
  };
}

// ---------- ЗВИЧКИ ----------

export function habits(ctx: Ctx, p: Period) {
  const days = daysIn(ctx, p);
  const conds: string[] = []; const args: string[] = [];
  if (p.from) { conds.push("date >= ?"); args.push(p.from); }
  if (p.to) { conds.push("date <= ?"); args.push(p.to); }
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
  type FoodRow = { date: string; time: string | null; meal: string | null; item: string | null; kcal: number; confidence: string | null };
  const food = ctx.db.prepare(`SELECT date, time, meal, item, kcal, confidence FROM food ${where}`).all(...args) as FoodRow[];
  const foodDays = new Set(food.map((f) => f.date)).size || 1;
  const totalKcal = sum(food.map((f) => f.kcal));

  // дні тижня
  const names = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];
  const byWd = names.map((name, i) => {
    const ds = days.filter((d) => weekday(d.date) === i);
    return { name, avg: r(avg(ds.map((d) => d.kcal)), 0), days: ds.length };
  });
  const weekendAvg = avg(days.filter((d) => isWeekend(d.date)).map((d) => d.kcal));
  const weekdayAvg = avg(days.filter((d) => !isWeekend(d.date)).map((d) => d.kcal));

  // прийоми їжі
  const mealMap = new Map<string, { kcal: number; n: number }>();
  for (const f of food) {
    const m = (f.meal || "без категорії").trim().toLocaleLowerCase("uk");
    const cur = mealMap.get(m) ?? { kcal: 0, n: 0 };
    mealMap.set(m, { kcal: cur.kcal + f.kcal, n: cur.n + 1 });
  }
  const meals = [...mealMap].map(([meal, v]) => ({
    meal, kcal: r(v.kcal, 0), perDay: r(v.kcal / foodDays, 0), entries: v.n, sharePct: pct(v.kcal, totalKcal),
  })).sort((a, b) => b.kcal! - a.kcal!);

  // години
  const hours = [...Array(24)].map((_, h) => ({ hour: h, kcal: 0 }));
  for (const f of food) { const m = timeToMin(f.time); if (m !== null) hours[Math.floor(m / 60)].kcal += f.kcal; }
  const byHour = hours.map((h) => ({ hour: h.hour, perDay: r(h.kcal / foodDays, 0), sharePct: pct(h.kcal, totalKcal) }));

  // пізні калорії
  const lateDays = days.filter((d) => d.lateKcal > 0);
  const late = {
    from: LATE_FROM,
    totalKcal: r(sum(days.map((d) => d.lateKcal)), 0),
    avgPerDay: r(sum(days.map((d) => d.lateKcal)) / (days.length || 1), 0),
    avgOnLateDays: r(avg(lateDays.map((d) => d.lateKcal)), 0),
    daysWith: lateDays.length, totalDays: days.length,
    daysPct: pct(lateDays.length, days.length),
    sharePct: totalKcal ? pct(sum(days.map((d) => d.lateKcal)), totalKcal) : null,
    series: days.map((d) => ({ date: d.date, kcal: r(d.lateKcal, 0) })),
  };

  // вікно харчування
  const windows = days.filter((d) => d.first && d.last).map((d) => {
    const a = timeToMin(d.first)!, b = timeToMin(d.last)!;
    return { date: d.date, first: d.first, last: d.last, firstMin: a, lastMin: b, hours: r((b - a) / 60, 1) };
  });
  const eatingWindow = {
    series: windows,
    avgFirst: minToTime(avg(windows.map((w) => w.firstMin)) !== null ? Math.round(avg(windows.map((w) => w.firstMin))!) : null),
    avgLast: minToTime(avg(windows.map((w) => w.lastMin)) !== null ? Math.round(avg(windows.map((w) => w.lastMin))!) : null),
    avgHours: r(avg(windows.map((w) => w.hours)), 1),
  };

  // топ продуктів
  const items = new Map<string, { item: string; kcal: number; n: number }>();
  for (const f of food) {
    if (!f.item) continue;
    const k = f.item.trim().toLocaleLowerCase("uk");
    const cur = items.get(k) ?? { item: f.item.trim(), kcal: 0, n: 0 };
    items.set(k, { item: cur.item, kcal: cur.kcal + f.kcal, n: cur.n + 1 });
  }
  const itemList = [...items.values()].map((x) => ({ ...x, kcal: r(x.kcal, 0)!, sharePct: pct(x.kcal, totalKcal) }));
  const topByKcal = [...itemList].sort((a, b) => b.kcal - a.kcal).slice(0, 15);
  const topByCount = [...itemList].sort((a, b) => b.n - a.n || b.kcal - a.kcal).slice(0, 15);

  // вода
  const waterDays = days.filter((d) => d.water !== null);
  const water = { series: days.map((d) => ({ date: d.date, ml: d.water })), avg: r(avg(waterDays.map((d) => d.water)), 0), days: waterDays.length };

  // кроки
  const stepDays = days.filter((d) => d.steps !== null);
  const stepsVsKcal = stepDays.map((d) => ({ date: d.date, steps: d.steps!, kcal: r(d.kcal, 0)! }));
  const weekAgg = new Map<string, { steps: number[]; first?: number; last?: number }>();
  for (const d of stepDays) {
    const wk = mondayOf(d.date);
    const e = weekAgg.get(wk) ?? { steps: [] };
    e.steps.push(d.steps!);
    weekAgg.set(wk, e);
  }
  const stepsVsWeight = [...weekAgg].map(([week, e]) => {
    const a = trendAt(ctx, addDays(week, -1)), b = trendAt(ctx, addDays(week, 6));
    return { week, steps: r(avg(e.steps), 0)!, change: a !== null && b !== null ? r(b - a, 2) : null };
  }).filter((x) => x.change !== null && weekAgg.get(x.week)!.steps.length >= 4);
  const steps = {
    avg: r(avg(stepDays.map((d) => d.steps)), 0), days: stepDays.length,
    series: days.map((d) => ({ date: d.date, steps: d.steps })),
    vsKcal: stepsVsKcal,
    vsKcalCorr: r(correlation(stepsVsKcal.map((x) => [x.steps, x.kcal])), 2),
    vsWeight: stepsVsWeight,
    vsWeightCorr: r(correlation(stepsVsWeight.map((x) => [x.steps, x.change!])), 2),
  };

  // впевненість
  const confMap = new Map<string, { n: number; kcal: number }>();
  let lowN = 0, lowKcal = 0;
  for (const f of food) {
    const c = f.confidence ?? "не вказано";
    const cur = confMap.get(c) ?? { n: 0, kcal: 0 };
    confMap.set(c, { n: cur.n + 1, kcal: cur.kcal + f.kcal });
    if (isLowConfidence(f.confidence)) { lowN++; lowKcal += f.kcal; }
  }
  const confidence = {
    breakdown: [...confMap].map(([level, v]) => ({ level, n: v.n, kcal: r(v.kcal, 0), low: isLowConfidence(level === "не вказано" ? null : level) }))
      .sort((a, b) => b.n - a.n),
    lowEntries: lowN, lowEntriesPct: pct(lowN, food.length),
    lowKcal: r(lowKcal, 0), lowKcalPct: pct(lowKcal, totalKcal), total: food.length,
  };

  return {
    byWeekday: byWd,
    weekend: { weekend: r(weekendAvg, 0), weekday: r(weekdayAvg, 0), diff: weekendAvg !== null && weekdayAvg !== null ? r(weekendAvg - weekdayAvg, 0) : null },
    meals, byHour, late, eatingWindow, topByKcal, topByCount, water, steps, confidence,
    days: days.length, entries: food.length,
  };
}

// ---------- ТИЖНЕВИЙ ЗВІТ ----------

function weekSummary(ctx: Ctx, monday: string) {
  const sunday = addDays(monday, 6);
  const ds = ctx.days.filter((d) => d.date >= monday && d.date <= sunday && d.kcal !== null);
  const a = trendAt(ctx, addDays(monday, -1)), b = trendAt(ctx, sunday);
  const lastWeigh = [...ctx.dailyWeight.keys()].filter((d) => d <= sunday).at(-1);
  const weighs = [...ctx.dailyWeight.keys()].filter((d) => d >= monday && d <= sunday).length;
  const within = ds.filter((d) => Math.abs(d.kcal! - d.target) <= TARGET_BAND).length;
  const kcal = sum(ds.map((d) => d.kcal));
  const wkend = ds.filter((d) => isWeekend(d.date)), wkday = ds.filter((d) => !isWeekend(d.date));
  return {
    monday, sunday,
    days: ds.length,
    avgKcal: r(avg(ds.map((d) => d.kcal)), 0),
    totalKcal: r(kcal, 0),
    target: ctx.s.kcal_target,
    withinDays: within,
    aboveDays: ds.filter((d) => d.kcal! - d.target > TARGET_BAND).length,
    belowDays: ds.filter((d) => d.target - d.kcal! > TARGET_BAND).length,
    avgProtein: r(avg(ds.map((d) => d.protein)), 0),
    proteinHitDays: ds.filter((d) => (d.protein ?? 0) >= ctx.s.protein_min_g).length,
    avgFiber: r(avg(ds.map((d) => d.fiber)), 1),
    avgWater: r(avg(ds.map((d) => d.water)), 0),
    avgSteps: r(avg(ds.map((d) => d.steps)), 0),
    lateKcal: r(sum(ds.map((d) => d.lateKcal)), 0),
    lateDays: ds.filter((d) => d.lateKcal > 0).length,
    liquidKcal: r(sum(ds.map((d) => d.liquidKcal)), 0),
    liquidSharePct: kcal ? pct(sum(ds.map((d) => d.liquidKcal)), kcal) : null,
    weekendAvg: r(avg(wkend.map((d) => d.kcal)), 0),
    weekdayAvg: r(avg(wkday.map((d) => d.kcal)), 0),
    weightStart: r(a, 1), weightEnd: r(b, 1),
    weightChange: a !== null && b !== null && lastWeigh && lastWeigh >= monday ? r(b - a, 2) : null,
    weighIns: weighs,
    dailyKcal: [...eachDay(monday, sunday)].map((d) => {
      const x = ds.find((y) => y.date === d);
      return { date: d, kcal: r(x?.kcal, 0), target: x?.target ?? ctx.s.kcal_target, protein: r(x?.protein, 0) };
    }),
  };
}

const fmt = (n: number, d = 0) => n.toLocaleString("uk-UA", { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (n: number, d = 0) => (n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n), d);

export function weekReport(ctx: Ctx, weekStart?: string | null) {
  const lastData = ctx.days.filter((d) => d.kcal !== null).at(-1)?.date ?? todayLocal();
  const monday = mondayOf(weekStart ?? lastData);
  const cur = weekSummary(ctx, monday);
  const prev = weekSummary(ctx, addDays(monday, -7));
  const s = ctx.s;

  type Insight = { score: number; text: string; tone: "good" | "neutral" | "info" };
  const ins: Insight[] = [];
  if (cur.weekendAvg !== null && cur.weekdayAvg !== null && Math.abs(cur.weekendAvg - cur.weekdayAvg) >= 150) {
    const d = cur.weekendAvg - cur.weekdayAvg;
    ins.push({
      score: Math.abs(d) / 100,
      tone: "info",
      text: `У вихідні в середньому ${signed(d)} ккал порівняно з буднями (${fmt(cur.weekendAvg)} проти ${fmt(cur.weekdayAvg)}).` +
        (d > 0 ? " Якщо хочеться рівнішого тижня, можна заздалегідь спланувати один прийом їжі на суботу чи неділю." : ""),
    });
  }
  if (cur.avgKcal !== null) {
    const d = cur.avgKcal - s.kcal_target;
    ins.push({
      score: Math.abs(d) <= TARGET_BAND ? 3 : Math.abs(d) / 150,
      tone: Math.abs(d) <= TARGET_BAND ? "good" : "neutral",
      text: Math.abs(d) <= TARGET_BAND
        ? `Середнє за тиждень — ${fmt(cur.avgKcal)} ккал, практично в цілі (${fmt(s.kcal_target)}). Хороша стабільність.`
        : `Середнє за тиждень — ${fmt(cur.avgKcal)} ккал, це ${signed(d)} від цілі ${fmt(s.kcal_target)}.` +
          (prev.avgKcal !== null ? ` Минулого тижня було ${fmt(prev.avgKcal)}.` : ""),
    });
  }
  if (cur.days && cur.avgProtein !== null) {
    const good = cur.proteinHitDays >= Math.ceil(cur.days * 0.7);
    ins.push({
      score: good ? 2 : 2.5,
      tone: good ? "good" : "neutral",
      text: `Білок: у середньому ${fmt(cur.avgProtein)} г, ціль ${s.protein_min_g}+ г виконана ${cur.proteinHitDays} з ${cur.days} днів.` +
        (good ? "" : " Найпростіше підтягнути — додати білковий перекус (йогурт, сир, яйця)."),
    });
  }
  if (cur.weightChange !== null) {
    const ok = s.pace_kg_per_week < 0 ? cur.weightChange <= 0 : cur.weightChange >= 0;
    ins.push({
      score: 2.2,
      tone: ok ? "good" : "neutral",
      text: `Тренд ваги за тиждень: ${signed(cur.weightChange, 1)} кг (планований темп ${signed(s.pace_kg_per_week, 1)} кг/тиж).` +
        (ok ? "" : " Тижневі коливання — нормальне явище, дивіться на тренд за 2–4 тижні."),
    });
  }
  if (cur.lateDays >= 3 && cur.totalKcal) {
    ins.push({
      score: 1.5 + cur.lateDays / 3,
      tone: "info",
      text: `Пізні калорії (після ${LATE_FROM}) були ${cur.lateDays} з ${cur.days} днів — разом ${fmt(cur.lateKcal ?? 0)} ккал.`,
    });
  }
  if ((cur.liquidSharePct ?? 0) >= 10) {
    ins.push({ score: 1.6, tone: "info", text: `Напої дали ${fmt(cur.liquidSharePct!)}% калорій тижня (${fmt(cur.liquidKcal ?? 0)} ккал).` });
  }
  if (cur.days < 7) {
    ins.push({ score: 7 - cur.days > 2 ? 3 : 0.5, tone: "info", text: `Записи є за ${cur.days} з 7 днів — висновки за тиждень приблизні.` });
  }
  ins.sort((a, b) => b.score - a.score);

  const weeks = [...new Set(ctx.days.map((d) => mondayOf(d.date)))].sort().reverse();
  return { week: cur, prev, insights: ins.slice(0, 3), allInsights: ins, weeks, settings: { kcal_target: s.kcal_target, protein_min_g: s.protein_min_g } };
}

export function parsePeriod(params: URLSearchParams): Period {
  const v = (k: string) => {
    const x = params.get(k);
    return x && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null;
  };
  return { from: v("from"), to: v("to") };
}

export function meta(ctx: Ctx) {
  return { firstDate: ctx.firstDate, lastDate: ctx.lastDate, today: todayLocal(), settings: ctx.s };
}
