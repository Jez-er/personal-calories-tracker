"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { addDays, todayIso } from "./format";

export type Preset = "7" | "30" | "90" | "all" | "custom";
export interface Meta { firstDate: string | null; lastDate: string | null; today: string }

interface PeriodState {
  preset: Preset;
  setPreset: (p: Preset) => void;
  custom: { from: string; to: string };
  setCustom: (c: { from: string; to: string }) => void;
  from: string | null;
  to: string | null;
  query: string;
  meta: Meta | null;
  /** true, коли відомі збережений період і метадані — до цього сторінки не завантажують дані. */
  ready: boolean;
  /** Збільшується після імпорту чи зміни налаштувань — сторінки перезавантажують дані. */
  version: number;
  refresh: () => void;
}

const Ctx = createContext<PeriodState | null>(null);

export function PeriodProvider({ children }: { children: React.ReactNode }) {
  const [preset, setPresetState] = useState<Preset>("30");
  const [custom, setCustomState] = useState({ from: "", to: "" });
  const [meta, setMeta] = useState<Meta | null>(null);
  const [version, setVersion] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [metaLoaded, setMetaLoaded] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("period") || "null");
      if (saved?.preset) setPresetState(saved.preset);
      if (saved?.custom) setCustomState(saved.custom);
    } catch { /* ignore */ }
    setMounted(true);
  }, []);

  useEffect(() => {
    fetch("/api/meta").then((r) => r.json()).then(setMeta).catch(() => setMeta(null)).finally(() => setMetaLoaded(true));
  }, [version]);

  const persist = (p: Preset, c: { from: string; to: string }) =>
    localStorage.setItem("period", JSON.stringify({ preset: p, custom: c }));
  const setPreset = useCallback((p: Preset) => { setPresetState(p); persist(p, custom); }, [custom]);
  const setCustom = useCallback((c: { from: string; to: string }) => { setCustomState(c); persist("custom", c); setPresetState("custom"); }, []);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  const ready = mounted && metaLoaded;
  const value = useMemo<PeriodState>(() => {
    // Якір — останній день з даними: імпорт буває не щодня, тож «7 днів» = 7 останніх днів даних.
    const anchor = meta?.lastDate ?? todayIso();
    let from: string | null = null, to: string | null = null;
    if (!ready) {
      // нічого: до монтування сервер і клієнт мають рендерити однаково
    } else if (preset === "custom") {
      from = custom.from || null;
      to = custom.to || null;
    } else if (preset !== "all") {
      to = anchor;
      from = addDays(anchor, -Number(preset) + 1);
    }
    const q = new URLSearchParams();
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    return { preset, setPreset, custom, setCustom, from, to, query: q.toString(), meta, ready, version, refresh };
  }, [preset, custom, meta, ready, version, setPreset, setCustom, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePeriod() {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePeriod поза PeriodProvider");
  return c;
}
