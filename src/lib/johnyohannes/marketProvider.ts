import {
  normalizeOandaCandles,
  normalizeOandaQuote,
  OANDA_GRANULARITIES,
  OandaProviderError,
  type OandaGranularity,
} from "./oanda";
import type { Candle, DataQualityReport, MarketQuote, Timeframe } from "./types";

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

async function fetchOandaJson(url: URL, token: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new OandaProviderError("Unable to reach the OANDA data service.", 502);
  }

  if (!response.ok) {
    const statusCode = response.status === 401 || response.status === 403 ? 503 : 502;
    const message =
      response.status === 401 || response.status === 403
        ? "OANDA rejected credentials; verify OANDA_API_TOKEN, OANDA_ACCOUNT_ID, and OANDA_ENVIRONMENT."
        : `OANDA request failed with HTTP ${response.status}.`;
    throw new OandaProviderError(message, statusCode);
  }

  return (await response.json()) as unknown;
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
  const token = process.env.OANDA_API_TOKEN?.trim();
  const accountId = process.env.OANDA_ACCOUNT_ID?.trim();
  const environment = process.env.OANDA_ENVIRONMENT?.trim().toLowerCase() || "practice";

  if (!token || !accountId) {
    throw new OandaProviderError(
      "DATA UNAVAILABLE: Configure OANDA_API_TOKEN and OANDA_ACCOUNT_ID (or TWELVEDATA_API_KEY) for live XAUUSD data.",
      503,
    );
  }

  const baseUrl =
    environment === "live"
      ? "https://api-fxtrade.oanda.com/v3"
      : "https://api-fxpractice.oanda.com/v3";
  const account = encodeURIComponent(accountId);

  const priceUrl = new URL(`${baseUrl}/accounts/${account}/pricing`);
  priceUrl.searchParams.set("instruments", "XAU_USD");

  const candleRequests = timeframes.map(async (tf) => {
    const gran = TIMEFRAME_TO_OANDA[tf];
    const url = new URL(`${baseUrl}/accounts/${account}/instruments/XAU_USD/candles`);
    url.searchParams.set("granularity", gran);
    url.searchParams.set("count", String(Math.min(TIMEFRAME_COUNTS[tf], OANDA_GRANULARITIES[gran].count)));
    url.searchParams.set("price", "MBA");
    const payload = await fetchOandaJson(url, token);
    return [tf, normalizeOandaCandles(payload)] as const;
  });

  const [quotePayload, ...candleEntries] = await Promise.all([
    fetchOandaJson(priceUrl, token),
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
  return fetchFromOanda(timeframes);
}
