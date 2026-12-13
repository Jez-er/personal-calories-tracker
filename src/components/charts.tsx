"use client";
import { useEffect, useState } from "react";
import {
  Chart as ChartJS, BarController, BarElement, LineController, LineElement, PointElement, ScatterController,
  DoughnutController, ArcElement, CategoryScale, LinearScale, Filler, Legend, Tooltip,
  type ChartData, type ChartOptions, type ChartType,
} from "chart.js";
import { Chart } from "react-chartjs-2";

ChartJS.register(
  BarController, BarElement, LineController, LineElement, PointElement, ScatterController,
  DoughnutController, ArcElement, CategoryScale, LinearScale, Filler, Legend, Tooltip,
);

export interface Viz {
  s1: string; s2: string; s3: string; s4: string; s5: string; s6: string; s7: string;
  text: string; text2: string; grid: string; axis: string; surface: string; good: string;
  divLo: string; divMid: string; divHi: string;
}

function readViz(): Viz {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    s1: v("--series-1"), s2: v("--series-2"), s3: v("--series-3"), s4: v("--series-4"),
    s5: v("--series-5"), s6: v("--series-6"), s7: v("--series-7"),
    text: v("--text"), text2: v("--text-2"), grid: v("--grid"), axis: v("--axis"), surface: v("--surface"),
    good: v("--good"), divLo: v("--div-lo"), divMid: v("--div-mid"), divHi: v("--div-hi"),
  };
}

/** Кольори графіків з CSS-змінних; оновлюються при зміні теми. */
export function useViz(): Viz | null {
  const [viz, setViz] = useState<Viz | null>(null);
  useEffect(() => {
    const update = () => setViz(readViz());
    update();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", update);
    window.addEventListener("themechange", update);
    return () => { mq.removeEventListener("change", update); window.removeEventListener("themechange", update); };
  }, []);
  return viz;
}

export const alpha = (hex: string, a: number) => {
  const h = hex.replace("#", "");
  if (h.length !== 6) return hex;
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

type AnyObj = Record<string, unknown>;
function merge<T extends AnyObj>(base: T, extra?: AnyObj): T {
  if (!extra) return base;
  const out: AnyObj = { ...base };
  for (const [k, v] of Object.entries(extra)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object"
      ? merge(base[k] as AnyObj, v as AnyObj)
      : v;
  }
  return out as T;
}

const nf = (n: number) => n.toLocaleString("uk-UA", { maximumFractionDigits: 1 });

/** Підпис поділки: числа форматуємо, для категорійних осей — повертаємо назву категорії. */
function tickLabel(this: { type: string; getLabelForValue: (v: number) => string }, v: number | string) {
  if (this.type === "category") return this.getLabelForValue(Number(v));
  return typeof v === "number" ? nf(v) : v;
}

export function ChartView<T extends ChartType>({
  type, data, options, height = "", viz, legend,
}: {
  type: T; data: ChartData<T>; options?: AnyObj; height?: "" | "tall" | "short"; viz: Viz; legend?: boolean;
}) {
  const showLegend = legend ?? (data.datasets.length >= 2);
  const radial = type === "doughnut";
  const base: AnyObj = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 250 },
    interaction: radial ? { mode: "nearest", intersect: true } : { mode: "index", intersect: false },
    font: { family: "system-ui, -apple-system, Segoe UI, sans-serif" },
    plugins: {
      legend: {
        display: showLegend,
        position: "bottom",
        labels: { color: viz.text2, usePointStyle: true, pointStyle: "rectRounded", boxWidth: 10, boxHeight: 10, padding: 14 },
      },
      tooltip: {
        backgroundColor: viz.surface, titleColor: viz.text, bodyColor: viz.text, borderColor: viz.axis, borderWidth: 1,
        padding: 10, boxPadding: 4, usePointStyle: true,
        callbacks: {
          label: (ctx: { dataset: { label?: string }; parsed: { y?: number } | number; raw: unknown }) => {
            const val = typeof ctx.parsed === "number" ? ctx.parsed : ctx.parsed?.y;
            return `${ctx.dataset.label ?? ""}: ${typeof val === "number" ? nf(val) : ctx.raw}`;
          },
        },
      },
    },
    scales: radial ? {} : {
      x: {
        grid: { display: false },
        border: { color: viz.axis },
        ticks: { color: viz.text2, maxRotation: 0, autoSkip: true, autoSkipPadding: 12, font: { size: 11 }, callback: tickLabel },
      },
      y: {
        grid: { color: viz.grid },
        border: { display: false },
        ticks: { color: viz.text2, font: { size: 11 }, callback: tickLabel },
      },
    },
    elements: {
      bar: { borderRadius: 4, borderSkipped: "start" },
      line: { borderWidth: 2, tension: 0.25 },
      point: { radius: 0, hoverRadius: 5, hitRadius: 8 },
    },
  };
  return (
    <div className={`chart-box ${height}`}>
      <Chart type={type} data={data} options={merge(base, options) as ChartOptions<T>} />
    </div>
  );
}

/** Горизонтальна лінія-ціль як набір даних для line. */
export const targetLine = (viz: Viz, values: (number | null)[], label = "Ціль") => ({
  type: "line" as const, label, data: values, borderColor: viz.text2, borderWidth: 1.5,
  borderDash: [5, 4], pointRadius: 0, fill: false, tension: 0, order: 0,
});
