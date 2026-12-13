import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import * as A from "@/lib/analytics";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const ctx = A.loadCtx(getDb());
  const period = A.parsePeriod(req.nextUrl.searchParams);
  switch (kind) {
    case "dashboard": return NextResponse.json(A.dashboard(ctx));
    case "calories": return NextResponse.json(A.calories(ctx, period));
    case "macros": return NextResponse.json(A.macros(ctx, period));
    case "weight": return NextResponse.json(A.weight(ctx, period));
    case "habits": return NextResponse.json(A.habits(ctx, period));
    case "report": return NextResponse.json(A.weekReport(ctx, req.nextUrl.searchParams.get("week")));
    default: return NextResponse.json({ error: "Невідомий розділ статистики" }, { status: 404 });
  }
}
