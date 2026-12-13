import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { importFiles } from "@/lib/importer";

export const dynamic = "force-dynamic";

const MAX_BYTES = 30 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (!files.length) {
    return NextResponse.json({ error: "Додайте .xlsx або .csv файли" }, { status: 400 });
  }
  if (files.some((f) => f.size > MAX_BYTES)) {
    return NextResponse.json({ error: "Файл завеликий (максимум 30 МБ)" }, { status: 413 });
  }
  const report = await importFiles(
    getDb(),
    await Promise.all(files.map(async (f) => ({ name: f.name, data: Buffer.from(await f.arrayBuffer()) }))),
    { source: "web", dryRun: form.get("dryRun") === "1" },
  );
  return NextResponse.json(report);
}
