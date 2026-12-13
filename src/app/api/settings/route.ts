import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSettings, saveSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getSettings(getDb()));
}

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ errors: ["Некоректні дані"] }, { status: 400 });
  const { settings, errors } = saveSettings(getDb(), body);
  return NextResponse.json({ settings, errors }, { status: errors.length ? 400 : 200 });
}
