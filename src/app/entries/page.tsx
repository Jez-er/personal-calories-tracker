"use client";
import { useEffect, useState } from "react";
import { usePeriod } from "@/components/period";
import { useApi } from "@/components/useApi";
import { Card, PageHeader, State } from "@/components/ui";
import { fmt } from "@/components/format";

type Type = "food" | "days" | "weight";
interface Resp { type: Type; columns: string[]; rows: Record<string, unknown>[]; total: number; page: number; pageSize: number }

const TYPES: [Type, string][] = [["food", "Їжа"], ["days", "Дні"], ["weight", "Вага"]];
const HEAD: Record<string, string> = {
  id: "id", date: "Дата", time: "Час", meal: "Прийом", item: "Продукт", amount: "К-сть", unit: "од.", kcal: "Ккал",
  protein_g: "Б", fat_g: "Ж", carbs_g: "В", fiber_g: "Клітк.", sugar_g: "Цукор", is_drink: "Напій", source: "Джерело",
  confidence: "Впевн.", note: "Примітка", kcal_total: "Ккал", water_ml: "Вода", kcal_target: "Ціль", deficit_est: "Дефіцит",
  meals_count: "Прийомів", first_meal_time: "Перший", last_meal_time: "Останній", steps: "Кроки", weight_kg: "Вага, кг",
};

export default function EntriesPage() {
  const { from, to, version, ready } = usePeriod();
  const [type, setType] = useState<Type>("food");
  const [q, setQ] = useState("");
  const [qDebounced, setQD] = useState("");
  const [sort, setSort] = useState<{ col: string | null; dir: "asc" | "desc" }>({ col: null, dir: "desc" });
  const [page, setPage] = useState(1);

  useEffect(() => { const t = setTimeout(() => setQD(q), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => setPage(1), [type, qDebounced, sort, from, to]);

  const params = new URLSearchParams({ type, page: String(page), pageSize: "50" });
  if (qDebounced) params.set("q", qDebounced);
  if (sort.col) { params.set("sort", sort.col); params.set("dir", sort.dir); }
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const { data, loading, error } = useApi<Resp>(ready ? `/api/entries?${params}` : null, [version]);

  const toggleSort = (col: string) =>
    setSort((s) => (s.col === col ? { col, dir: s.dir === "asc" ? "desc" : "asc" } : { col, dir: "desc" }));
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const cell = (col: string, v: unknown) => {
    if (v === null || v === undefined || v === "") return "";
    if (col === "is_drink") return v ? "так" : "";
    if (typeof v === "number") return fmt(v, Number.isInteger(v) ? 0 : 1);
    return String(v);
  };

  return (
    <>
      <PageHeader title="Усі записи" />
      <Card>
        <div className="row" style={{ marginBottom: 12 }}>
          <div className="seg">
            {TYPES.map(([k, l]) => <button key={k} className={type === k ? "on" : ""} onClick={() => { setType(k); setSort({ col: null, dir: "desc" }); }}>{l}</button>)}
          </div>
          <input className="search" style={{ maxWidth: 320 }} placeholder="Пошук: продукт, прийом, примітка…" value={q} onChange={(e) => setQ(e.target.value)} />
          {data && <span className="muted small">{fmt(data.total)} записів</span>}
        </div>
        <State loading={loading && !data} error={error}>
          {data && (
            <>
              <div className="tbl-scroll" style={{ maxHeight: "65vh", overflowY: "auto" }}>
                <table className="tbl">
                  <thead>
                    <tr>
                      {data.columns.map((c) => {
                        const numeric = data.rows.some((r) => typeof r[c] === "number");
                        return (
                          <th key={c} className={`sortable ${numeric ? "n" : ""}`} onClick={() => toggleSort(c)}>
                            {HEAD[c] ?? c}{sort.col === c ? (sort.dir === "asc" ? " ↑" : " ↓") : ""}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r, i) => (
                      <tr key={i}>
                        {data.columns.map((c) => <td key={c} className={typeof r[c] === "number" ? "n" : ""}>{cell(c, r[c])}</td>)}
                      </tr>
                    ))}
                    {!data.rows.length && <tr><td colSpan={data.columns.length} className="muted">Нічого не знайдено</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="row" style={{ marginTop: 12, justifyContent: "flex-end" }}>
                <button className="btn secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>←</button>
                <span className="small num">стор. {page} з {pages}</span>
                <button className="btn secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>→</button>
              </div>
            </>
          )}
        </State>
      </Card>
    </>
  );
}
