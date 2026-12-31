import { NextRequest, NextResponse } from "next/server";
import { requireStudent } from "@/lib/session";

export function isJohnyohannesOwnerEmail(email: string | null | undefined): boolean {
  const ownerEmail = process.env.JOHNYOHANNES_OWNER_EMAIL?.trim().toLowerCase();
  return Boolean(ownerEmail && email?.trim().toLowerCase() === ownerEmail);
}

export function authorizeJohnyohannesRequest(request: NextRequest): NextResponse | null {
  const session = requireStudent(request);
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (!process.env.JOHNYOHANNES_OWNER_EMAIL?.trim()) {
    return NextResponse.json(
      { error: "Owner access is not configured for this workspace." },
      { status: 503 },
    );
  }

  if (!isJohnyohannesOwnerEmail(session.email)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  return null;
}
