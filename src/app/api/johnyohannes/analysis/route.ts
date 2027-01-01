import { NextRequest, NextResponse } from "next/server";
import { authorizeJohnyohannesRequest } from "@/lib/johnyohannes/auth";
import { computeDirectionalBias } from "@/lib/johnyohannes/ict/biasEngine";
import { detectLiquidityPools } from "@/lib/johnyohannes/ict/liquidity";
import { detectFairValueGaps, detectPDArrays } from "@/lib/johnyohannes/ict/pdArrays";
import { computeDealingRange } from "@/lib/johnyohannes/ict/premiumDiscount";
import { buildInstitutionalNarrative } from "@/lib/johnyohannes/ict/narrativeEngine";
import { detectMarketRegime } from "@/lib/johnyohannes/ict/regimeEngine";
import { analyzeSessions } from "@/lib/johnyohannes/ict/sessions";
import { detectMarketStructure, detectSwingPoints } from "@/lib/johnyohannes/ict/structure";
import { fetchMacroSnapshot } from "@/lib/johnyohannes/macro";
import { fetchLiveXauusdBundle } from "@/lib/johnyohannes/marketProvider";
import { OandaProviderError } from "@/lib/johnyohannes/oanda";
import { persistBiasSnapshot, persistCandles } from "@/lib/johnyohannes/persistence";
import type { SwingPoint, Timeframe, TimeframeAnalysis } from "@/lib/johnyohannes/types";

export const dynamic = "force-dynamic";

const ANALYZED_TIMEFRAMES: Timeframe[] = ["1MO", "1W", "1D", "4H", "1H", "15M", "5M", "1M"];

export async function GET(request: NextRequest) {
  const authError = authorizeJohnyohannesRequest(request);
  if (authError) return authError;

  const macroPromise = fetchMacroSnapshot();

  try {
    const [bundle, macro] = await Promise.all([
      fetchLiveXauusdBundle(ANALYZED_TIMEFRAMES),
      macroPromise,
    ]);

    const currentPrice = bundle.quote.mid;
    const swingsByTimeframe: Partial<Record<Timeframe, SwingPoint[]>> = {};

    const timeframeAnalyses: TimeframeAnalysis[] = [];
    for (const tf of ANALYZED_TIMEFRAMES) {
      const candles = bundle.candlesByTimeframe[tf] ?? [];
      const swings = detectSwingPoints(candles, tf);
      swingsByTimeframe[tf] = swings;

      const structure = detectMarketStructure(candles, swings, tf);
      const fvgs = detectFairValueGaps(candles, tf, currentPrice);
      const pdArrays = detectPDArrays(candles, fvgs, structure.events, tf, currentPrice);

      const dailyRef = timeframeAnalyses.find((t) => t.timeframe === "1D");
      const dealingRange = computeDealingRange({
        timeframe: tf,
        swings,
        currentPrice,
        fvgs,
        pdArrays,
        parentDirection: tf === "4H" || tf === "1H" || tf === "15M" ? dailyRef?.direction : undefined,
        parentRange:
          (tf === "4H" || tf === "1H" || tf === "15M") && dailyRef?.dealingRange
            ? { high: dailyRef.dealingRange.rangeHigh, low: dailyRef.dealingRange.rangeLow }
            : null,
      });

      const closed = candles.filter((c) => c.complete);
      const prevCandle = closed.length >= 1 ? closed[closed.length - 1] : null;
      const priorCandle = closed.length >= 2 ? closed[closed.length - 2] : null;
      const curCandle = candles.length >= 1 ? candles[candles.length - 1] : null;

      timeframeAnalyses.push({
        timeframe: tf,
        candleCount: candles.length,
        latestCandleTime: candles[candles.length - 1]?.time ?? null,
        direction: structure.direction,
        swingDirection: structure.swingDirection,
        deliveryState: structure.deliveryState,
        structureLabel: structure.structureLabel,
        swings: swings.slice(-10),
        structureEvents: structure.events,
        displacements: structure.displacements,
        fvgs,
        pdArrays,
        dealingRange,
        previousPeriodHigh: prevCandle?.high ?? null,
        previousPeriodLow: prevCandle?.low ?? null,
        previousPeriodClose: prevCandle?.close ?? null,
        priorToPreviousHigh: priorCandle?.high ?? null,
        priorToPreviousLow: priorCandle?.low ?? null,
        currentPeriodOpen: curCandle?.open ?? null,
        notes: [],
      });
    }

    const dailyOpen = (bundle.candlesByTimeframe["1D"] ?? []).slice(-1)[0]?.open ?? null;
    const weeklyOpen = (bundle.candlesByTimeframe["1W"] ?? []).slice(-1)[0]?.open ?? null;
    const sessions = analyzeSessions(bundle.candlesByTimeframe["15M"] ?? [], new Date(), dailyOpen, weeklyOpen);

    const allStructureEvents = timeframeAnalyses.flatMap((t) => t.structureEvents);
    const liquidity = detectLiquidityPools({
      currentPrice,
      dailyCandles: bundle.candlesByTimeframe["1D"] ?? [],
      weeklyCandles: bundle.candlesByTimeframe["1W"] ?? [],
      monthlyCandles: bundle.candlesByTimeframe["1MO"] ?? [],
      intradayCandles: bundle.candlesByTimeframe["15M"] ?? [],
      swingsByTimeframe,
      sessionLevels: [
        {
          label: "Asian Session",
          high: sessions.asian.high,
          low: sessions.asian.low,
          time: bundle.quote.time,
        },
        {
          label: "London Session",
          high: sessions.london.high,
          low: sessions.london.low,
          time: bundle.quote.time,
        },
        {
          label: "New York Session",
          high: sessions.newYork.high,
          low: sessions.newYork.low,
          time: bundle.quote.time,
        },
      ],
      structureEvents: allStructureEvents,
    });

    const dailyAnalysis = timeframeAnalyses.find((t) => t.timeframe === "1D");
    const weeklyAnalysis = timeframeAnalyses.find((t) => t.timeframe === "1W");
    const fourHourAnalysis = timeframeAnalyses.find((t) => t.timeframe === "4H");
    const primaryDealingRange = dailyAnalysis?.dealingRange ?? fourHourAnalysis?.dealingRange ?? null;

    const regime = detectMarketRegime({
      dailyCandles: bundle.candlesByTimeframe["1D"] ?? [],
      fourHourCandles: bundle.candlesByTimeframe["4H"] ?? [],
      dailyAnalysis,
      weeklyAnalysis,
      macro,
    });

    const bias = computeDirectionalBias({
      currentPrice,
      provider: bundle.quality.provider,
      dataTimestamp: bundle.quote.time,
      timeframes: timeframeAnalyses,
      liquidityPools: liquidity.pools,
      sweeps: liquidity.sweeps,
      nearestBsl: liquidity.nearestBsl,
      nearestSsl: liquidity.nearestSsl,
      primaryDealingRange,
      sessions,
      macro,
      regime,
      quality: bundle.quality,
    });

    // SMT Divergence checks: Gold vs DXY (inverse) & Gold vs Silver (positive correlation)
    if (macro.dxy.available && dailyAnalysis) {
      if (dailyAnalysis.direction === "BULLISH" && macro.dxy.direction === "BULLISH") {
        macro.dxy.smtDivergence =
          "SMT Divergence: Both Gold (1D) and DXY are printing bullish structure — watch for institutional manipulation or safe-haven decoupling.";
      } else if (dailyAnalysis.direction === "BEARISH" && macro.dxy.direction === "BEARISH") {
        macro.dxy.smtDivergence =
          "SMT Divergence: Both Gold (1D) and DXY are printing bearish structure — conflicting inverse correlation.";
      } else {
        macro.dxy.smtDivergence = null;
      }
    }

    if (macro.silverSmt?.available && dailyAnalysis) {
      const goldHighs = dailyAnalysis.swings.filter((s) => s.type === "HIGH").slice(-2);
      const goldLows = dailyAnalysis.swings.filter((s) => s.type === "LOW").slice(-2);
      const goldMadeHH = goldHighs.length === 2 ? goldHighs[1].price > goldHighs[0].price : false;
      const goldMadeLL = goldLows.length === 2 ? goldLows[1].price < goldLows[0].price : false;

      const gold4HHighs = fourHourAnalysis?.swings.filter((s) => s.type === "HIGH").slice(-2) ?? [];
      const gold4HLows = fourHourAnalysis?.swings.filter((s) => s.type === "LOW").slice(-2) ?? [];
      const gold4HHH = gold4HHighs.length === 2 ? gold4HHighs[1].price > gold4HHighs[0].price : false;
      const gold4HLL = gold4HLows.length === 2 ? gold4HLows[1].price < gold4HLows[0].price : false;

      if (goldMadeLL && macro.silverSmt.madeLowerLow === false) {
        macro.silverSmt.divergence =
          "Bullish Silver SMT (1D): Gold printed a lower low while Silver (SI=F) held a higher low — selling pressure may be weakening.";
      } else if (goldMadeHH && macro.silverSmt.madeHigherHigh === false) {
        macro.silverSmt.divergence =
          "Bearish Silver SMT (1D): Gold printed a higher high while Silver (SI=F) failed to confirm — upside momentum divergence.";
      } else if (gold4HLL && macro.silverSmt.madeLowerLow4H === false) {
        macro.silverSmt.divergence =
          "Bullish Silver SMT (4H): Gold swept a 4H lower low while Silver (SI=F) held a higher low — intraday accumulation clue.";
      } else if (gold4HHH && macro.silverSmt.madeHigherHigh4H === false) {
        macro.silverSmt.divergence =
          "Bearish Silver SMT (4H): Gold swept a 4H higher high while Silver (SI=F) held a lower high — intraday distribution clue.";
      } else {
        macro.silverSmt.divergence = null;
      }
    }

    const narrative = buildInstitutionalNarrative({
      currentPrice,
      timeframes: timeframeAnalyses,
      liquidityPools: liquidity.pools,
      sweeps: liquidity.sweeps,
      primaryDealingRange,
      sessions,
      macro,
      bias,
    });

    // Best-effort persistence to Supabase (non-blocking for response)
    void Promise.all([
      persistBiasSnapshot(bias),
      persistCandles(bundle.quality.provider, "1D", bundle.candlesByTimeframe["1D"] ?? []),
      persistCandles(bundle.quality.provider, "1H", bundle.candlesByTimeframe["1H"] ?? []),
    ]);

    return NextResponse.json(
      {
        status: "LIVE",
        quote: bundle.quote,
        quality: bundle.quality,
        bias,
        narrative,
        timeframes: timeframeAnalyses,
        liquidity,
        primaryDealingRange,
        sessions,
        macro,
        chartCandles: {
          "1H": (bundle.candlesByTimeframe["1H"] ?? []).slice(-72),
          "15M": (bundle.candlesByTimeframe["15M"] ?? []).slice(-72),
        },
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    const macro = await macroPromise;
    if (error instanceof OandaProviderError) {
      return NextResponse.json(
        {
          status: "DATA_UNAVAILABLE",
          provider: "OANDA",
          error: error.message,
          macro,
        },
        { status: error.statusCode, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    console.error("Johnyohannes analysis pipeline failed:", error);
    return NextResponse.json(
      {
        status: "DATA_UNAVAILABLE",
        provider: "OANDA",
        error: "Unexpected error while running market analysis.",
        macro,
      },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
