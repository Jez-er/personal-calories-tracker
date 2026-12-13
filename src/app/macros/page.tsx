"use client";
import type { macros } from "@/lib/analytics";
import { usePeriod } from "@/components/period";
import { useApi } from "@/components/useApi";
import { BarList, Card, PageHeader, Stat, State, TableView } from "@/components/ui";
import { ChartView, alpha, useViz } from "@/components/charts";
import { dShort, fmt } from "@/components/format";

type M = ReturnType<typeof macros>;

export default function MacrosPage() {
  const { query, version, ready } = usePeriod();
  const { data: d, loading, error } = useApi<M>(ready ? `/api/stats/macros?${query}` : null, [version]);
  const viz = useViz();

  return (
    <>
      <PageHeader title="Макроси" />
      <State loading={loading || !viz} error={error} empty={!!d && d.series.length === 0}>
        {d && viz && (
          <>
            <div className="grid stats">
              <Stat label="Білок, середнє" value={fmt(d.protein.avg)} unit="г" hint={`${fmt(d.protein.perKg, 2)} г/кг · ціль ${d.protein.min}–${d.protein.max}`} />
              <Stat label={`Білок ≥ ${d.protein.min} г`} value={`${fmt(d.protein.hitPct)}%`} hint={`${d.protein.hitDays} з ${d.protein.totalDays} днів`} />
              <Stat label="Клітковина" value={fmt(d.fiber.avg, 1)} unit="г/день" hint={`орієнтир 25–${d.fiber.goal} г · ${d.fiber.daysOver25} днів ≥ 25 г`} />
              <Stat label="Цукор" value={fmt(d.sugar.avg, 1)} unit="г/день" hint={`${fmt(d.sugar.sharePct, 1)}% калорій`} />
              <Stat label="Рідкі калорії" value={fmt(d.liquid.avg)} unit="ккал/день" hint={`${fmt(d.liquid.sharePct, 1)}% від усіх · ${d.liquid.daysWith} днів`} />
            </div>

            <div className="section grid g2">
              <Card title="Б/Ж/В по днях" sub="калорії з кожного макросу" className="span2">
                <ChartView
                  viz={viz}
                  type="bar"
                  height="tall"
                  data={{
                    labels: d.series.map((x) => dShort(x.date)),
                    datasets: [
                      { label: "Білки", data: d.series.map((x) => x.proteinKcal), backgroundColor: viz.s1, borderColor: viz.surface, borderWidth: { top: 2 }, borderRadius: 0, maxBarThickness: 24 },
                      { label: "Жири", data: d.series.map((x) => x.fatKcal), backgroundColor: viz.s2, borderColor: viz.surface, borderWidth: { top: 2 }, borderRadius: 0, maxBarThickness: 24 },
                      { label: "Вуглеводи", data: d.series.map((x) => x.carbsKcal), backgroundColor: viz.s3, borderColor: viz.surface, borderWidth: { top: 2 }, borderRadius: { topLeft: 4, topRight: 4 }, maxBarThickness: 24 },
                    ],
                  }}
                  options={{ scales: { x: { stacked: true }, y: { stacked: true, title: { display: true, text: "ккал", color: viz.text2 } } } }}
                />
                <TableView
                  columns={["Дата", "Білки, г", "Жири, г", "Вуглеводи, г", "Ккал"]}
                  rows={d.series.map((x) => [x.date, fmt(x.protein), fmt(x.fat), fmt(x.carbs), fmt(x.kcal)])}
                />
              </Card>
            </div>

            <div className="section grid g2">
              <Card title="Середній розподіл калорій" sub="частка ккал з білків, жирів і вуглеводів">
                <ChartView
                  viz={viz}
                  type="doughnut"
                  height="short"
                  legend
                  data={{
                    labels: [
                      `Білки ${fmt(d.split.proteinPct)}% · ${fmt(d.split.proteinG)} г`,
                      `Жири ${fmt(d.split.fatPct)}% · ${fmt(d.split.fatG)} г`,
                      `Вуглеводи ${fmt(d.split.carbsPct)}% · ${fmt(d.split.carbsG)} г`,
                    ],
                    datasets: [{ data: [d.split.proteinPct ?? 0, d.split.fatPct ?? 0, d.split.carbsPct ?? 0], backgroundColor: [viz.s1, viz.s2, viz.s3], borderColor: viz.surface, borderWidth: 2 }],
                  }}
                  options={{ cutout: "62%", plugins: { legend: { position: "right" }, tooltip: { callbacks: { label: (c: { label: string }) => c.label } } } }}
                />
              </Card>
              <Card title="Білок проти цілі" sub={`смуга — ціль ${d.protein.min}–${d.protein.max} г; у коридорі ${d.protein.inRangeDays} днів`}>
                <ChartView
                  viz={viz}
                  type="line"
                  height="short"
                  data={{
                    labels: d.series.map((x) => dShort(x.date)),
                    datasets: [
                      { label: `Мінімум ${d.protein.min} г`, data: d.series.map(() => d.protein.min), borderColor: viz.axis, borderWidth: 1, borderDash: [4, 4], pointRadius: 0, fill: false },
                      { label: `Максимум ${d.protein.max} г`, data: d.series.map(() => d.protein.max), borderColor: viz.axis, borderWidth: 1, borderDash: [4, 4], pointRadius: 0, backgroundColor: alpha(viz.s6, 0.1), fill: "-1" },
                      { label: "Білок, г", data: d.series.map((x) => x.protein), borderColor: viz.s1, backgroundColor: viz.s1, pointRadius: 3 },
                    ],
                  }}
                  legend={false}
                />
              </Card>
            </div>

            <div className="section grid g2">
              <Card title="Клітковина і цукор по днях" sub="грами">
                <ChartView
                  viz={viz}
                  type="line"
                  height="short"
                  data={{
                    labels: d.series.map((x) => dShort(x.date)),
                    datasets: [
                      { label: "Клітковина", data: d.series.map((x) => x.fiber), borderColor: viz.s3, backgroundColor: viz.s3 },
                      { label: "Цукор", data: d.series.map((x) => x.sugar), borderColor: viz.s5, backgroundColor: viz.s5 },
                    ],
                  }}
                />
              </Card>
              <Card title="Рідкі калорії (напої)" sub={`разом ${fmt(d.liquid.total)} ккал · ${fmt(d.liquid.sharePct, 1)}% від усіх`}>
                <ChartView
                  viz={viz}
                  type="bar"
                  height="short"
                  legend={false}
                  data={{
                    labels: d.series.map((x) => dShort(x.date)),
                    datasets: [{ label: "Ккал з напоїв", data: d.series.map((x) => x.liquidKcal), backgroundColor: viz.s4, maxBarThickness: 18 }],
                  }}
                />
                {d.liquid.top.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <h3>Найкалорійніші напої</h3>
                    <BarList color="var(--series-4)" items={d.liquid.top.map((x) => ({ name: x.item, value: x.kcal ?? 0, label: `${fmt(x.kcal)} ккал · ${x.n}×` }))} />
                  </div>
                )}
              </Card>
            </div>
          </>
        )}
      </State>
    </>
  );
}
