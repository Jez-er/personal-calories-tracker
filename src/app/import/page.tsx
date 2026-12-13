"use client";
import { Fragment, useRef, useState } from "react";
import type { ImportReport } from "@/lib/importer";
import { usePeriod } from "@/components/period";
import { useApi } from "@/components/useApi";
import { Card, PageHeader } from "@/components/ui";

interface Run {
  id: number; started_at: string; source: string; filenames: string[]; dry_run: number;
  added: number; updated: number; unchanged: number; skipped: number; report: ImportReport;
}

function ReportView({ r }: { r: ImportReport }) {
  return (
    <div>
      <p style={{ marginTop: 0 }}>
        {r.dry_run ? "Пробна перевірка — нічого не записано." : "Імпорт завершено."}{" "}
        <span className="muted">Файли: {r.files.join(", ")}</span>
      </p>
      <div className="tbl-scroll">
        <table className="tbl">
          <thead><tr><th>Лист</th><th className="n">Рядків</th><th className="n">Додано</th><th className="n">Оновлено</th><th className="n">Без змін</th><th className="n">Пропущено</th></tr></thead>
          <tbody>
            {Object.values(r.sheets).map((s) => (
              <tr key={s.title}>
                <td>{s.title}{!s.found && <span className="muted"> — не знайдено</span>}</td>
                <td className="n">{s.total}</td><td className="n">{s.added}</td><td className="n">{s.updated}</td>
                <td className="n">{s.unchanged}</td><td className="n">{s.skipped}</td>
              </tr>
            ))}
            <tr>
              <td><b>Разом</b></td><td className="n"><b>{r.totals.total}</b></td><td className="n"><b>{r.totals.added}</b></td>
              <td className="n"><b>{r.totals.updated}</b></td><td className="n"><b>{r.totals.unchanged}</b></td><td className="n"><b>{r.totals.skipped}</b></td>
            </tr>
          </tbody>
        </table>
      </div>
      {r.warnings.length > 0 && (
        <>
          <h3 style={{ marginTop: 16 }}>Попередження</h3>
          <ul className="small">{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </>
      )}
      {r.errors.length > 0 && (
        <>
          <h3 style={{ marginTop: 16 }}>Пропущені рядки ({r.errors.length})</h3>
          <div className="tbl-scroll" style={{ maxHeight: 300, overflowY: "auto" }}>
            <table className="tbl">
              <thead><tr><th>Лист</th><th className="n">Рядок</th><th>Ключ</th><th>Причина</th></tr></thead>
              <tbody>
                {r.errors.map((e, i) => (
                  <tr key={i}><td>{e.sheet}</td><td className="n">{e.row}</td><td>{e.key ?? ""}</td><td style={{ whiteSpace: "normal" }}>{e.reason}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export default function ImportPage() {
  const { refresh, version } = usePeriod();
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [openRun, setOpenRun] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const history = useApi<Run[]>("/api/imports", [version]);

  const pick = (list: FileList | null) => {
    if (!list) return;
    setFiles([...list].filter((f) => /\.(xlsx|xlsm|csv|tsv)$/i.test(f.name)));
    setReport(null);
    setErr(null);
  };

  const run = async (dryRun: boolean) => {
    setBusy(true); setErr(null);
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append("files", f));
      if (dryRun) fd.append("dryRun", "1");
      const res = await fetch("/api/import", { method: "POST", body: fd });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Помилка ${res.status}`);
      setReport(body);
      refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Імпорт даних" period={false} sub="Експорт Google таблиці «Food Tracker»: весь файл .xlsx або три .csv" />
      <div className="grid g2">
        <Card title="Завантажити файли">
          <div
            className={`dropzone ${over ? "over" : ""}`}
            onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files); }}
          >
            <div style={{ fontSize: "1.6rem" }}>⇪</div>
            <div>Перетягніть сюди .xlsx або .csv, або натисніть, щоб вибрати</div>
            <div className="muted small">Google Таблиці → Файл → Завантажити → Microsoft Excel (.xlsx)</div>
            <input ref={input} type="file" multiple accept=".xlsx,.xlsm,.csv,.tsv" hidden onChange={(e) => pick(e.target.files)} />
          </div>
          {files.length > 0 && (
            <ul className="small">{files.map((f) => <li key={f.name}>{f.name} <span className="muted">({Math.round(f.size / 1024)} КБ)</span></li>)}</ul>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" disabled={!files.length || busy} onClick={() => run(false)}>{busy ? "Імпортую…" : "Імпортувати"}</button>
            <button className="btn secondary" disabled={!files.length || busy} onClick={() => run(true)}>Лише перевірити</button>
          </div>
          {err && <p className="err">{err}</p>}
        </Card>
        <Card title="Як це працює">
          <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>
            <li>Рядки «Їжа» і «Вага» оновлюються за <b>id</b>, «Дні» — за <b>date</b>.</li>
            <li>Повторний імпорт того самого файлу нічого не дублює — змінені рядки оновлюються.</li>
            <li>Рядки з помилками (дата, число, відсутній id) пропускаються і показуються у звіті; решта імпортується.</li>
            <li>Аркуші шукаються за назвою (Їжа/Дні/Вага) або за колонками. Для CSV назва файлу може бути будь-якою.</li>
            <li>Те саме з терміналу: <code>npm run import -- файл.xlsx</code></li>
          </ul>
        </Card>
      </div>

      {report && (
        <div className="section">
          <Card title="Звіт імпорту"><ReportView r={report} /></Card>
        </div>
      )}

      <div className="section">
        <Card title="Історія імпортів" sub="останні 50">
          {history.data && history.data.length ? (
            <div className="tbl-scroll">
              <table className="tbl">
                <thead><tr><th>Коли</th><th>Звідки</th><th>Файли</th><th className="n">Додано</th><th className="n">Оновлено</th><th className="n">Без змін</th><th className="n">Пропущено</th><th /></tr></thead>
                <tbody>
                  {history.data.map((r) => (
                    <Fragment key={r.id}>
                      <tr>
                        <td>{new Date(r.started_at.replace(" ", "T") + "Z").toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" })}</td>
                        <td>{r.source === "web" ? "веб" : "CLI"}{r.dry_run ? <span className="pill" style={{ marginLeft: 6 }}>перевірка</span> : null}</td>
                        <td style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis" }}>{r.filenames.join(", ")}</td>
                        <td className="n">{r.added}</td><td className="n">{r.updated}</td><td className="n">{r.unchanged}</td><td className="n">{r.skipped}</td>
                        <td><button className="btn secondary" style={{ padding: "3px 10px" }} onClick={() => setOpenRun(openRun === r.id ? null : r.id)}>{openRun === r.id ? "Сховати" : "Звіт"}</button></td>
                      </tr>
                      {openRun === r.id && (
                        <tr><td colSpan={8} style={{ whiteSpace: "normal", background: "var(--surface-2)" }}><ReportView r={r.report} /></td></tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="muted">Імпортів ще не було.</div>}
        </Card>
      </div>
    </>
  );
}
