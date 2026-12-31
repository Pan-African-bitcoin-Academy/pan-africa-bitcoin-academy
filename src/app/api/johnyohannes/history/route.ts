import { NextRequest, NextResponse } from "next/server";
import { authorizeJohnyohannesRequest } from "@/lib/johnyohannes/auth";
import {
  evaluateMatureBiasReports,
  fetchBiasHistoryAndMetrics,
} from "@/lib/johnyohannes/persistence";
import { fetchYahooChart } from "@/lib/johnyohannes/yahoo";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authError = authorizeJohnyohannesRequest(request);
  if (authError) return authError;

  const history = await fetchBiasHistoryAndMetrics();
  return NextResponse.json(history, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: NextRequest) {
  const authError = authorizeJohnyohannesRequest(request);
  if (authError) return authError;

  let fallbackHourly = [] as Awaited<ReturnType<typeof fetchYahooChart>>["candles"];
  try {
    const yahoo = await fetchYahooChart("GC=F", "1h", "1mo");
    fallbackHourly = yahoo.candles;
  } catch {
    // Use stored candles only
  }

  const evaluation = await evaluateMatureBiasReports(fallbackHourly);
  const history = await fetchBiasHistoryAndMetrics();
  return NextResponse.json(
    { ...history, ...evaluation },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
