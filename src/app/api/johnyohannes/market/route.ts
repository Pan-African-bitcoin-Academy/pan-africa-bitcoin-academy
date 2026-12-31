import { NextRequest, NextResponse } from "next/server";
import { authorizeJohnyohannesRequest } from "@/lib/johnyohannes/auth";
import {
  fetchOandaMarket,
  OANDA_GRANULARITIES,
  OandaProviderError,
  type OandaGranularity,
} from "@/lib/johnyohannes/oanda";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authError = authorizeJohnyohannesRequest(request);
  if (authError) return authError;

  const requestedGranularity = request.nextUrl.searchParams.get("granularity") ?? "H1";
  if (!Object.hasOwn(OANDA_GRANULARITIES, requestedGranularity)) {
    return NextResponse.json({ error: "Unsupported candle timeframe." }, { status: 400 });
  }

  try {
    const data = await fetchOandaMarket(requestedGranularity as OandaGranularity);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof OandaProviderError) {
      return NextResponse.json(
        {
          status: error.statusCode === 503 ? "DATA_UNAVAILABLE" : "DATA_ERROR",
          provider: "OANDA",
          error: error.message,
        },
        { status: error.statusCode },
      );
    }
    console.error("Johnyohannes market data request failed:", error);
    return NextResponse.json(
      { status: "DATA_ERROR", provider: "OANDA", error: "Unexpected market data error." },
      { status: 502 },
    );
  }
}
