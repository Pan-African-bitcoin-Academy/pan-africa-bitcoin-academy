import { NextRequest, NextResponse } from "next/server";
import { authorizeJohnyohannesRequest } from "@/lib/johnyohannes/auth";
import { fetchOandaJson, getOandaConfig, normalizeOandaQuote } from "@/lib/johnyohannes/oanda";
import { fetchSwissquoteXauusdQuote } from "@/lib/johnyohannes/swissquote";
import { fetchYahooChart } from "@/lib/johnyohannes/yahoo";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authError = authorizeJohnyohannesRequest(request);
  if (authError) return authError;

  const hasOanda = Boolean(process.env.OANDA_API_TOKEN?.trim() && process.env.OANDA_ACCOUNT_ID?.trim());
  if (hasOanda) {
    try {
      const cfg = getOandaConfig();
      const priceUrl = new URL(`${cfg.baseUrl}/accounts/${encodeURIComponent(cfg.accountId)}/pricing`);
      priceUrl.searchParams.set("instruments", "XAU_USD");
      const raw = await fetchOandaJson(priceUrl);
      const quote = normalizeOandaQuote(raw);
      const ageMs = Math.max(0, Date.now() - Date.parse(quote.time));
      return NextResponse.json(
        {
          status: "LIVE",
          provider: `OANDA (${cfg.environment})`,
          quote: { ...quote, isRealtime: ageMs <= 120_000 },
        },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    } catch {
      // Fall through to Swissquote
    }
  }

  try {
    const live = await fetchSwissquoteXauusdQuote();
    return NextResponse.json(
      { status: "LIVE", provider: live.provider, quote: live.quote },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    try {
      const yahoo = await fetchYahooChart("GC=F", "1m", "1d");
      if (yahoo.price !== null && yahoo.marketTimeMs !== null) {
        const ageMs = Math.max(0, Date.now() - yahoo.marketTimeMs);
        return NextResponse.json(
          {
            status: "LIVE",
            provider: "Yahoo Finance (GC=F)",
            quote: {
              bid: yahoo.price,
              ask: yahoo.price,
              mid: yahoo.price,
              spread: 0,
              time: new Date(yahoo.marketTimeMs).toISOString(),
              status: ageMs <= 180_000 ? "tradeable" : "delayed_or_closed",
              isRealtime: ageMs <= 180_000,
            },
          },
          { headers: { "Cache-Control": "private, no-store" } },
        );
      }
    } catch {
      // Unavailable
    }
  }

  return NextResponse.json(
    { status: "DATA_UNAVAILABLE", error: "No live Gold quote provider reachable." },
    { status: 503, headers: { "Cache-Control": "private, no-store" } },
  );
}
