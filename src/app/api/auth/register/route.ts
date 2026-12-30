import { NextResponse } from "next/server";
import { hashPassword, issueSession } from "@/lib/auth";
import { createUser } from "@/lib/store";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  let body: { email?: string; password?: string; name?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const name = (body.name ?? "").trim();

  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters long." },
      { status: 400 },
    );
  }
  if (!name) {
    return NextResponse.json({ error: "Please enter your name." }, { status: 400 });
  }

  try {
    const user = await createUser(email, name, hashPassword(password));
    await issueSession({ id: user.id, email: user.email, name: user.name });
    return NextResponse.json(
      { user: { id: user.id, email: user.email, name: user.name } },
      { status: 201 },
    );
  } catch (err) {
    const message =
      err instanceof Error && err.message.includes("already exists")
        ? err.message
        : "Registration failed. Please try again.";
    return NextResponse.json({ error: message }, { status: err instanceof Error && err.message.includes("already exists") ? 409 : 500 });
  }
}
