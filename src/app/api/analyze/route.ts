import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { analyzeUrl, normalizeUrl } from "@/lib/analyzer";
import { saveScan } from "@/lib/store";

export async function POST(request: Request) {
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body: { url?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const input = (body.url ?? "").toString();
  const check = normalizeUrl(input);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const result = analyzeUrl(check);

  try {
    const record = await saveScan({
      userId: user.id,
      url: input.trim(),
      normalizedUrl: result.normalizedUrl,
      score: result.score,
      level: result.level,
      flags: result.flags,
      recommendations: result.recommendations,
    });
    return NextResponse.json({ id: record.id, ...result, createdAt: record.createdAt });
  } catch {
    // Analysis still succeeds even if persistence hiccups.
    return NextResponse.json({ ...result, id: null, createdAt: new Date().toISOString() });
  }
}
