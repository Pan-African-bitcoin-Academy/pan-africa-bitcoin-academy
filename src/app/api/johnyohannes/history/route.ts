import { NextRequest, NextResponse } from "next/server";
import { authorizeJohnyohannesRequest } from "@/lib/johnyohannes/auth";
import { fetchBiasHistoryAndMetrics } from "@/lib/johnyohannes/persistence";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authError = authorizeJohnyohannesRequest(request);
  if (authError) return authError;

  const history = await fetchBiasHistoryAndMetrics();
  return NextResponse.json(history, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
