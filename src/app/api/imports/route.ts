import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = getDb()
    .prepare("SELECT id, started_at, source, filenames, dry_run, added, updated, unchanged, skipped, report FROM import_runs ORDER BY id DESC LIMIT 50")
    .all() as Record<string, unknown>[];
  return NextResponse.json(
    rows.map((r) => ({ ...r, filenames: JSON.parse(String(r.filenames)), report: JSON.parse(String(r.report)) })),
  );
}
