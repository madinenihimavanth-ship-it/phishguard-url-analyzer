import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { deleteScan } from "@/lib/store";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const { id } = await params;
  try {
    const removed = await deleteScan(id, user.id);
    if (!removed) {
      return NextResponse.json({ error: "Scan not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not delete scan." }, { status: 500 });
  }
}
