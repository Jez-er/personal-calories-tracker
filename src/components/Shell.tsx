"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PeriodProvider } from "./period";

const NAV = [
  { href: "/", label: "Головна", ico: "◎" },
  { href: "/calories", label: "Калорії", ico: "▥" },
  { href: "/macros", label: "Макроси", ico: "◔" },
  { href: "/weight", label: "Вага", ico: "⚖" },
  { href: "/habits", label: "Звички", ico: "◷" },
  { href: "/report", label: "Звіт тижня", ico: "✎" },
  { href: "/entries", label: "Записи", ico: "☰" },
  { href: "/import", label: "Імпорт", ico: "⇪" },
  { href: "/settings", label: "Налаштування", ico: "⚙" },
];

type Theme = "system" | "light" | "dark";
const THEME_LABEL: Record<Theme, string> = { system: "◐ Тема: системна", light: "☀ Тема: світла", dark: "☾ Тема: темна" };

export function useThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    const t = localStorage.getItem("theme");
    if (t === "light" || t === "dark") setTheme(t);
  }, []);
  const cycle = () => {
    const next: Theme = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
    setTheme(next);
    if (next === "system") {
      localStorage.removeItem("theme");
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem("theme", next);
      document.documentElement.dataset.theme = next;
    }
    window.dispatchEvent(new Event("themechange"));
  };
  return { theme, cycle, label: THEME_LABEL[theme] };
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { cycle, label } = useThemeToggle();
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <PeriodProvider>
      <div className="app">
        <aside className="sidebar">
          <div className="brand">Food Tracker<span>харчування і вага</span></div>
          <nav className="nav">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={isActive(n.href) ? "active" : ""}>
                <span className="ico" aria-hidden>{n.ico}</span>{n.label}
              </Link>
            ))}
          </nav>
          <div className="spacer" />
          <button className="theme-btn" onClick={cycle}>{label}</button>
        </aside>
        <main className="main">{children}</main>
        <nav className="mobile-nav">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={isActive(n.href) ? "active" : ""}>
              <span className="ico" aria-hidden>{n.ico}</span>{n.label}
            </Link>
          ))}
          <a href="#" onClick={(e) => { e.preventDefault(); cycle(); }}><span className="ico">◐</span>Тема</a>
        </nav>
      </div>
    </PeriodProvider>
  );
}
