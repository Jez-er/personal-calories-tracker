"use client";
import { usePeriod, type Preset } from "./period";
import { dShort } from "./format";

const PRESETS: [Preset, string][] = [["7", "7 днів"], ["30", "30 днів"], ["90", "90 днів"], ["all", "Усе"], ["custom", "Свій"]];

export function PeriodPicker() {
  const p = usePeriod();
  return (
    <div className="period">
      <div className="seg" role="group" aria-label="Період">
        {PRESETS.map(([k, label]) => (
          <button key={k} className={p.ready && p.preset === k ? "on" : ""} onClick={() => p.setPreset(k)}>{label}</button>
        ))}
      </div>
      {p.preset === "custom" && (
        <>
          <input type="date" aria-label="Від" value={p.custom.from} onChange={(e) => p.setCustom({ ...p.custom, from: e.target.value })} />
          <span className="muted">—</span>
          <input type="date" aria-label="До" value={p.custom.to} onChange={(e) => p.setCustom({ ...p.custom, to: e.target.value })} />
        </>
      )}
    </div>
  );
}

export function PageHeader({ title, sub, period = true, children }: { title: string; sub?: React.ReactNode; period?: boolean; children?: React.ReactNode }) {
  const p = usePeriod();
  const range = !p.ready ? "…" : p.from || p.to ? `${dShort(p.from)} — ${dShort(p.to)}` : "уся історія";
  return (
    <div className="topbar">
      <div>
        <h1>{title}</h1>
        <div className="muted small">{sub ?? (period ? `Період: ${range}` : null)}</div>
      </div>
      <div className="row">
        {children}
        {period && <PeriodPicker />}
      </div>
    </div>
  );
}

export function Card({ title, sub, children, className = "" }: { title?: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || sub) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {sub && <span className="sub">{sub}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, unit, hint, className = "" }: { label: React.ReactNode; value: React.ReactNode; unit?: string; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={`card stat ${className}`}>
      <div className="label">{label}</div>
      <div className="value num">{value}{unit && <small>{unit}</small>}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function State({ loading, error, empty, children }: { loading: boolean; error: string | null; empty?: boolean; children: React.ReactNode }) {
  if (error) return <div className="card empty err">Не вдалося завантажити дані: {error}</div>;
  if (loading) return <div className="loading">Завантаження…</div>;
  if (empty) {
    return (
      <div className="card empty">
        За цей період записів немає. Оберіть інший період або <a href="/import">імпортуйте дані</a>.
      </div>
    );
  }
  return <>{children}</>;
}

/** Табличне представлення даних графіка (для доступності і точних чисел). */
export function TableView({ columns, rows }: { columns: string[]; rows: (string | number | null)[][] }) {
  return (
    <details className="table-view">
      <summary>Показати таблицею</summary>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr>{columns.map((c, i) => <th key={c} className={i ? "n" : ""}>{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>{r.map((v, j) => <td key={j} className={j ? "n" : ""}>{v ?? "—"}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function BarList({ items, max, valueLabel, color = "var(--series-1)" }: {
  items: { name: string; value: number; label?: string }[]; max?: number; valueLabel?: (v: number) => string; color?: string;
}) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <div>
      {items.map((it) => (
        <div className="bar-row" key={it.name} title={it.label ?? `${it.name}: ${valueLabel ? valueLabel(it.value) : it.value}`}>
          <div className="bar-name">{it.name}</div>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(it.value / m) * 100}%`, background: color }} /></div>
          <div className="num small">{it.label ?? (valueLabel ? valueLabel(it.value) : it.value)}</div>
        </div>
      ))}
    </div>
  );
}
