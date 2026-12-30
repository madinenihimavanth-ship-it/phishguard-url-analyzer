import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth";

export async function POST() {
  try {
    await destroySession();
  } catch {
    // Session may already be gone; the cookie is cleared regardless.
  }
  return NextResponse.json({ ok: true });
}
