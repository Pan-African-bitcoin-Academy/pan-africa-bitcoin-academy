import { NextResponse } from 'next/server';

const HISTORY_START = Date.UTC(2020, 0, 1) / 1000;
const BLOCKCHAIN_API = 'https://api.blockchain.info/charts/market-price';
const YAHOO_API = 'https://query1.finance.yahoo.com/v8/finance/chart/BTC-USD';

interface HistoricalPricePoint {
  x: number;
  y: number;
}

function isHistoricalPricePoint(value: unknown): value is HistoricalPricePoint {
  if (!value || typeof value !== 'object') return false;
  const point = value as Record<string, unknown>;
  return (
    typeof point.x === 'number' &&
    Number.isFinite(point.x) &&
    typeof point.y === 'number' &&
    Number.isFinite(point.y) &&
    point.y > 0
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object');
}

function toHistoryResponse(
  values: Array<{ timestamp: number; price: number }>,
  source: string,
) {
  const prices = values
    .filter(({ timestamp }) => Number.isFinite(timestamp))
    .sort((a, b) => a.timestamp - b.timestamp);

  return NextResponse.json(
    {
      prices,
      availableFrom: new Date(prices[0].timestamp).toISOString().slice(0, 10),
      source,
    },
    { headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=21600' } },
  );
}

async function getYahooFallback(includeAllHistory: boolean) {
  const start = includeAllHistory ? 0 : HISTORY_START;
  const end = Math.floor(Date.now() / 1000);
  const response = await fetch(
    `${YAHOO_API}?period1=${start}&period2=${end}&interval=1d&events=history`,
    {
      next: { revalidate: 3600 },
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
      signal: AbortSignal.timeout(20_000),
    },
  );

  if (!response.ok) {
    console.error(`Yahoo Finance historical-price fallback returned ${response.status}.`);
    return null;
  }

  const history: unknown = await response.json();
  const chart = isRecord(history) && isRecord(history.chart) ? history.chart : null;
  const results = chart && Array.isArray(chart.result) ? chart.result : [];
  const result = results[0];
  const indicators = isRecord(result) && isRecord(result.indicators) ? result.indicators : null;
  const quotes = indicators && Array.isArray(indicators.quote) ? indicators.quote : [];
  const quote = quotes[0];
  const timestamps = isRecord(result) && Array.isArray(result.timestamp) ? result.timestamp : [];
  const closes = isRecord(quote) && Array.isArray(quote.close) ? quote.close : [];
  const prices = timestamps.flatMap((timestamp, index) => {
    const close = closes[index];
    if (
      typeof timestamp !== 'number' ||
      !Number.isFinite(timestamp) ||
      typeof close !== 'number' ||
      !Number.isFinite(close) ||
      close <= 0 ||
      (!includeAllHistory && timestamp < HISTORY_START)
    ) {
      return [];
    }

    return [{ timestamp: timestamp * 1000, price: close }];
  });

  if (!prices.length) {
    console.error('Yahoo Finance returned no usable historical Bitcoin price observations.');
    return null;
  }

  return toHistoryResponse(prices, 'Yahoo Finance BTC-USD (fallback)');
}

export async function GET(request: Request) {
  const includeAllHistory = new URL(request.url).searchParams.get('all') === '1';

  try {
    try {
      const response = await fetch(
        `${BLOCKCHAIN_API}?timespan=all&format=json&cors=true&sampled=${includeAllHistory ? 'false' : 'true'}`,
        {
          next: { revalidate: 3600 },
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(20_000),
        },
      );

      if (response.ok) {
        const history: unknown = await response.json();
        const values = history && typeof history === 'object' && 'values' in history
          ? history.values
          : null;
        const prices = Array.isArray(values)
          ? values
              .filter(isHistoricalPricePoint)
              .filter((point) => includeAllHistory || point.x >= HISTORY_START)
              .map(({ x, y }) => ({ timestamp: x * 1000, price: y }))
          : [];

        if (prices.length) return toHistoryResponse(prices, 'Blockchain.com');
        console.error('Blockchain.com returned no usable historical Bitcoin price observations.');
      } else {
        console.error(`Blockchain.com historical-price request returned ${response.status}.`);
      }
    } catch (error) {
      console.error('Blockchain.com historical-price request failed:', error);
    }

    const fallback = await getYahooFallback(includeAllHistory);
    if (fallback) return fallback;

    return NextResponse.json(
      { error: 'Historical Bitcoin prices are temporarily unavailable from Blockchain.com and Yahoo Finance. Please try again later.' },
      { status: 502 },
    );
  } catch (error) {
    console.error('Yahoo Finance historical-price fallback failed:', error);
    return NextResponse.json(
      { error: 'Unable to load historical Bitcoin prices. Please try again later.' },
      { status: 502 },
    );
  }
}
