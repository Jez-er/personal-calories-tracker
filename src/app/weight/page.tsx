"use client";
import type { weight } from "@/lib/analytics";
import { usePeriod } from "@/components/period";
import { useApi } from "@/components/useApi";
import { Card, PageHeader, Stat, State, TableView } from "@/components/ui";
import { ChartView, alpha, useViz } from "@/components/charts";
import { dLong, dShort, fmt, signed } from "@/components/format";

type W = ReturnType<typeof weight>;
type Tdee = NonNullable<W["tdee"]["adaptive14"]>;

function TdeeRow({ t }: { t: Tdee | null }) {
  if (!t) return null;
  return (
    <tr>
      <td>{t.window} днів <span className="muted small">({dShort(t.from)} – {dShort(t.to)})</span></td>
      <td className="n">{t.tdee !== null ? <b>{fmt(t.tdee)}</b> : <span className="muted">мало даних</span>}</td>
      <td className="n">{fmt(t.avgIntake)}</td>
      <td className="n">{signed(t.paceKgPerWeek, 2)}</td>
      <td className="n">{t.loggedDays} / {t.weighIns}</td>
    </tr>
  );
}

export default function WeightPage() {
  const { query, version, ready } = usePeriod();
  const { data: d, loading, error } = useApi<W>(ready ? `/api/stats/weight?${query}` : null, [version]);
  const viz = useViz();

  const adaptive = d?.tdee.adaptive28?.tdee ?? d?.tdee.adaptive14?.tdee ?? null;
  const labels = d ? d.trend.map((t) => t.date) : [];
  // Лінію цілі малюємо, лише якщо вона поруч із даними, інакше вона «сплющує» тренд
  const values = d ? [...d.raw.map((r) => r.weight), ...d.trend.map((t) => t.trend ?? 0)] : [];
  const showTarget = !!d && d.forecast.target !== null && values.length > 0 &&
    d.forecast.target >= Math.min(...values) - 2 && d.forecast.target <= Math.max(...values) + 2;
  const rawByDate = new Map<string, number>();
  d?.raw.forEach((r) => rawByDate.set(r.date, r.weight));

  return (
    <>
      <PageHeader title="Вага" />
      <State loading={loading || !viz} error={error} empty={!!d && d.raw.length === 0 && d.trend.length === 0}>
        {d && viz && (
          <>
            <div className="grid stats">
              <Stat label="Вага (тренд)" value={fmt(d.current?.trend, 1)} unit="кг" hint={d.current ? `останнє: ${fmt(d.current.raw, 1)} кг · ${dShort(d.current.date)}` : undefined} />
              <Stat label="Від старту" value={d.lostKg !== null ? signed(-d.lostKg, 1) : "—"} unit="кг" hint={`старт ${fmt(d.start.weight, 1)} кг`} />
              <Stat label="Темп за 2 тижні" value={signed(d.pace.w2, 2)} unit="кг/тиж" hint={`план ${signed(d.pace.planned, 1)} кг/тиж`} />
              <Stat label="Темп за 4 тижні" value={signed(d.pace.w4, 2)} unit="кг/тиж" hint="лінійна регресія зважувань" />
              <Stat label="ІМТ" value={fmt(d.bmi?.current, 1)} hint={d.bmi ? `${d.bmi.label} · ${signed(d.bmi.change, 1)} від старту (${fmt(d.bmi.start, 1)})` : undefined} />
            </div>

            <div className="section">
              <Card title="Зважування і згладжений тренд" sub={`точки — зважування (${d.weighInsCount}), лінія — експоненційне ковзне середнє${d.forecast.target !== null && !showTarget ? ` · ціль ${fmt(d.forecast.target, 1)} кг` : ""}${d.periodChange !== null ? ` · зміна за період ${signed(d.periodChange, 1)} кг` : ""}`}>
                <ChartView
                  viz={viz}
                  type="line"
                  height="tall"
                  data={{
                    labels: labels.map(dShort),
                    datasets: [
                      { label: "Зважування", data: labels.map((l) => rawByDate.get(l) ?? null), showLine: false, pointRadius: 4, pointHoverRadius: 6, backgroundColor: alpha(viz.s1, 0.45), borderColor: viz.surface, pointBorderWidth: 1 },
                      { label: "Тренд (EMA)", data: d.trend.map((t) => t.trend), borderColor: viz.s1, backgroundColor: viz.s1, borderWidth: 2.5 },
                      ...(showTarget ? [{ label: `Ціль ${fmt(d.forecast.target, 1)} кг`, data: labels.map(() => d.forecast.target), borderColor: viz.text2, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0 }] : []),
                    ],
                  }}
                  options={{ scales: { y: { grace: "3%", title: { display: true, text: "кг", color: viz.text2 } } } }}
                />
                <TableView columns={["Дата", "Час", "Вага, кг"]} rows={d.raw.map((r) => [r.date, r.time ?? "", fmt(r.weight, 1)])} />
              </Card>
            </div>

            <div className="section grid g2">
              <Card title="Адаптивна оцінка TDEE" sub="реальні витрати = середнє споживання − зміна ваги × 7700 / днів">
                {adaptive !== null ? (
                  <div className="callout good" style={{ marginBottom: 12 }}>
                    Ваші фактичні витрати — близько <b className="num">{fmt(adaptive)}</b> ккал/день.
                    Формула Міффліна–Сан Жеора × {d.tdee.settingsFactor} дає <b className="num">{fmt(d.tdee.formula)}</b> ({signed(adaptive - (d.tdee.formula ?? 0))}).
                    {d.tdee.targetPaceAtGoal !== null && <> Якщо їсти рівно {fmt(adaptive - (d.tdee.targetDeficit ?? 0))} ккал (ціль), очікуваний темп ≈ {signed(d.tdee.targetPaceAtGoal, 2)} кг/тиж.</>}
                  </div>
                ) : (
                  <div className="callout" style={{ marginBottom: 12 }}>
                    Для адаптивної оцінки потрібно ≥60% днів із записами і ≥4 зважування за вікно. Поки що орієнтуйтеся на формулу.
                  </div>
                )}
                <div className="tbl-scroll">
                  <table className="tbl">
                    <thead><tr><th>Вікно</th><th className="n">TDEE</th><th className="n">Сер. ккал</th><th className="n">Темп</th><th className="n">Днів / зваж.</th></tr></thead>
                    <tbody>
                      <TdeeRow t={d.tdee.adaptive14} />
                      <TdeeRow t={d.tdee.adaptive28} />
                    </tbody>
                  </table>
                </div>
              </Card>
              <Card title="Порівняння з формулою" sub="Міффлін–Сан Жеор за поточною вагою">
                <ChartView
                  viz={viz}
                  type="bar"
                  height="short"
                  legend={false}
                  data={{
                    labels: ["BMR (спокій)", "× 1,2 сидячий", "× 1,375 легка акт.", ...(d.tdee.settingsFactor !== 1.2 && d.tdee.settingsFactor !== 1.375 ? [`× ${d.tdee.settingsFactor}`] : []), "Адаптивна оцінка"],
                    datasets: [{
                      label: "ккал/день",
                      data: [d.tdee.bmr, d.tdee.sedentary, d.tdee.light, ...(d.tdee.settingsFactor !== 1.2 && d.tdee.settingsFactor !== 1.375 ? [d.tdee.formula] : []), adaptive],
                      backgroundColor: [viz.axis, viz.axis, viz.axis, ...(d.tdee.settingsFactor !== 1.2 && d.tdee.settingsFactor !== 1.375 ? [viz.axis] : []), viz.s1],
                      maxBarThickness: 46,
                    }],
                  }}
                  options={{ indexAxis: "y", interaction: { mode: "nearest", intersect: true }, scales: { x: { grid: { display: true, color: viz.grid } }, y: { grid: { display: false } } } }}
                />
                <p className="muted small" style={{ marginBottom: 0 }}>
                  Формула не знає вашої реальної активності і складу тіла, тому адаптивна оцінка з ваших даних зазвичай точніша, якщо записи повні.
                </p>
              </Card>
            </div>

            <div className="section grid g2">
              <Card title="Зміна тренду по тижнях">
                <ChartView
                  viz={viz}
                  type="bar"
                  height="short"
                  legend={false}
                  data={{
                    labels: d.weekly.map((w) => `з ${dShort(w.week)}`),
                    datasets: [{ label: "Зміна, кг", data: d.weekly.map((w) => w.change), backgroundColor: d.weekly.map((w) => ((w.change ?? 0) <= 0 ? viz.s1 : viz.s2)), maxBarThickness: 40 }],
                  }}
                />
              </Card>
              <Card title="ІМТ і прогноз">
                {d.bmi && (
                  <p style={{ marginTop: 0 }}>
                    ІМТ зараз <b className="num">{fmt(d.bmi.current, 1)}</b> ({d.bmi.label}), на старті — {fmt(d.bmi.start, 1)}.
                    Верхня межа норми (ІМТ 25) для вашого зросту — {fmt(d.bmi.normalUpperKg, 1)} кг.
                  </p>
                )}
                <div className="callout">
                  {d.forecast.status === "ok" && <>За трендом {signed(d.forecast.pace, 2)} кг/тиж ціль {fmt(d.forecast.target, 1)} кг — орієнтовно <b>{dLong(d.forecast.date)}</b>.</>}
                  {d.forecast.status === "no_target" && <>Задайте бажану вагу в налаштуваннях, щоб побачити прогноз.</>}
                  {d.forecast.status === "reached" && <>Ви біля цільової ваги.</>}
                  {d.forecast.status === "no_data" && <>Для прогнозу потрібно більше зважувань.</>}
                  {d.forecast.status === "not_trending" && <>Поточний тренд не веде до цілі — прогноз дати недоступний. {d.forecast.plannedDate && <>За планового темпу — {dLong(d.forecast.plannedDate)}.</>}</>}
                  {d.forecast.status === "ok" && d.forecast.plannedDate && <> За планового темпу {signed(d.forecast.plannedPace, 1)} кг/тиж — {dLong(d.forecast.plannedDate)}.</>}
                </div>
              </Card>
            </div>
          </>
        )}
      </State>
    </>
  );
}
