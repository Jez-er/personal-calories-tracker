import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { loadCtx, meta } from "@/lib/analytics";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(meta(loadCtx(getDb())));
}
