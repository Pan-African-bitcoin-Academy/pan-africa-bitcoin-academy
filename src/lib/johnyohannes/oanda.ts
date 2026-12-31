export const OANDA_GRANULARITIES = {
  M1: { label: "1M", count: 4320, intervalMs: 60_000 },
  M5: { label: "5M", count: 2016, intervalMs: 300_000 },
  M15: { label: "15M", count: 2880, intervalMs: 900_000 },
  M30: { label: "30M", count: 1440, intervalMs: 1_800_000 },
  H1: { label: "1H", count: 2160, intervalMs: 3_600_000 },
  H4: { label: "4H", count: 1080, intervalMs: 14_400_000 },
  D: { label: "1D", count: 750, intervalMs: 86_400_000 },
  W: { label: "1W", count: 260, intervalMs: 604_800_000 },
  M: { label: "1MO", count: 120, intervalMs: 2_592_000_000 },
} as const;

export type OandaGranularity = keyof typeof OANDA_GRANULARITIES;

export interface OandaCandle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  complete: boolean;
}

export interface OandaQuote {
  bid: number;
  ask: number;
  mid: number;
  spread: number;
  time: string;
  status: string;
}

export class OandaProviderError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "OandaProviderError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePrice(value: unknown, name: string): number {
  const parsed = typeof value === "string" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isFinite(parsed) || parsed <= 0) {
    throw new OandaProviderError(`OANDA returned an invalid ${name}.`, 502);
  }
  return parsed;
}

function parseCandle(value: unknown): OandaCandle {
  if (!isRecord(value) || !isRecord(value.mid)) {
    throw new OandaProviderError("OANDA returned a malformed candle.", 502);
  }

  const { time, volume, complete } = value;
  if (
    typeof time !== "string" ||
    !Number.isFinite(Date.parse(time)) ||
    typeof volume !== "number" ||
    !Number.isSafeInteger(volume) ||
    volume < 0 ||
    typeof complete !== "boolean"
  ) {
    throw new OandaProviderError("OANDA returned invalid candle metadata.", 502);
  }

  const candle = {
    time,
    open: parsePrice(value.mid.o, "candle open"),
    high: parsePrice(value.mid.h, "candle high"),
    low: parsePrice(value.mid.l, "candle low"),
    close: parsePrice(value.mid.c, "candle close"),
    volume,
    complete,
  };

  if (
    candle.low > Math.min(candle.open, candle.close) ||
    candle.high < Math.max(candle.open, candle.close) ||
    candle.low > candle.high
  ) {
    throw new OandaProviderError("OANDA returned inconsistent candle prices.", 502);
  }

  return candle;
}

export function normalizeOandaCandles(payload: unknown): OandaCandle[] {
  if (!isRecord(payload) || !Array.isArray(payload.candles) || payload.candles.length === 0) {
    throw new OandaProviderError("OANDA returned no candlestick data.", 502);
  }

  const candles = payload.candles.map(parseCandle);
  for (let index = 1; index < candles.length; index += 1) {
    if (Date.parse(candles[index].time) <= Date.parse(candles[index - 1].time)) {
      throw new OandaProviderError("OANDA candles are not in chronological order.", 502);
    }
  }
  return candles;
}

export function normalizeOandaQuote(payload: unknown): OandaQuote {
  if (!isRecord(payload) || !Array.isArray(payload.prices) || !isRecord(payload.prices[0])) {
    throw new OandaProviderError("OANDA returned no XAUUSD quote.", 502);
  }

  const price = payload.prices[0];
  if (price.instrument !== "XAU_USD" || !Array.isArray(price.bids) || !Array.isArray(price.asks)) {
    throw new OandaProviderError("OANDA returned an unexpected instrument quote.", 502);
  }
  if (typeof price.time !== "string" || !Number.isFinite(Date.parse(price.time))) {
    throw new OandaProviderError("OANDA returned an invalid quote timestamp.", 502);
  }

  const bids = price.bids.map((entry) => {
    if (!isRecord(entry)) throw new OandaProviderError("OANDA returned an invalid bid.", 502);
    return parsePrice(entry.price, "bid");
  });
  const asks = price.asks.map((entry) => {
    if (!isRecord(entry)) throw new OandaProviderError("OANDA returned an invalid ask.", 502);
    return parsePrice(entry.price, "ask");
  });
  if (!bids.length || !asks.length) {
    throw new OandaProviderError("OANDA returned an incomplete bid/ask quote.", 502);
  }

  const bid = Math.max(...bids);
  const ask = Math.min(...asks);
  if (ask < bid) {
    throw new OandaProviderError("OANDA returned a crossed XAUUSD quote.", 502);
  }

  return {
    bid,
    ask,
    mid: (bid + ask) / 2,
    spread: ask - bid,
    time: price.time,
    status: typeof price.status === "string" ? price.status : "unknown",
  };
}

export function getOandaConfig() {
  const token = process.env.OANDA_API_TOKEN?.trim();
  const accountId = process.env.OANDA_ACCOUNT_ID?.trim();
  const environment = process.env.OANDA_ENVIRONMENT?.trim().toLowerCase() || "practice";

  if (!token || !accountId) {
    throw new OandaProviderError(
      "Configure OANDA_API_TOKEN and OANDA_ACCOUNT_ID using an OANDA demo account.",
      503,
    );
  }
  if (environment !== "practice" && environment !== "live") {
    throw new OandaProviderError("OANDA_ENVIRONMENT must be practice or live.", 500);
  }

  return {
    token,
    accountId,
    baseUrl:
      environment === "practice"
        ? "https://api-fxpractice.oanda.com/v3"
        : "https://api-fxtrade.oanda.com/v3",
    environment,
  } as const;
}

export async function fetchOandaJson(url: URL): Promise<unknown> {
  const config = getOandaConfig();
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${config.token}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    if (error instanceof OandaProviderError) throw error;
    throw new OandaProviderError("Unable to reach the OANDA data service.", 502);
  }

  if (!response.ok) {
    const statusCode = response.status === 401 || response.status === 403 ? 503 : 502;
    const message =
      response.status === 401 || response.status === 403
        ? "OANDA rejected the configured credentials; verify the account, token, and environment."
        : `OANDA data request failed with HTTP ${response.status}.`;
    throw new OandaProviderError(message, statusCode);
  }

  try {
    return (await response.json()) as unknown;
  } catch {
    throw new OandaProviderError("OANDA returned invalid JSON.", 502);
  }
}

export async function fetchOandaMarket(granularity: OandaGranularity) {
  const config = getOandaConfig();
  const account = encodeURIComponent(config.accountId);
  const baseUrl = config.baseUrl;
  const priceUrl = new URL(`${baseUrl}/accounts/${account}/pricing`);
  priceUrl.searchParams.set("instruments", "XAU_USD");

  const candleUrl = new URL(
    `${baseUrl}/accounts/${account}/instruments/XAU_USD/candles`,
  );
  candleUrl.searchParams.set("granularity", granularity);
  candleUrl.searchParams.set("count", String(OANDA_GRANULARITIES[granularity].count));
  candleUrl.searchParams.set("price", "MBA");

  const [quotePayload, candlesPayload] = await Promise.all([
    fetchOandaJson(priceUrl),
    fetchOandaJson(candleUrl),
  ]);
  const quote = normalizeOandaQuote(quotePayload);
  const candles = normalizeOandaCandles(candlesPayload);
  const latestCompleteCandle = [...candles].reverse().find((candle) => candle.complete) ?? null;
  const developingCandle = [...candles].reverse().find((candle) => !candle.complete) ?? null;
  const now = Date.now();

  return {
    provider: "OANDA",
    environment: config.environment,
    instrument: "XAU_USD",
    granularity,
    quote,
    latestCompleteCandle,
    developingCandle,
    candles: candles.slice(-300),
    lastSuccessfulUpdate: new Date(now).toISOString(),
    quoteAgeMs: Math.max(0, now - Date.parse(quote.time)),
    quoteIsStale: now - Date.parse(quote.time) > 120_000,
    potentialCandleGaps: candles.slice(1).reduce((gaps, candle, index) => {
      const previousTime = Date.parse(candles[index].time);
      const gapMs = Date.parse(candle.time) - previousTime;
      return gapMs > OANDA_GRANULARITIES[granularity].intervalMs * 3 ? gaps + 1 : gaps;
    }, 0),
    tickVolumeNote: "OANDA candle volume is tick volume, not centralized exchange volume.",
  };
}
