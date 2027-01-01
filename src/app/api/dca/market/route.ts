import { NextRequest, NextResponse } from 'next/server';
import { getBitcoinSupplyAtHeight } from '@/app/dca/market-insights';

const ALLOWED_RANGES = new Set(['1', '7', '30', '90', '180', '365', 'max']);
const ALLOWED_CURRENCIES = new Set(['usd', 'eur', 'gbp']);
const COINGECKO_API = 'https://api.coingecko.com/api/v3';
const BLOCKCHAIN_API = 'https://blockchain.info';
const HALVING_INTERVAL = 210_000;
// Bitcoin's subsidy is rounded down to whole satoshis at each halving.
const BITCOIN_MAX_SUPPLY = 20_999_999.9769;
const HISTORICAL_HALVING_DATES: Record<number, string> = {
  1: '2012-11-28',
  2: '2016-07-09',
  3: '2020-05-11',
  4: '2024-04-20',
};

interface BitcoinNetworkStats {
  blockHeight: number;
  blockSubsidy: number;
  nextHalvingHeight: number;
  blocksUntilHalving: number;
  previousHalvingDate: string | null;
}

async function getBitcoinNetworkStats(): Promise<BitcoinNetworkStats | null> {
  try {
    const heightResponse = await fetch(`${BLOCKCHAIN_API}/q/getblockcount?cors=true`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!heightResponse.ok) {
      console.error(`Bitcoin block-height provider returned ${heightResponse.status}.`);
      return null;
    }

    const blockHeight = Number((await heightResponse.text()).trim());
    if (!Number.isSafeInteger(blockHeight) || blockHeight < 0) {
      console.error('Bitcoin block-height provider returned an invalid value.');
      return null;
    }

    const halvingNumber = Math.floor(blockHeight / HALVING_INTERVAL);
    const nextHalvingHeight = (halvingNumber + 1) * HALVING_INTERVAL;
    const { currentSubsidyBtc } = getBitcoinSupplyAtHeight(blockHeight);

    return {
      blockHeight,
      blockSubsidy: currentSubsidyBtc,
      nextHalvingHeight,
      blocksUntilHalving: nextHalvingHeight - blockHeight,
      previousHalvingDate: HISTORICAL_HALVING_DATES[halvingNumber] ?? null,
    };
  } catch (error) {
    console.error('Unable to load Bitcoin network stats:', error);
    return null;
  }
}

type PriceTuple = [number, number];
type OhlcTuple = [number, number, number, number, number];

function isPriceTuple(value: unknown): value is PriceTuple {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}

function isOhlcTuple(value: unknown): value is OhlcTuple {
  if (
    !Array.isArray(value) ||
    value.length !== 5 ||
    !value.every((item) => typeof item === 'number' && Number.isFinite(item))
  ) {
    return false;
  }

  const [, open, high, low, close] = value;
  return low <= Math.min(open, close) && high >= Math.max(open, close);
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const requestedRange = searchParams.get('days') ?? '365';
  const currency = (searchParams.get('currency') ?? 'usd').toLowerCase();

  if (!ALLOWED_CURRENCIES.has(currency)) {
    return NextResponse.json({ error: 'Unsupported market currency.' }, { status: 400 });
  }
  if (!ALLOWED_RANGES.has(requestedRange)) {
    return NextResponse.json({ error: 'Unsupported historical range.' }, { status: 400 });
  }
  const candleDays = requestedRange === 'max' ? '365' : requestedRange;
  const historyDays = requestedRange === 'max'
    ? 'max'
    : Number(requestedRange) < 365
      ? '365'
      : requestedRange;

  try {
    const [marketResponse, historyResponse, ohlcResponse, globalResponse, networkStats] = await Promise.all([
      fetch(`${COINGECKO_API}/coins/markets?vs_currency=${currency}&ids=bitcoin&price_change_percentage=24h`, {
        next: { revalidate: 30 },
        signal: AbortSignal.timeout(15_000),
      }),
      fetch(`${COINGECKO_API}/coins/bitcoin/market_chart?vs_currency=${currency}&days=${historyDays}`, {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(15_000),
      }),
      fetch(`${COINGECKO_API}/coins/bitcoin/ohlc?vs_currency=${currency}&days=${candleDays}`, {
        next: { revalidate: 30 },
        signal: AbortSignal.timeout(15_000),
      })
        .catch((error: unknown) => {
          console.error('CoinGecko OHLC request failed:', error);
          return null;
        }),
      fetch(`${COINGECKO_API}/global`, {
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(15_000),
      }).catch((error: unknown) => {
        console.error('CoinGecko global market request failed:', error);
        return null;
      }),
      getBitcoinNetworkStats(),
    ]);

    if (!marketResponse.ok || !historyResponse.ok) {
      return NextResponse.json(
        { error: 'Bitcoin market data is temporarily unavailable. Please try again later.' },
        { status: 502 },
      );
    }

    const market = (await marketResponse.json()) as Array<{
      current_price: number;
      price_change_percentage_24h: number | null;
      high_24h: number | null;
      low_24h: number | null;
      market_cap: number | null;
      total_volume: number | null;
      circulating_supply: number | null;
      ath: number | null;
      ath_date: string | null;
      atl: number | null;
      atl_date: string | null;
      last_updated: string;
    }>;
    const history = (await historyResponse.json()) as {
      prices?: unknown;
      market_caps?: unknown;
      total_volumes?: unknown;
    };
    const ohlc = ohlcResponse?.ok ? ((await ohlcResponse.json()) as unknown) : [];
    if (!ohlcResponse?.ok) {
      console.error(`CoinGecko OHLC request returned ${ohlcResponse?.status ?? 'a network error'}.`);
    }
    if (globalResponse && !globalResponse.ok) {
      console.error(`CoinGecko global market request returned ${globalResponse.status}.`);
    }
    let global: { data?: { market_cap_percentage?: { btc?: unknown } } } | null = null;
    try {
      if (globalResponse?.ok) {
        global = (await globalResponse.json()) as {
          data?: { market_cap_percentage?: { btc?: unknown } };
        };
      }
    } catch (error) {
      console.error('CoinGecko global market response was invalid:', error);
    }
    const bitcoin = market[0];
    const prices = Array.isArray(history.prices) ? history.prices.filter(isPriceTuple) : [];
    const marketCaps = Array.isArray(history.market_caps) ? history.market_caps.filter(isPriceTuple) : [];
    const tradingVolumes = Array.isArray(history.total_volumes)
      ? history.total_volumes.filter(isPriceTuple)
      : [];
    const candles = Array.isArray(ohlc) ? ohlc.filter(isOhlcTuple) : [];
    const candleError = candles.length
      ? null
      : 'Historical candlestick data is temporarily unavailable.';

    if (
      !bitcoin ||
      !Number.isFinite(bitcoin.current_price) ||
      !prices.length
    ) {
      return NextResponse.json(
        { error: 'The market data provider returned incomplete Bitcoin data.' },
        { status: 502 },
      );
    }

    const marketCapDominance = global?.data?.market_cap_percentage?.btc;
    const absoluteChange24h =
      bitcoin.price_change_percentage_24h == null ||
      bitcoin.price_change_percentage_24h <= -100
        ? null
        : bitcoin.current_price -
          bitcoin.current_price / (1 + bitcoin.price_change_percentage_24h / 100);

    return NextResponse.json(
      {
        currentPrice: bitcoin.current_price,
        change24h: bitcoin.price_change_percentage_24h,
        absoluteChange24h,
        high24h: bitcoin.high_24h,
        low24h: bitcoin.low_24h,
        marketCap: bitcoin.market_cap,
        tradingVolume24h: bitcoin.total_volume,
        circulatingSupply: bitcoin.circulating_supply,
        maxSupply: BITCOIN_MAX_SUPPLY,
        marketCapDominance:
          typeof marketCapDominance === 'number' && Number.isFinite(marketCapDominance)
            ? marketCapDominance
            : null,
        allTimeHigh: bitcoin.ath,
        allTimeHighDate: bitcoin.ath_date,
        allTimeLow: bitcoin.atl,
        allTimeLowDate: bitcoin.atl_date,
        networkStats,
        lastUpdated: bitcoin.last_updated,
        currency,
        prices: prices.map(([timestamp, price]) => ({ timestamp, price })),
        marketCapHistory: marketCaps.map(([timestamp, value]) => ({ timestamp, value })),
        tradingVolumeHistory: tradingVolumes.map(([timestamp, value]) => ({ timestamp, value })),
        candles: candles.map(([timestamp, open, high, low, close]) => ({
          timestamp,
          open,
          high,
          low,
          close,
        })),
        candleError,
        source: 'CoinGecko',
      },
      { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' } },
    );
  } catch (error) {
    console.error('DCA market data request failed:', error);
    return NextResponse.json(
      { error: 'Unable to load Bitcoin market data. Please try again later.' },
      { status: 502 },
    );
  }
}
