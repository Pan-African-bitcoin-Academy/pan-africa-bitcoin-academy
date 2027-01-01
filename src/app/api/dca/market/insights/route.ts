import { NextResponse } from 'next/server';
import { getBitcoinSupplyAtHeight } from '@/app/dca/market-insights';

const BLOCKCHAIN_API = 'https://api.blockchain.info';
const MEMPOOL_API = 'https://mempool.space/api';
const MAX_SUPPLY_BTC = 20_999_999.9769;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

async function fetchOptionalJson(url: string, label: string): Promise<unknown | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 300 },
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

function latestChartValue(value: unknown): number | null {
  const record = asRecord(value);
  if (!record || !Array.isArray(record.values)) return null;
  for (let index = record.values.length - 1; index >= 0; index -= 1) {
    const point = asRecord(record.values[index]);
    const number = finiteNumber(point?.y);
    if (number != null && number >= 0) return number;
  }
  return null;
}

export async function GET() {
  const [
    blockchainStatsValue,
    blockHeight,
    transactionsValue,
    activeAddressesValue,
    transactionFeesValue,
    difficultyChartValue,
    blockTimeChartValue,
    mempoolValue,
    blocksValue,
  ] = await Promise.all([
    fetchOptionalJson(`${BLOCKCHAIN_API}/stats?format=json&cors=true`, 'Bitcoin network statistics'),
    fetchOptionalText(`${BLOCKCHAIN_API}/q/getblockcount?cors=true`, 'Bitcoin block-height'),
    fetchOptionalJson(`${BLOCKCHAIN_API}/charts/n-transactions?timespan=30days&format=json&cors=true`, 'Daily transaction count'),
    fetchOptionalJson(`${BLOCKCHAIN_API}/charts/n-unique-addresses?timespan=30days&format=json&cors=true`, 'Active-address count'),
    fetchOptionalJson(`${BLOCKCHAIN_API}/charts/transaction-fees?timespan=30days&format=json&cors=true`, 'Daily transaction fees'),
    fetchOptionalJson(`${BLOCKCHAIN_API}/charts/difficulty?timespan=30days&format=json&cors=true`, 'Historical mining difficulty'),
    fetchOptionalJson(`${BLOCKCHAIN_API}/charts/avg-block-time?timespan=30days&format=json&cors=true`, 'Average block time'),
    fetchOptionalJson(`${MEMPOOL_API}/mempool`, 'Bitcoin mempool'),
    fetchOptionalJson(`${MEMPOOL_API}/blocks`, 'Recent Bitcoin blocks'),
  ]);

  const blockchainStats = asRecord(blockchainStatsValue);
  const mempool = asRecord(mempoolValue);
  const latestBlock = Array.isArray(blocksValue) ? asRecord(blocksValue[0]) : null;
  const txPerDay = latestChartValue(transactionsValue);
  const activeAddresses = latestChartValue(activeAddressesValue);
  const latestDailyFeesBtc = latestChartValue(transactionFeesValue);
  const supply = blockHeight == null ? null : getBitcoinSupplyAtHeight(blockHeight);
  const issuedBtc = supply?.issuedBtc ?? null;
  const remainingBtc = issuedBtc == null ? null : Math.max(0, MAX_SUPPLY_BTC - issuedBtc);
  const blockSubsidy = supply?.currentSubsidyBtc ?? null;

  return NextResponse.json(
    {
      network: {
        blockHeight,
        difficulty: finiteNumber(blockchainStats?.difficulty) ??
          latestChartValue(difficultyChartValue),
        averageBlockTimeMinutes: latestChartValue(blockTimeChartValue) ??
          finiteNumber(blockchainStats?.minutes_between_blocks),
      },
      mining: {
        blockSubsidy,
        transactionFeesLatestDayBtc: latestDailyFeesBtc,
        latestBlockSizeBytes: finiteNumber(latestBlock?.size),
        latestBlockWeight: finiteNumber(latestBlock?.weight),
        latestBlockTransactionCount: finiteNumber(latestBlock?.tx_count),
      },
      supply: {
        issuedBtc,
        remainingBtc,
      },
      onChain: {
        transactionsPerDay: txPerDay,
        activeAddresses: activeAddresses == null ? null : Math.round(activeAddresses),
      },
      mempool: {
        transactionCount: finiteNumber(mempool?.count),
        virtualSizeBytes: finiteNumber(mempool?.vsize),
      },
    },
    { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } },
  );
}
