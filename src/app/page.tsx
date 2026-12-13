"use client";
import Link from "next/link";
import type { dashboard } from "@/lib/analytics";
import { usePeriod } from "@/components/period";
import { useApi } from "@/components/useApi";
import { Card, PageHeader, Stat, State } from "@/components/ui";
import { ChartView, alpha, targetLine, useViz } from "@/components/charts";
import { dLong, dShort, days, fmt, signed } from "@/components/format";

type D = ReturnType<typeof dashboard>;

function ForecastText({ f }: { f: D["forecast"] }) {
  if (f.status === "no_target") {
    return <>Вкажіть бажану вагу в <Link href="/settings">налаштуваннях</Link>, і тут з&apos;явиться прогноз.</>;
  }
  if (f.status === "no_data") return <>Потрібно більше зважувань (≥3 за 2–4 тижні), щоб оцінити тренд.</>;
  if (f.status === "reached") return <>Ви біля цільової ваги {fmt(f.target, 1)} кг. Чудова робота!</>;
  if (f.status === "not_trending") {
    return (
      <>
        Зараз тренд {signed(f.pace, 2)} кг/тиж — за ним дата досягнення {fmt(f.target, 1)} кг не прогнозується.
        {f.plannedDate && <> За запланованого темпу {signed(f.plannedPace, 1)} кг/тиж — орієнтовно <b>{dLong(f.plannedDate)}</b>.</>}
      </>
    );
  }
  return (
    <>
      За поточним трендом ({signed(f.pace, 2)} кг/тиж) до {fmt(f.target, 1)} кг залишилось {fmt(f.remainingKg, 1)} кг —
      орієнтовно <b>{dLong(f.date)}</b> (≈ {fmt(f.weeks, 0)} тиж).
      {f.plannedDate && <> За запланованого темпу {signed(f.plannedPace, 1)} кг/тиж — {dLong(f.plannedDate)}.</>}
    </>
  );
}

export default function Dashboard() {
  const { version } = usePeriod();
  const { data, loading, error } = useApi<D>("/api/stats/dashboard", [version]);
  const viz = useViz();
  const empty = !!data && data.counts.food + data.counts.days + data.counts.weight === 0;

  return (
    <>
      <PageHeader
        title="Головна"
        period={false}
        sub={data?.lastDate ? `Дані до ${dLong(data.lastDate)}` : "Огляд харчування і ваги"}
      />
      <State loading={loading} error={error}>
        {empty || !data ? (
          <div className="card empty">
            <p>Поки що немає даних.</p>
            <p><Link className="btn" href="/import">Імпортувати дані</Link></p>
          </div>
        ) : (
          <>
            <div className="grid stats">
              <Stat
                label={data.anchorIsToday ? "Сьогодні" : `Останній день · ${dShort(data.current.date)}`}
                value={fmt(data.current.kcal)}
                unit="ккал"
                hint={data.current.kcal !== null ? `ціль ${fmt(data.current.target)} · ${signed(data.current.diff)}` : "ще немає записів"}
              />
              <Stat
                label={data.anchorIsToday ? "Вчора" : `Попередній · ${dShort(data.previous.date)}`}
                value={fmt(data.previous.kcal)}
                unit="ккал"
                hint={data.previous.kcal !== null ? `ціль ${fmt(data.previous.target)} · ${signed(data.previous.diff)}` : "немає записів"}
              />
              <Stat
                label="Середнє за 7 днів"
                value={fmt(data.avg7.kcal)}
                unit="ккал"
                hint={
                  <>
                    {data.avg7.days} з 7 днів · ціль {fmt(data.avg7.target)}
                    {data.avg7.prevKcal !== null && <> · попер. тиждень {fmt(data.avg7.prevKcal)}</>}
                  </>
                }
              />
              <Stat
                label="Вага (згладжена)"
                value={fmt(data.weight?.trend, 1)}
                unit="кг"
                hint={data.weight ? <>останнє зважування {fmt(data.weight.raw, 1)} кг · {dShort(data.weight.date)}</> : "немає зважувань"}
              />
              <Stat
                label={(data.weight?.lost ?? 0) >= 0 ? "Втрачено від старту" : "Зміна від старту"}
                value={data.weight ? ((data.weight.lost ?? 0) >= 0 ? fmt(data.weight.lost, 1) : signed(-(data.weight.lost ?? 0), 1)) : "—"}
                unit="кг"
                hint={data.weight ? <>старт {fmt(data.weight.startWeight, 1)} кг{data.weight.startDate ? ` · ${dShort(data.weight.startDate)}` : ""}</> : undefined}
              />
              <Stat
                label="Днів поспіль із записами"
                value={data.streak}
                hint={data.streak ? `по ${dShort(data.anchor)}` : "почніть нову серію"}
              />
            </div>

            <div className="section grid g2">
              <Card title="Прогноз цільової ваги" sub={data.weight ? `темп 4 тиж: ${signed(data.weight.pace4w, 2)} кг/тиж` : undefined}>
                <div className="callout"><ForecastText f={data.forecast} /></div>
                <div className="row small muted" style={{ marginTop: 10 }}>
                  <span>Темп за 2 тижні: <b className="num">{signed(data.weight?.pace2w, 2)}</b> кг/тиж</span>
                  <span>·</span>
                  <span>Білок, середнє 7 днів: <b className="num">{fmt(data.protein.avg7)}</b> г (ціль {data.protein.min}–{data.protein.max})</span>
                </div>
              </Card>
              <Card title="Записів у базі" sub={<Link href="/import">імпорт →</Link>}>
                <div className="row" style={{ gap: 28 }}>
                  <div><div className="muted small">Їжа</div><div className="num" style={{ fontSize: "1.4rem", fontWeight: 650 }}>{fmt(data.counts.food)}</div></div>
                  <div><div className="muted small">Дні</div><div className="num" style={{ fontSize: "1.4rem", fontWeight: 650 }}>{fmt(data.counts.days)}</div></div>
                  <div><div className="muted small">Зважування</div><div className="num" style={{ fontSize: "1.4rem", fontWeight: 650 }}>{fmt(data.counts.weight)}</div></div>
                </div>
                <p className="muted small" style={{ marginBottom: 0 }}>
                  Найсвіжіші дані: {dLong(data.lastDate)}. Щоб оновити, імпортуйте свіжий експорт таблиці.
                </p>
              </Card>
            </div>

            {viz && (
              <div className="section grid g2">
                <Card title="Калорії за останні 30 днів" sub={<Link href="/calories">детальніше →</Link>}>
                  <ChartView
                    viz={viz}
                    type="bar"
                    height="short"
                    data={{
                      labels: data.spark.kcal.map((d) => dShort(d.date)),
                      datasets: [
                        targetLine(viz, data.spark.kcal.map((d) => d.target)),
                        { type: "bar", label: "Ккал", data: data.spark.kcal.map((d) => d.kcal), backgroundColor: viz.s1, maxBarThickness: 18, order: 1 },
                      ],
                    }}
                    legend={false}
                  />
                </Card>
                <Card title="Вага: тренд за 60 днів" sub={<Link href="/weight">детальніше →</Link>}>
                  <ChartView
                    viz={viz}
                    type="line"
                    height="short"
                    data={{
                      labels: data.spark.weight.map((d) => dShort(d.date)),
                      datasets: [
                        { label: "Зважування", data: data.spark.weight.map((d) => d.raw), borderColor: "transparent", backgroundColor: alpha(viz.s1, 0.55), pointRadius: 3, showLine: false },
                        { label: "Тренд", data: data.spark.weight.map((d) => d.trend), borderColor: viz.s1, backgroundColor: viz.s1, spanGaps: true },
                      ],
                    }}
                    options={{ scales: { y: { grace: "5%" } } }}
                  />
                </Card>
              </div>
            )}
            <p className="muted small" style={{ marginTop: 18 }}>
              Записи йдуть {days(data.counts.days)}. Одиничні дні вище чи нижче цілі — нормальна частина процесу; важливіший тренд за тижні.
            </p>
          </>
        )}
      </State>
    </>
  );
}
