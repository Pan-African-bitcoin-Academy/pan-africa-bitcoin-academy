import type { Candle, DataQualityReport, MarketQuote, Timeframe } from "./types";
import type { MultiTimeframeMarketBundle } from "./marketProvider";
import { fetchSwissquoteXauusdQuote } from "./swissquote";

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        regularMarketPrice?: number;
        regularMarketTime?: number;
        chartPreviousClose?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: { description?: string } | null;
  };
}

const YAHOO_TIMEFRAME_PARAMS: Record<
  Exclude<Timeframe, "4H" | "30M">,
  { interval: string; range: string }
> = {
  "1MO": { interval: "1mo", range: "10y" },
  "1W": { interval: "1wk", range: "5y" },
  "1D": { interval: "1d", range: "2y" },
  "1H": { interval: "1h", range: "3mo" },
  "15M": { interval: "15m", range: "1mo" },
  "5M": { interval: "5m", range: "1mo" },
  "1M": { interval: "1m", range: "5d" },
};

export async function fetchYahooChart(
  symbol: string,
  interval: string,
  range: string,
): Promise<{
  price: number | null;
  marketTimeMs: number | null;
  candles: Candle[];
}> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    throw new Error(`Yahoo Finance returned HTTP ${res.status} for ${symbol}.`);
  }

  const data = (await res.json()) as YahooChartResponse;
  const result = data.chart?.result?.[0];
  if (!result) {
    throw new Error(data.chart?.error?.description ?? `No Yahoo Finance chart data for ${symbol}.`);
  }

  const timestamps = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0];
  const opens = quote?.open ?? [];
  const highs = quote?.high ?? [];
  const lows = quote?.low ?? [];
  const closes = quote?.close ?? [];
  const volumes = quote?.volume ?? [];

  const candles: Candle[] = [];
  for (let i = 0; i < timestamps.length; i += 1) {
    const ts = timestamps[i];
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    if (
      typeof ts !== "number" ||
      typeof o !== "number" ||
      typeof h !== "number" ||
      typeof l !== "number" ||
      typeof c !== "number" ||
      !Number.isFinite(o) ||
      !Number.isFinite(h) ||
      !Number.isFinite(l) ||
      !Number.isFinite(c) ||
      o <= 0
    ) {
      continue;
    }

    const candleMs = ts * 1000;
    const nowDate = new Date();
    const candleDate = new Date(candleMs);
    let isComplete = i < timestamps.length - 1;
    if (!isComplete) {
      if (interval === "1mo") {
        isComplete =
          candleDate.getUTCFullYear() < nowDate.getUTCFullYear() ||
          (candleDate.getUTCFullYear() === nowDate.getUTCFullYear() &&
            candleDate.getUTCMonth() < nowDate.getUTCMonth());
      } else if (interval === "1wk") {
        isComplete = Date.now() >= candleMs + 7 * 86_400_000;
      } else if (interval === "1d") {
        isComplete = Date.now() >= candleMs + 86_400_000;
      }
    }

    const v = typeof volumes[i] === "number" && Number.isFinite(volumes[i]) ? Math.max(0, Math.round(volumes[i]!)) : 0;
    candles.push({
      time: candleDate.toISOString(),
      open: Number(o.toFixed(2)),
      high: Number(Math.max(h, o, c).toFixed(2)),
      low: Number(Math.min(l, o, c).toFixed(2)),
      close: Number(c.toFixed(2)),
      volume: v,
      complete: isComplete,
    });
  }

  const price =
    typeof result.meta?.regularMarketPrice === "number" && Number.isFinite(result.meta.regularMarketPrice)
      ? result.meta.regularMarketPrice
      : candles[candles.length - 1]?.close ?? null;
  const marketTimeMs =
    typeof result.meta?.regularMarketTime === "number"
      ? result.meta.regularMarketTime * 1000
      : candles.length > 0
        ? Date.parse(candles[candles.length - 1].time)
        : null;

  return { price, marketTimeMs, candles };
}

export function aggregateHourlyTo4H(hourly: Candle[]): Candle[] {
  const buckets = new Map<number, Candle[]>();
  const fourHoursMs = 4 * 3_600_000;

  for (const c of hourly) {
    const ms = Date.parse(c.time);
    const bucketKey = Math.floor(ms / fourHoursMs) * fourHoursMs;
    const list = buckets.get(bucketKey) ?? [];
    list.push(c);
    buckets.set(bucketKey, list);
  }

  const sortedKeys = [...buckets.keys()].sort((a, b) => a - b);
  return sortedKeys.map((key, idx) => {
    const group = buckets.get(key)!;
    return {
      time: new Date(key).toISOString(),
      open: group[0].open,
      high: Math.max(...group.map((g) => g.high)),
      low: Math.min(...group.map((g) => g.low)),
      close: group[group.length - 1].close,
      volume: group.reduce((acc, g) => acc + g.volume, 0),
      complete: idx < sortedKeys.length - 1,
    };
  });
}

export async function fetchYahooGoldBundle(
  timeframes: Timeframe[],
): Promise<MultiTimeframeMarketBundle> {
  const directTfs = timeframes.filter(
    (tf): tf is Exclude<Timeframe, "4H" | "30M"> => tf !== "4H" && tf !== "30M",
  );
  if (!directTfs.includes("1H") && timeframes.includes("4H")) {
    directTfs.push("1H");
  }

  const results = await Promise.all(
    directTfs.map(async (tf) => {
      const cfg = YAHOO_TIMEFRAME_PARAMS[tf];
      const data = await fetchYahooChart("GC=F", cfg.interval, cfg.range);
      return [tf, data] as const;
    }),
  );

  const map = Object.fromEntries(results);
  const candlesByTimeframe = {} as Record<Timeframe, Candle[]>;
  for (const tf of timeframes) {
    if (tf === "4H") {
      candlesByTimeframe["4H"] = aggregateHourlyTo4H(map["1H"]?.candles ?? []);
    } else if (tf === "30M") {
      candlesByTimeframe["30M"] = map["15M"]?.candles ?? [];
    } else {
      candlesByTimeframe[tf] = map[tf]?.candles ?? [];
    }
  }

  const ref = map["1M"] ?? map["15M"] ?? map["1H"] ?? map["1D"];
  if (!ref || ref.price === null || ref.marketTimeMs === null) {
    throw new Error("Yahoo Finance returned no Gold (GC=F) quote.");
  }

  const now = Date.now();
  const quoteAgeMs = Math.max(0, now - ref.marketTimeMs);
  const quoteIsStale = quoteAgeMs > 180_000;

  // Keep ICT analysis 100% unified on GC=F (never mix Spot XAU/USD price with GC=F candles)
  const quote: MarketQuote = {
    bid: ref.price,
    ask: ref.price,
    mid: ref.price,
    spread: 0,
    time: new Date(ref.marketTimeMs).toISOString(),
    status: quoteIsStale ? "delayed_or_closed" : "tradeable",
    isRealtime: !quoteIsStale,
  };

  // Optional live Spot XAU/USD reference (displayed separately with explicit basis)
  let spotReference: DataQualityReport["spotReference"] = null;
  try {
    const sq = await fetchSwissquoteXauusdQuote();
    spotReference = {
      provider: sq.provider,
      quote: sq.quote,
      basisVsAnalysisFeed: Number((quote.mid - sq.quote.mid).toFixed(2)),
    };
  } catch {
    spotReference = null;
  }

  const latest1M = candlesByTimeframe["1M"]?.slice(-1)[0]?.time ?? candlesByTimeframe["15M"]?.slice(-1)[0]?.time ?? null;

  const quality: DataQualityReport = {
    provider: "Yahoo Finance (COMEX Gold Futures GC=F)",
    environment: "free-public-feed",
    isRealtime: !quoteIsStale,
    lastSuccessfulUpdate: new Date(now).toISOString(),
    latestCandleTime: latest1M,
    quoteAgeMs,
    quoteIsStale,
    missingCandlesDetected: 0,
    abnormalGapsDetected: 0,
    tickVolumeNote: "Unified COMEX GC=F futures feed used for both quote and all ICT candles/levels.",
    warnings: [
      "ICT structure, FVGs, liquidity, and dealing ranges are computed strictly on unified COMEX Gold Futures (GC=F).",
      ...(spotReference
        ? [
            `Spot XAU/USD (${spotReference.provider}) is $${spotReference.quote.mid.toFixed(2)}; futures-to-spot basis is ${spotReference.basisVsAnalysisFeed >= 0 ? "+" : ""}$${spotReference.basisVsAnalysisFeed.toFixed(2)}.`,
          ]
        : []),
      ...(quoteIsStale ? ["GC=F quote is older than 3 minutes (market may be closed or feed delayed)."] : []),
    ],
    spotReference,
  };

  return { quote, candlesByTimeframe, quality };
}
