import { NextResponse } from 'next/server';
import { getBitcoinSupplyAtHeight } from '@/app/dca/market-insights';

const BLOCKCHAIN_API = 'https://api.blockchain.info';
const MEMPOOL_API = 'https://mempool.space/api';
const MAX_SUPPLY_BTC = 20_999_999.9769;

interface ChartPoint {
  timestamp: number;
  value: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function nonNegativeNumber(value: unknown): number | null {
  const number = finiteNumber(value);
  return number != null && number >= 0 ? number : null;
}

async function fetchOptionalJson(
  url: string,
  label: string,
  revalidateSeconds = 300,
): Promise<unknown | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      next: { revalidate: revalidateSeconds },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`${label} provider returned ${response.status}.`);
      return null;
    }
    return await response.json();
  } catch (error) {
    console.error(`${label} provider could not be reached:`, error);
    return null;
  }
}

async function fetchOptionalText(url: string, label: string): Promise<number | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'text/plain' },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`${label} provider returned ${response.status}.`);
      return null;
    }
    const value = Number((await response.text()).trim());
    if (!Number.isSafeInteger(value) || value < 0) {
      console.error(`${label} provider returned an invalid value.`);
      return null;
    }
    return value;
  } catch (error) {
    console.error(`${label} provider could not be reached:`, error);
    return null;
  }
}

function chartPoints(value: unknown): ChartPoint[] {
  const record = asRecord(value);
  if (!record || !Array.isArray(record.values)) return [];
  return record.values
    .map((value): ChartPoint | null => {
      const point = asRecord(value);
      const timestampSeconds = finiteNumber(point?.x);
      const number = finiteNumber(point?.y);
      const timestamp = timestampSeconds == null ? NaN : timestampSeconds * 1000;
      return number == null || number < 0 || !Number.isSafeInteger(timestamp)
        ? null
        : { timestamp, value: number };
    })
    .filter((point): point is ChartPoint => point !== null)
    .sort((left, right) => left.timestamp - right.timestamp);
}

function averageBlockIntervalMinutes(value: unknown): number | null {
  if (!Array.isArray(value)) return null;
  const timestamps = value
    .map((item) => finiteNumber(asRecord(item)?.timestamp))
    .filter((timestamp): timestamp is number =>
      timestamp != null && Number.isSafeInteger(timestamp) && timestamp >= 0,
    )
    .sort((left, right) => left - right);
  const intervals = timestamps.slice(1)
    .map((timestamp, index) => timestamp - timestamps[index])
    .filter((seconds) => seconds > 0);
  return intervals.length
    ? intervals.reduce((total, seconds) => total + seconds, 0) / intervals.length / 60
    : null;
}

export async function GET() {
  const [
    blockHeight,
    transactionsValue,
    activeAddressesValue,
    transactionFeesValue,
    difficultyChartValue,
    recommendedFeesValue,
    mempoolValue,
    blocksValue,
  ] = await Promise.all([
    fetchOptionalText(`${BLOCKCHAIN_API}/q/getblockcount?cors=true`, 'Bitcoin block-height'),
    fetchOptionalJson(`${BLOCKCHAIN_API}/charts/n-transactions?timespan=30days&format=json&cors=true`, 'Daily transaction count'),
    fetchOptionalJson(`${BLOCKCHAIN_API}/charts/n-unique-addresses?timespan=30days&format=json&cors=true`, 'Active-address count'),
    fetchOptionalJson(`${BLOCKCHAIN_API}/charts/transaction-fees?timespan=30days&format=json`, 'Daily transaction fees'),
    fetchOptionalJson(`${BLOCKCHAIN_API}/charts/difficulty?timespan=30days&format=json&cors=true`, 'Historical mining difficulty'),
    fetchOptionalJson(`${MEMPOOL_API}/v1/fees/recommended`, 'Recommended Bitcoin transaction fees', 60),
    fetchOptionalJson(`${MEMPOOL_API}/mempool`, 'Bitcoin mempool'),
    fetchOptionalJson(`${MEMPOOL_API}/blocks`, 'Recent Bitcoin blocks'),
  ]);

  const mempool = asRecord(mempoolValue);
  const recommendedFees = asRecord(recommendedFeesValue);
  const feeEstimates = {
    nextBlockSatVb: nonNegativeNumber(recommendedFees?.fastestFee),
    threeBlocksSatVb: nonNegativeNumber(recommendedFees?.halfHourFee),
    sixBlocksSatVb: nonNegativeNumber(recommendedFees?.hourFee),
  };
  const hasFeeEstimates = Object.values(feeEstimates).some((value) => value != null && value >= 0);
  const latestBlock = Array.isArray(blocksValue) ? asRecord(blocksValue[0]) : null;
  const supply = blockHeight == null ? null : getBitcoinSupplyAtHeight(blockHeight);
  const issuedBtc = supply?.issuedBtc ?? null;
  const remainingBtc = issuedBtc == null ? null : Math.max(0, MAX_SUPPLY_BTC - issuedBtc);

  return NextResponse.json(
    {
      network: {
        blockHeight,
        averageBlockTimeMinutes: averageBlockIntervalMinutes(blocksValue),
        difficultyHistory: chartPoints(difficultyChartValue),
      },
      mining: {
        transactionFeesHistory: chartPoints(transactionFeesValue),
        latestBlockSizeBytes: finiteNumber(latestBlock?.size),
        latestBlockWeight: finiteNumber(latestBlock?.weight),
        latestBlockTransactionCount: finiteNumber(latestBlock?.tx_count),
      },
      supply: {
        issuedBtc,
        remainingBtc,
      },
      onChain: {
        transactionsHistory: chartPoints(transactionsValue),
        activeAddressesHistory: chartPoints(activeAddressesValue),
      },
      mempool: {
        transactionCount: finiteNumber(mempool?.count),
        virtualSizeBytes: finiteNumber(mempool?.vsize),
        feeEstimates: {
          ...feeEstimates,
          updatedAt: hasFeeEstimates ? new Date().toISOString() : null,
        },
      },
    },
    { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } },
  );
}
