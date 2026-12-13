const MONTHS = ["січ", "лют", "бер", "кві", "тра", "чер", "лип", "сер", "вер", "жов", "лис", "гру"];
const MONTHS_FULL = ["січень", "лютий", "березень", "квітень", "травень", "червень", "липень", "серпень", "вересень", "жовтень", "листопад", "грудень"];
const WD = ["нд", "пн", "вт", "ср", "чт", "пт", "сб"];

export const fmt = (n: number | null | undefined, d = 0) =>
  n === null || n === undefined || !Number.isFinite(n)
    ? "—"
    : n.toLocaleString("uk-UA", { minimumFractionDigits: d, maximumFractionDigits: d });

export const signed = (n: number | null | undefined, d = 0) =>
  n === null || n === undefined ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "±") + fmt(Math.abs(n), d);

const parts = (iso: string) => iso.split("-").map(Number);

/** «5 гру» */
export const dShort = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const [, m, d] = parts(iso);
  return `${d} ${MONTHS[m - 1]}`;
};
/** «5 гру 2026» */
export const dLong = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const [y, m, d] = parts(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
/** «пн, 5 гру» */
export const dWd = (iso: string) => `${WD[new Date(iso + "T00:00:00Z").getUTCDay()]}, ${dShort(iso)}`;
export const monthName = (ym: string) => {
  const [y, m] = parts(ym);
  return `${MONTHS_FULL[m - 1]} ${y}`;
};

export const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

export function todayIso() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}

export const plural = (n: number, one: string, few: string, many: string) => {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
};
export const days = (n: number) => `${n} ${plural(n, "день", "дні", "днів")}`;
