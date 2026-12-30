import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { listScans } from "@/lib/store";

export async function GET() {
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  try {
    // Strictly scoped to the authenticated user's own scans.
    const scans = await listScans(user.id);
    return NextResponse.json({ scans });
  } catch {
    return NextResponse.json({ error: "Could not load history." }, { status: 500 });
  }
}
