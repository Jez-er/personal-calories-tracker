"use client";
import { useEffect, useState } from "react";
import type { Settings } from "@/lib/settings";
import { usePeriod } from "@/components/period";
import { Card, PageHeader } from "@/components/ui";

type Form = Record<keyof Settings, string>;

const FIELDS: { key: keyof Settings; label: string; help?: string; type?: "number" | "date" | "select"; step?: string }[] = [
  { key: "height_cm", label: "Зріст, см", type: "number" },
  { key: "age", label: "Вік", type: "number" },
  { key: "sex", label: "Стать", type: "select", help: "Для формули Міффліна–Сан Жеора" },
  { key: "start_weight_kg", label: "Стартова вага, кг", type: "number", step: "0.1" },
  { key: "start_date", label: "Дата старту", type: "date", help: "Необов'язково; інакше — дата першого зважування" },
  { key: "target_weight_kg", label: "Бажана цільова вага, кг", type: "number", step: "0.1", help: "Для прогнозу дати досягнення" },
  { key: "kcal_target", label: "Ціль калорій, ккал/день", type: "number" },
  { key: "protein_min_g", label: "Білок — мінімум, г", type: "number" },
  { key: "protein_max_g", label: "Білок — максимум, г", type: "number" },
  { key: "pace_kg_per_week", label: "Плановий темп, кг/тиждень", type: "number", step: "0.05", help: "Від'ємне значення — схуднення" },
  { key: "activity_factor", label: "Коефіцієнт активності", type: "number", step: "0.025", help: "1,2 — сидячий; 1,375 — легка; 1,55 — помірна" },
];

const toForm = (s: Settings): Form =>
  Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v === null || v === undefined ? "" : String(v)])) as Form;

export default function SettingsPage() {
  const { refresh } = usePeriod();
  const [form, setForm] = useState<Form | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/settings").then((r) => r.json()).then((s: Settings) => setForm(toForm(s)));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true); setMsg(null);
    const res = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const body = await res.json();
    setBusy(false);
    if (res.ok) {
      setForm(toForm(body.settings));
      setMsg({ ok: true, text: "Збережено" });
      refresh();
    } else {
      setMsg({ ok: false, text: (body.errors ?? ["Помилка збереження"]).join("; ") });
    }
  };

  return (
    <>
      <PageHeader title="Налаштування" period={false} sub="Зберігаються в локальній базі й використовуються в усіх розрахунках" />
      <Card>
        {!form ? <div className="loading">Завантаження…</div> : (
          <form onSubmit={save}>
            <div className="form">
              {FIELDS.map((f) => (
                <div className="field" key={f.key}>
                  <label htmlFor={f.key}>{f.label}</label>
                  {f.type === "select" ? (
                    <select id={f.key} value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value })}>
                      <option value="m">чоловіча</option>
                      <option value="f">жіноча</option>
                    </select>
                  ) : (
                    <input
                      id={f.key}
                      type={f.type}
                      step={f.step ?? "1"}
                      inputMode="decimal"
                      value={form[f.key]}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    />
                  )}
                  {f.help && <div className="help">{f.help}</div>}
                </div>
              ))}
            </div>
            <div className="row" style={{ marginTop: 18 }}>
              <button className="btn" disabled={busy}>{busy ? "Зберігаю…" : "Зберегти"}</button>
              {msg && <span className={msg.ok ? "delta-good" : "err"}>{msg.text}</span>}
            </div>
          </form>
        )}
      </Card>
    </>
  );
}
