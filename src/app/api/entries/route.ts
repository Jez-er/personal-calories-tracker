import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const TABLES = {
  food: {
    cols: ["id", "date", "time", "meal", "item", "amount", "unit", "kcal", "protein_g", "fat_g", "carbs_g", "fiber_g", "sugar_g", "is_drink", "source", "confidence", "note"],
    search: ["id", "item", "meal", "note", "source", "confidence"],
    defaultSort: "date DESC, time DESC",
  },
  days: {
    cols: ["date", "kcal_total", "protein_g", "fat_g", "carbs_g", "fiber_g", "sugar_g", "water_ml", "kcal_target", "deficit_est", "meals_count", "first_meal_time", "last_meal_time", "steps", "note"],
    search: ["date", "note"],
    defaultSort: "date DESC",
  },
  weight: {
    cols: ["id", "date", "time", "weight_kg", "note"],
    search: ["id", "date", "note"],
    defaultSort: "date DESC, time DESC",
  },
} as const;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const type = (sp.get("type") ?? "food") as keyof typeof TABLES;
  const spec = TABLES[type];
  if (!spec) return NextResponse.json({ error: "Невідомий тип" }, { status: 400 });

  const where: string[] = [];
  const args: (string | number)[] = [];
  const q = sp.get("q")?.trim();
  if (q) {
    where.push(`(${spec.search.map((c) => `instr(ulower(COALESCE(${c}, '')), ?) > 0`).join(" OR ")})`);
    spec.search.forEach(() => args.push(q.toLocaleLowerCase("uk")));
  }
  const from = sp.get("from"), to = sp.get("to");
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) { where.push("date >= ?"); args.push(from); }
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) { where.push("date <= ?"); args.push(to); }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const sortCol = sp.get("sort");
  const dir = sp.get("dir") === "asc" ? "ASC" : "DESC";
  const order = sortCol && (spec.cols as readonly string[]).includes(sortCol) ? `${sortCol} ${dir}, date DESC` : spec.defaultSort;
  const pageSize = Math.min(Math.max(Number(sp.get("pageSize")) || 50, 10), 500);
  const page = Math.max(Number(sp.get("page")) || 1, 1);

  const db = getDb();
  const total = (db.prepare(`SELECT COUNT(*) n FROM ${type} ${w}`).get(...args) as { n: number }).n;
  const rows = db
    .prepare(`SELECT ${spec.cols.join(", ")} FROM ${type} ${w} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...args, pageSize, (page - 1) * pageSize);
  return NextResponse.json({ type, columns: spec.cols, rows, total, page, pageSize });
}
