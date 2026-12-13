"use client";
import type { calories } from "@/lib/analytics";
import { usePeriod } from "@/components/period";
import { useApi } from "@/components/useApi";
import { Card, PageHeader, Stat, State, TableView } from "@/components/ui";
import { ChartView, targetLine, useViz } from "@/components/charts";
import Heatmap from "@/components/Heatmap";
import { dShort, fmt, monthName, signed, addDays } from "@/components/format";

type C = ReturnType<typeof calories>;

export default function CaloriesPage() {
  const { query, version, ready } = usePeriod();
  const { data, loading, error } = useApi<C>(ready ? `/api/stats/calories?${query}` : null, [version]);
  const viz = useViz();
  const d = data;

  return (
    <>
      <PageHeader title="Калорії" />
      <State loading={loading || !viz} error={error} empty={!!d && d.series.length === 0}>
        {d && viz && (
          <>
            <div className="grid stats">
              <Stat label="Середнє за день" value={fmt(d.summary.avg)} unit="ккал" hint={`ціль ${fmt(d.summary.target)} · ${signed(d.summary.avg !== null ? d.summary.avg - d.summary.target : null)}`} />
              <Stat label="Медіана" value={fmt(d.summary.median)} unit="ккал" hint={`мін ${fmt(d.summary.min)} · макс ${fmt(d.summary.max)}`} />
              <Stat label={`У межах ±${d.distribution.band}`} value={`${fmt(d.distribution.withinPct)}%`} hint={`${d.distribution.within} з ${d.distribution.total} днів`} />
              <Stat label="Вище цілі" value={`${fmt(d.distribution.abovePct)}%`} hint={`${d.distribution.above} днів`} />
              <Stat label="Нижче цілі" value={`${fmt(d.distribution.belowPct)}%`} hint={`${d.distribution.below} днів`} />
            </div>

            <div className="section">
              <Card title="Калорії по днях" sub="стовпці — день, лінія — 7-денне середнє, пунктир — ціль">
                <ChartView
                  viz={viz}
                  type="bar"
                  height="tall"
                  data={{
                    labels: d.series.map((x) => dShort(x.date)),
                    datasets: [
                      targetLine(viz, d.series.map((x) => x.target)),
                      { type: "line", label: "Середнє 7 днів", data: d.series.map((x) => x.ma7), borderColor: viz.s2, backgroundColor: viz.s2, order: 0 },
                      { type: "bar", label: "Ккал", data: d.series.map((x) => x.kcal), backgroundColor: viz.s1, maxBarThickness: 22, order: 1 },
                    ],
                  }}
                />
                <TableView
                  columns={["Дата", "Ккал", "Ціль", "Відхилення", "Середнє 7 дн"]}
                  rows={d.series.map((x) => [x.date, fmt(x.kcal), fmt(x.target), signed(x.diff), fmt(x.ma7)])}
                />
              </Card>
            </div>

            <div className="section grid g2">
              <Card title="Середнє по тижнях" sub="тиждень з понеділка">
                <ChartView
                  viz={viz}
                  type="bar"
                  height="short"
                  data={{
                    labels: d.weekly.map((w) => `${dShort(w.week)}–${dShort(addDays(w.week, 6))}`),
                    datasets: [
                      targetLine(viz, d.weekly.map((w) => w.target)),
                      { type: "bar", label: "Середнє ккал", data: d.weekly.map((w) => w.avg), backgroundColor: viz.s1, maxBarThickness: 40, order: 1 },
                    ],
                  }}
                  legend={false}
                />
                <TableView columns={["Тиждень", "Днів", "Середнє ккал", "Білок, г"]} rows={d.weekly.map((w) => [`${w.week}`, w.days, fmt(w.avg), fmt(w.protein)])} />
              </Card>
              <Card title="Середнє по місяцях">
                <ChartView
                  viz={viz}
                  type="bar"
                  height="short"
                  data={{
                    labels: d.monthly.map((m) => monthName(m.month)),
                    datasets: [
                      targetLine(viz, d.monthly.map((m) => m.target)),
                      { type: "bar", label: "Середнє ккал", data: d.monthly.map((m) => m.avg), backgroundColor: viz.s1, maxBarThickness: 48, order: 1 },
                    ],
                  }}
                  legend={false}
                />
                <TableView columns={["Місяць", "Днів", "Середнє ккал"]} rows={d.monthly.map((m) => [monthName(m.month), m.days, fmt(m.avg)])} />
              </Card>
            </div>

            <div className="section grid g2">
              <Card title="Дні відносно цілі" sub={`межа ±${d.distribution.band} ккал`}>
                <ChartView
                  viz={viz}
                  type="doughnut"
                  height="short"
                  data={{
                    labels: ["Нижче цілі", "У межах цілі", "Вище цілі"],
                    datasets: [{
                      data: [d.distribution.below, d.distribution.within, d.distribution.above],
                      backgroundColor: [viz.divLo, viz.axis, viz.divHi],
                      borderColor: viz.surface, borderWidth: 2,
                    }],
                  }}
                  legend
                  options={{ cutout: "62%", plugins: { legend: { position: "right" } } }}
                />
              </Card>
              <Card
                title="Дефіцит і очікувана втрата ваги"
                sub={d.deficit.source === "sheet" ? "дефіцит з колонки deficit_est" : `дефіцит від TDEE ≈ ${fmt(d.deficit.referenceTdee)} ккал (${d.deficit.source === "adaptive" ? "адаптивна оцінка" : "формула"})`}
              >
                <div className="row small" style={{ marginBottom: 8, gap: 18 }}>
                  <span>Сумарний дефіцит: <b className="num">{fmt(d.deficit.total)}</b> ккал</span>
                  <span>Очікувано: <b className="num">{signed(-(d.deficit.expectedLossKg ?? 0), 1)}</b> кг</span>
                  <span>Реально (тренд): <b className="num">{d.deficit.actualLossKg !== null ? signed(-d.deficit.actualLossKg, 1) : "—"}</b> кг</span>
                </div>
                <ChartView
                  viz={viz}
                  type="line"
                  height="short"
                  data={{
                    labels: d.deficit.series.map((x) => dShort(x.date)),
                    datasets: [
                      { label: "Очікувана втрата (7700 ккал ≈ 1 кг)", data: d.deficit.series.map((x) => x.expectedLossKg), borderColor: viz.s2, backgroundColor: viz.s2 },
                      { label: "Реальна втрата за трендом", data: d.deficit.series.map((x) => x.actualLossKg), borderColor: viz.s1, backgroundColor: viz.s1, spanGaps: true },
                    ],
                  }}
                  options={{ scales: { y: { title: { display: true, text: "кг", color: viz.text2 } } } }}
                />
              </Card>
            </div>

            <div className="section">
              <Card title="Календар" sub="колір — відхилення від цілі, наведіть на день для деталей">
                <Heatmap cells={d.heatmap} band={d.distribution.band} />
              </Card>
            </div>
          </>
        )}
      </State>
    </>
  );
}
