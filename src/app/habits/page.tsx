"use client";
import type { habits } from "@/lib/analytics";
import { usePeriod } from "@/components/period";
import { useApi } from "@/components/useApi";
import { BarList, Card, PageHeader, Stat, State, TableView } from "@/components/ui";
import { ChartView, alpha, useViz } from "@/components/charts";
import { dShort, fmt, signed } from "@/components/format";

type H = ReturnType<typeof habits>;

const corrText = (r: number | null) => {
  if (r === null) return "замало даних";
  const a = Math.abs(r);
  const s = a < 0.2 ? "зв'язку майже немає" : a < 0.4 ? "слабкий зв'язок" : a < 0.7 ? "помірний зв'язок" : "сильний зв'язок";
  return `r = ${fmt(r, 2)} — ${s}`;
};

const minToLabel = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;

export default function HabitsPage() {
  const { query, version, ready } = usePeriod();
  const { data: d, loading, error } = useApi<H>(ready ? `/api/stats/habits?${query}` : null, [version]);
  const viz = useViz();

  return (
    <>
      <PageHeader title="Звички і паттерни" />
      <State loading={loading || !viz} error={error} empty={!!d && d.days === 0}>
        {d && viz && (
          <>
            <div className="grid stats">
              <Stat label="Вихідні проти буднів" value={signed(d.weekend.diff)} unit="ккал" hint={`вихідні ${fmt(d.weekend.weekend)} · будні ${fmt(d.weekend.weekday)}`} />
              <Stat label={`Пізні калорії (після ${d.late.from})`} value={`${fmt(d.late.daysPct)}%`} unit="днів" hint={`${d.late.daysWith} з ${d.late.totalDays} днів · ${fmt(d.late.sharePct)}% ккал`} />
              <Stat label="Вікно харчування" value={fmt(d.eatingWindow.avgHours, 1)} unit="год" hint={`перший прийом ~${d.eatingWindow.avgFirst ?? "—"} · останній ~${d.eatingWindow.avgLast ?? "—"}`} />
              <Stat label="Вода" value={fmt(d.water.avg)} unit="мл/день" hint={`дані за ${d.water.days} днів`} />
              <Stat label="Кроки" value={fmt(d.steps.avg)} unit="/день" hint={`дані за ${d.steps.days} днів`} />
              <Stat label="Низька впевненість" value={`${fmt(d.confidence.lowEntriesPct)}%`} unit="записів" hint={`${fmt(d.confidence.lowKcalPct)}% калорій · ${d.confidence.lowEntries} з ${d.confidence.total}`} />
            </div>

            <div className="section grid g2">
              <Card title="Калорії за днями тижня" sub="середнє за день">
                <ChartView
                  viz={viz}
                  type="bar"
                  height="short"
                  legend={false}
                  data={{
                    labels: d.byWeekday.map((w) => w.name),
                    datasets: [{ label: "Середнє ккал", data: d.byWeekday.map((w) => w.avg), backgroundColor: d.byWeekday.map((_, i) => (i >= 5 ? viz.s2 : viz.s1)), maxBarThickness: 40 }],
                  }}
                />
                <p className="muted small" style={{ marginBottom: 0 }}>Помаранчеві — вихідні.</p>
              </Card>
              <Card title="Калорії за прийомами їжі" sub="частка від усіх калорій">
                <BarList items={d.meals.map((m) => ({ name: m.meal, value: m.kcal ?? 0, label: `${fmt(m.sharePct)}% · ~${fmt(m.perDay)} ккал/день` }))} />
              </Card>
            </div>

            <div className="section grid g2">
              <Card title="Калорії за годинами доби" sub="в середньому за день">
                <ChartView
                  viz={viz}
                  type="bar"
                  height="short"
                  legend={false}
                  data={{
                    labels: d.byHour.map((h) => `${h.hour}`),
                    datasets: [{ label: "Ккал/день", data: d.byHour.map((h) => h.perDay), backgroundColor: d.byHour.map((h) => (h.hour >= 21 ? viz.s2 : viz.s1)), maxBarThickness: 20 }],
                  }}
                  options={{ scales: { x: { title: { display: true, text: "година", color: viz.text2 } } } }}
                />
                <p className="muted small" style={{ marginBottom: 0 }}>Помаранчеві — після 21:00.</p>
              </Card>
              <Card title="Пізні калорії по днях" sub={`разом ${fmt(d.late.totalKcal)} ккал · у такі дні в середньому ${fmt(d.late.avgOnLateDays)} ккал`}>
                <ChartView
                  viz={viz}
                  type="bar"
                  height="short"
                  legend={false}
                  data={{
                    labels: d.late.series.map((x) => dShort(x.date)),
                    datasets: [{ label: "Ккал після 21:00", data: d.late.series.map((x) => x.kcal), backgroundColor: viz.s2, maxBarThickness: 18 }],
                  }}
                />
              </Card>
            </div>

            <div className="section">
              <Card title="Перший і останній прийом їжі" sub={`середнє вікно ${fmt(d.eatingWindow.avgHours, 1)} год`}>
                <ChartView
                  viz={viz}
                  type="bar"
                  legend
                  data={{
                    labels: d.eatingWindow.series.map((w) => dShort(w.date)),
                    datasets: [{
                      label: "Вікно харчування",
                      data: d.eatingWindow.series.map((w) => [w.firstMin, w.lastMin]) as unknown as number[],
                      backgroundColor: alpha(viz.s1, 0.75),
                      borderRadius: 4,
                      borderSkipped: false,
                      maxBarThickness: 18,
                    }],
                  }}
                  options={{
                    scales: { y: { min: 300, max: 1440, reverse: true, ticks: { stepSize: 120, callback: (v: number) => minToLabel(v) } } },
                    plugins: {
                      tooltip: {
                        callbacks: {
                          label: (c: { dataIndex: number }) => {
                            const w = d.eatingWindow.series[c.dataIndex];
                            return `${w.first} – ${w.last} (${fmt(w.hours, 1)} год)`;
                          },
                        },
                      },
                    },
                  }}
                />
              </Card>
            </div>

            <div className="section grid g2">
              <Card title="Топ-15 продуктів за калоріями">
                <BarList items={d.topByKcal.map((x) => ({ name: x.item, value: x.kcal, label: `${fmt(x.kcal)} ккал · ${fmt(x.sharePct)}%` }))} />
              </Card>
              <Card title="Топ-15 продуктів за частотою">
                <BarList color="var(--series-3)" items={d.topByCount.map((x) => ({ name: x.item, value: x.n, label: `${x.n}× · ${fmt(x.kcal)} ккал` }))} />
              </Card>
            </div>

            <div className="section grid g2">
              <Card title="Вода по днях" sub="мл">
                {d.water.days ? (
                  <ChartView
                    viz={viz}
                    type="bar"
                    height="short"
                    legend={false}
                    data={{
                      labels: d.water.series.map((x) => dShort(x.date)),
                      datasets: [{ label: "Вода, мл", data: d.water.series.map((x) => x.ml), backgroundColor: viz.s3, maxBarThickness: 18 }],
                    }}
                  />
                ) : <div className="empty">Немає даних про воду (колонка water_ml у «Дні»)</div>}
              </Card>
              <Card title="Точність записів" sub="за полем confidence">
                <BarList
                  color="var(--series-7)"
                  items={d.confidence.breakdown.map((c) => ({ name: c.level + (c.low ? " (низька)" : ""), value: c.n, label: `${c.n} · ${fmt(c.kcal)} ккал` }))}
                />
                <p className="muted small" style={{ marginBottom: 0 }}>
                  {(d.confidence.lowKcalPct ?? 0) < 15
                    ? "Більшість калорій записано з упевненістю — статистиці можна довіряти."
                    : "Помітна частка калорій з низькою впевненістю — реальні цифри можуть відрізнятися на кілька відсотків."}
                </p>
              </Card>
            </div>

            <div className="section grid g2">
              <Card title="Кроки проти калорій" sub={corrText(d.steps.vsKcalCorr)}>
                {d.steps.vsKcal.length ? (
                  <ChartView
                    viz={viz}
                    type="scatter"
                    height="short"
                    legend={false}
                    data={{ datasets: [{ label: "День", data: d.steps.vsKcal.map((x) => ({ x: x.steps, y: x.kcal })), backgroundColor: alpha(viz.s1, 0.6), pointRadius: 5 }] }}
                    options={{
                      interaction: { mode: "nearest", intersect: true },
                      scales: { x: { type: "linear", title: { display: true, text: "кроки", color: viz.text2 } }, y: { title: { display: true, text: "ккал", color: viz.text2 } } },
                      plugins: { tooltip: { callbacks: { label: (c: { dataIndex: number }) => { const x = d.steps.vsKcal[c.dataIndex]; return `${dShort(x.date)}: ${fmt(x.steps)} кроків, ${fmt(x.kcal)} ккал`; } } } },
                    }}
                  />
                ) : <div className="empty">Немає даних про кроки</div>}
              </Card>
              <Card title="Кроки проти зміни ваги" sub={`по тижнях · ${corrText(d.steps.vsWeightCorr)}`}>
                {d.steps.vsWeight.length ? (
                  <>
                    <ChartView
                      viz={viz}
                      type="scatter"
                      height="short"
                      legend={false}
                      data={{ datasets: [{ label: "Тиждень", data: d.steps.vsWeight.map((x) => ({ x: x.steps, y: x.change })), backgroundColor: alpha(viz.s2, 0.7), pointRadius: 6 }] }}
                      options={{
                        interaction: { mode: "nearest", intersect: true },
                        scales: { x: { type: "linear", title: { display: true, text: "кроки/день (сер.)", color: viz.text2 } }, y: { title: { display: true, text: "зміна тренду, кг", color: viz.text2 } } },
                        plugins: { tooltip: { callbacks: { label: (c: { dataIndex: number }) => { const x = d.steps.vsWeight[c.dataIndex]; return `тиждень з ${dShort(x.week)}: ${fmt(x.steps)} кроків, ${signed(x.change, 2)} кг`; } } } },
                      }}
                    />
                    <TableView columns={["Тиждень", "Кроки/день", "Зміна, кг"]} rows={d.steps.vsWeight.map((x) => [x.week, fmt(x.steps), signed(x.change, 2)])} />
                  </>
                ) : <div className="empty">Потрібно кілька повних тижнів із кроками і зважуваннями</div>}
              </Card>
            </div>
          </>
        )}
      </State>
    </>
  );
}
