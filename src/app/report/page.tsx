"use client";
import { useState } from "react";
import type { weekReport } from "@/lib/analytics";
import { usePeriod } from "@/components/period";
import { useApi } from "@/components/useApi";
import { Card, PageHeader, State } from "@/components/ui";
import { ChartView, targetLine, useViz } from "@/components/charts";
import { addDays, dLong, dShort, dWd, fmt, signed } from "@/components/format";

type R = ReturnType<typeof weekReport>;
type Wk = R["week"];

const ROWS: { label: string; get: (w: Wk) => number | null; d?: number; unit?: string; lowerIsBetter?: boolean; fmtVal?: (w: Wk) => string }[] = [
  { label: "Днів із записами", get: (w) => w.days, fmtVal: (w) => `${w.days} / 7` },
  { label: "Середні калорії", get: (w) => w.avgKcal, unit: "ккал" },
  { label: "Днів у межах цілі ±100", get: (w) => w.withinDays },
  { label: "Середній білок", get: (w) => w.avgProtein, unit: "г" },
  { label: "Днів з білком у нормі", get: (w) => w.proteinHitDays },
  { label: "Клітковина", get: (w) => w.avgFiber, d: 1, unit: "г/день" },
  { label: "Зміна тренду ваги", get: (w) => w.weightChange, d: 2, unit: "кг", fmtVal: (w) => (w.weightChange === null ? "—" : `${signed(w.weightChange, 2)} кг`) },
  { label: "Пізні калорії (після 21:00)", get: (w) => w.lateKcal, unit: "ккал", fmtVal: (w) => `${fmt(w.lateKcal)} ккал · ${w.lateDays} дн` },
  { label: "Калорії з напоїв", get: (w) => w.liquidKcal, unit: "ккал", fmtVal: (w) => `${fmt(w.liquidKcal)} ккал · ${fmt(w.liquidSharePct, 0)}%` },
  { label: "Вода", get: (w) => w.avgWater, unit: "мл/день" },
  { label: "Кроки", get: (w) => w.avgSteps, unit: "/день" },
  { label: "Вихідні / будні", get: () => null, fmtVal: (w) => `${fmt(w.weekendAvg)} / ${fmt(w.weekdayAvg)} ккал` },
];

export default function ReportPage() {
  const { version } = usePeriod();
  const [week, setWeek] = useState<string | null>(null);
  const { data: d, loading, error } = useApi<R>(`/api/stats/report${week ? `?week=${week}` : ""}`, [version]);
  const viz = useViz();

  const idx = d ? d.weeks.indexOf(d.week.monday) : -1;
  const prevWeek = d ? addDays(d.week.monday, -7) : null;
  const nextWeek = d ? addDays(d.week.monday, 7) : null;

  return (
    <>
      <PageHeader title="Тижневий звіт" period={false} sub={d ? `${dLong(d.week.monday)} — ${dLong(d.week.sunday)}` : undefined}>
        {d && (
          <div className="row">
            <button className="btn secondary" onClick={() => setWeek(prevWeek)} disabled={idx === d.weeks.length - 1}>← Попередній</button>
            <select className="search" style={{ width: "auto" }} value={d.week.monday} onChange={(e) => setWeek(e.target.value)}>
              {d.weeks.map((w) => <option key={w} value={w}>{dShort(w)} – {dShort(addDays(w, 6))}</option>)}
              {!d.weeks.includes(d.week.monday) && <option value={d.week.monday}>{dShort(d.week.monday)}</option>}
            </select>
            <button className="btn secondary" onClick={() => setWeek(nextWeek)} disabled={idx <= 0}>Наступний →</button>
            <button className="btn secondary" onClick={() => window.print()}>Друк</button>
          </div>
        )}
      </PageHeader>
      <State loading={loading || !viz} error={error} empty={!!d && d.weeks.length === 0}>
        {d && viz && (
          <>
            <div className="grid g2">
              <Card title="Головне за тиждень">
                {d.insights.length ? (
                  <ul className="insights">
                    {d.insights.map((i, k) => <li key={k} className={i.tone === "good" ? "good" : ""}>{i.text}</li>)}
                  </ul>
                ) : <p className="muted">Замало даних для висновків.</p>}
              </Card>
              <Card title="Калорії по днях" sub={`ціль ${fmt(d.settings.kcal_target)} ккал`}>
                <ChartView
                  viz={viz}
                  type="bar"
                  height="short"
                  legend={false}
                  data={{
                    labels: d.week.dailyKcal.map((x) => dWd(x.date).split(",")[0]),
                    datasets: [
                      targetLine(viz, d.week.dailyKcal.map((x) => x.target)),
                      { type: "bar", label: "Цей тиждень", data: d.week.dailyKcal.map((x) => x.kcal), backgroundColor: viz.s1, maxBarThickness: 34, order: 1 },
                    ],
                  }}
                />
              </Card>
            </div>

            <div className="section">
              <Card title="Цей тиждень проти минулого" sub={`минулий: ${dShort(d.prev.monday)} – ${dShort(d.prev.sunday)}`}>
                <div className="tbl-scroll">
                  <table className="tbl">
                    <thead><tr><th>Показник</th><th className="n">Цей тиждень</th><th className="n">Минулий</th><th className="n">Різниця</th></tr></thead>
                    <tbody>
                      {ROWS.map((row) => {
                        const a = row.get(d.week), b = row.get(d.prev);
                        const show = (w: Wk) => (row.fmtVal ? row.fmtVal(w) : `${fmt(row.get(w), row.d ?? 0)}${row.unit ? ` ${row.unit}` : ""}`);
                        return (
                          <tr key={row.label}>
                            <td>{row.label}</td>
                            <td className="n"><b>{show(d.week)}</b></td>
                            <td className="n muted">{d.prev.days ? show(d.prev) : "—"}</td>
                            <td className="n">{a !== null && b !== null && d.prev.days ? signed(a - b, row.d ?? 0) : ""}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>

            {d.allInsights.length > d.insights.length && (
              <div className="section">
                <Card title="Ще спостереження">
                  <ul className="insights">
                    {d.allInsights.slice(d.insights.length).map((i, k) => <li key={k} className={i.tone === "good" ? "good" : ""}>{i.text}</li>)}
                  </ul>
                </Card>
              </div>
            )}
          </>
        )}
      </State>
    </>
  );
}
