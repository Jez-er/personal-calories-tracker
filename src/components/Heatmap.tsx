"use client";
import { addDays, dShort, dWd, fmt, signed } from "./format";

interface Cell { date: string; kcal: number | null; diff: number | null }

/** Колір за відхиленням від цілі: синій — нижче, сірий — у межах ±100, помаранчевий — вище. */
export function diffColor(diff: number | null, band = 100) {
  if (diff === null) return "var(--surface-2)";
  if (Math.abs(diff) <= band) return "var(--div-mid)";
  const strength = Math.min(1, (Math.abs(diff) - band) / 700);
  const pct = Math.round(30 + strength * 70);
  return `color-mix(in oklab, ${diff < 0 ? "var(--div-lo)" : "var(--div-hi)"} ${pct}%, var(--div-mid))`;
}

const WD = ["Пн", "", "Ср", "", "Пт", "", "Нд"];

export default function Heatmap({ cells, band = 100 }: { cells: Cell[]; band?: number }) {
  if (!cells.length) return <div className="empty">Немає даних</div>;
  const map = new Map(cells.map((c) => [c.date, c]));
  const first = cells[0].date, last = cells.at(-1)!.date;
  const wd = (d: string) => (new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7;
  const start = addDays(first, -wd(first));
  const cols: string[][] = [];
  for (let d = start; d <= last; d = addDays(d, 7)) cols.push([...Array(7)].map((_, i) => addDays(d, i)));
  return (
    <div>
      <div className="heatmap" role="img" aria-label="Календар відхилень калорій від цілі">
        <div className="hm-days"><span />{WD.map((w, i) => <span key={i}>{w}</span>)}</div>
        {cols.map((col, ci) => {
          const showMonth = ci === 0 || col[0].slice(5, 7) !== cols[ci - 1][0].slice(5, 7);
          return (
            <div className="hm-col" key={col[0]}>
              <span className="m">{showMonth ? dShort(col[0]).split(" ")[1] : ""}</span>
              {col.map((d) => {
                const c = map.get(d);
                const inRange = d >= first && d <= last;
                return (
                  <div
                    key={d}
                    className={`hm-cell ${c ? "has" : ""}`}
                    style={{ background: c ? diffColor(c.diff, band) : "transparent", outline: inRange && !c ? "1px dashed var(--grid)" : undefined, outlineOffset: -1 }}
                    title={c ? `${dWd(d)}: ${fmt(c.kcal)} ккал (${signed(c.diff)} від цілі)` : inRange ? `${dWd(d)}: немає записів` : ""}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="hm-legend">
        <span>нижче цілі</span>
        {[-800, -500, -250].map((d) => <i key={d} style={{ background: diffColor(d, band) }} />)}
        <i style={{ background: diffColor(0, band) }} title={`у межах ±${band}`} />
        {[250, 500, 800].map((d) => <i key={d} style={{ background: diffColor(d, band) }} />)}
        <span>вище цілі</span>
        <span style={{ marginLeft: 10 }}>· сірий — у межах ±{band} ккал</span>
      </div>
    </div>
  );
}
