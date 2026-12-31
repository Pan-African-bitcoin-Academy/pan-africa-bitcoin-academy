import {
  fetchOandaJson,
  getOandaConfig,
  normalizeOandaCandles,
  normalizeOandaQuote,
  OANDA_GRANULARITIES,
  OandaProviderError,
  type OandaGranularity,
} from "./oanda";
import type { Candle, DataQualityReport, MarketQuote, Timeframe } from "./types";
import { fetchYahooGoldBundle } from "./yahoo";

const TIMEFRAME_TO_OANDA: Record<Timeframe, OandaGranularity> = {
  "1MO": "M",
  "1W": "W",
  "1D": "D",
  "4H": "H4",
  "1H": "H1",
  "30M": "M30",
  "15M": "M15",
  "5M": "M5",
  "1M": "M1",
};

const TIMEFRAME_INTERVAL_MS: Record<Timeframe, number> = {
  "1MO": 2_592_000_000,
  "1W": 604_800_000,
  "1D": 86_400_000,
  "4H": 14_400_000,
  "1H": 3_600_000,
  "30M": 1_800_000,
  "15M": 900_000,
  "5M": 300_000,
  "1M": 60_000,
};

const TIMEFRAME_COUNTS: Record<Timeframe, number> = {
  "1MO": 120,
  "1W": 260,
  "1D": 500,
  "4H": 500,
  "1H": 500,
  "30M": 300,
  "15M": 400,
  "5M": 350,
  "1M": 300,
};

export interface MultiTimeframeMarketBundle {
  quote: MarketQuote;
  candlesByTimeframe: Record<Timeframe, Candle[]>;
  quality: DataQualityReport;
}

const HTF_CACHE_TTL_MS: Partial<Record<Timeframe, number>> = {
  "1MO": 10 * 60_000,
  "1W": 10 * 60_000,
  "1D": 10 * 60_000,
  "4H": 3 * 60_000,
};

const candleCache = new Map<string, { expiresAt: number; candles: Candle[] }>();

function getCachedCandles(providerKey: string, timeframe: Timeframe): Candle[] | null {
  const ttl = HTF_CACHE_TTL_MS[timeframe];
  if (!ttl) return null;
  const entry = candleCache.get(`${providerKey}:${timeframe}`);
  if (!entry || Date.now() > entry.expiresAt) return null;
  return entry.candles;
}

function setCachedCandles(providerKey: string, timeframe: Timeframe, candles: Candle[]): void {
  const ttl = HTF_CACHE_TTL_MS[timeframe];
  if (!ttl || candles.length === 0) return;
  candleCache.set(`${providerKey}:${timeframe}`, {
    expiresAt: Date.now() + ttl,
    candles,
  });
}

function inspectCandleQuality(candles: Candle[], timeframe: Timeframe) {
  let missing = 0;
  let abnormalGaps = 0;
  const expectedMs = TIMEFRAME_INTERVAL_MS[timeframe];

  for (let i = 1; i < candles.length; i += 1) {
    const prev = candles[i - 1];
    const cur = candles[i];
    const deltaMs = Date.parse(cur.time) - Date.parse(prev.time);
    if (deltaMs > expectedMs * 3.5 && timeframe !== "1D" && timeframe !== "1W" && timeframe !== "1MO") {
      missing += 1;
    }
    const gapPct = prev.close > 0 ? Math.abs(cur.open - prev.close) / prev.close : 0;
    if (gapPct > 0.015) {
      abnormalGaps += 1;
    }
  }
  return { missing, abnormalGaps };
}

async function fetchFromOanda(timeframes: Timeframe[]): Promise<MultiTimeframeMarketBundle> {
  let config: ReturnType<typeof getOandaConfig>;
  try {
    config = getOandaConfig();
  } catch (error) {
    if (error instanceof OandaProviderError && error.statusCode === 503) {
      throw new OandaProviderError(
        "DATA UNAVAILABLE: Configure OANDA_API_TOKEN and OANDA_ACCOUNT_ID (or TWELVEDATA_API_KEY) for live XAUUSD data.",
        503,
      );
    }
    throw error;
  }

  const { accountId, environment, baseUrl } = config;
  const account = encodeURIComponent(accountId);

  const priceUrl = new URL(`${baseUrl}/accounts/${account}/pricing`);
  priceUrl.searchParams.set("instruments", "XAU_USD");

  const candleRequests = timeframes.map(async (tf) => {
    const cached = getCachedCandles(`oanda:${environment}`, tf);
    if (cached) return [tf, cached] as const;

    const gran = TIMEFRAME_TO_OANDA[tf];
    const url = new URL(`${baseUrl}/accounts/${account}/instruments/XAU_USD/candles`);
    url.searchParams.set("granularity", gran);
    url.searchParams.set("count", String(Math.min(TIMEFRAME_COUNTS[tf], OANDA_GRANULARITIES[gran].count)));
    url.searchParams.set("price", "MBA");
    const payload = await fetchOandaJson(url);
    const normalized = normalizeOandaCandles(payload);
    setCachedCandles(`oanda:${environment}`, tf, normalized);
    return [tf, normalized] as const;
  });

  const [quotePayload, ...candleEntries] = await Promise.all([
    fetchOandaJson(priceUrl),
    ...candleRequests,
  ]);

  const rawQuote = normalizeOandaQuote(quotePayload);
  const candlesByTimeframe = Object.fromEntries(candleEntries) as Record<Timeframe, Candle[]>;

  const now = Date.now();
  const quoteAgeMs = Math.max(0, now - Date.parse(rawQuote.time));
  const quoteIsStale = quoteAgeMs > 120_000;

  let missingCandlesDetected = 0;
  let abnormalGapsDetected = 0;
  for (const tf of timeframes) {
    const q = inspectCandleQuality(candlesByTimeframe[tf], tf);
    missingCandlesDetected += q.missing;
    abnormalGapsDetected += q.abnormalGaps;
  }

  const latest1M = candlesByTimeframe["1M"]?.slice(-1)[0]?.time ?? candlesByTimeframe["15M"]?.slice(-1)[0]?.time ?? null;
  const warnings: string[] = [];
  if (quoteIsStale) warnings.push("Quote timestamp is older than 2 minutes (market may be closed or feed delayed).");
  if (missingCandlesDetected > 0) warnings.push(`${missingCandlesDetected} intraday candle interval gaps detected.`);
  if (abnormalGapsDetected > 0) warnings.push(`${abnormalGapsDetected} abnormal price gaps (>1.5%) detected.`);

  return {
    quote: {
      ...rawQuote,
      isRealtime: !quoteIsStale,
    },
    candlesByTimeframe,
    quality: {
      provider: `OANDA (${environment})`,
      environment,
      isRealtime: !quoteIsStale,
      lastSuccessfulUpdate: new Date(now).toISOString(),
      latestCandleTime: latest1M,
      quoteAgeMs,
      quoteIsStale,
      missingCandlesDetected,
      abnormalGapsDetected,
      tickVolumeNote: "OANDA candle volume is tick volume, not centralized exchange volume.",
      warnings,
    },
  };
}

export async function fetchLiveXauusdBundle(
  timeframes: Timeframe[] = ["1MO", "1W", "1D", "4H", "1H", "15M", "5M", "1M"],
): Promise<MultiTimeframeMarketBundle> {
  const hasOanda = Boolean(process.env.OANDA_API_TOKEN?.trim() && process.env.OANDA_ACCOUNT_ID?.trim());
  if (hasOanda) {
    return fetchFromOanda(timeframes);
  }

  // Use HTF cache for Yahoo Finance as well
  const uncached: Timeframe[] = [];
  const cachedMap: Partial<Record<Timeframe, Candle[]>> = {};
  for (const tf of timeframes) {
    const cached = getCachedCandles("yahoo:GC=F", tf);
    if (cached) cachedMap[tf] = cached;
    else uncached.push(tf);
  }

  const freshBundle = await fetchYahooGoldBundle(uncached.length > 0 ? uncached : ["1M"]);
  for (const tf of uncached) {
    const candles = freshBundle.candlesByTimeframe[tf];
    if (candles) setCachedCandles("yahoo:GC=F", tf, candles);
  }

  return {
    ...freshBundle,
    candlesByTimeframe: {
      ...freshBundle.candlesByTimeframe,
      ...cachedMap,
    },
  };
}
