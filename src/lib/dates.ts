/** Робота з датами у форматі РРРР-ММ-ДД без часових поясів. */

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, "0");

export const toMs = (d: string) => Date.parse(d + "T00:00:00Z");
export const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => fromMs(toMs(d) + n * DAY);
export const diffDays = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);

/** 0 = понеділок … 6 = неділя */
export const weekday = (d: string) => (new Date(toMs(d)).getUTCDay() + 6) % 7;
export const isWeekend = (d: string) => weekday(d) >= 5;
export const mondayOf = (d: string) => addDays(d, -weekday(d));
export const monthOf = (d: string) => d.slice(0, 7);

export function todayLocal(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

export function* eachDay(from: string, to: string): Generator<string> {
  for (let ms = toMs(from); ms <= toMs(to); ms += DAY) yield fromMs(ms);
}

export const timeToMin = (t: string | null | undefined) => {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
export const minToTime = (m: number | null) =>
  m === null ? null : `${pad(Math.floor(m / 60) % 24)}:${pad(Math.round(m % 60))}`;

export const isValidDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
