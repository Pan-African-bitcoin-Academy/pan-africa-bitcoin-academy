import type { PricePoint } from './dca-calculations';

const SATS_PER_BTC = 100_000_000;
const BLOCKS_PER_HALVING = 210_000;

export function getBitcoinSupplyAtHeight(blockHeight: number) {
  if (!Number.isSafeInteger(blockHeight) || blockHeight < 0) {
    throw new Error('Bitcoin block height must be a non-negative integer.');
  }

  let remainingBlocks = blockHeight + 1;
  let subsidySats = 50 * SATS_PER_BTC;
  let issuedSats = 0;
  while (remainingBlocks > 0 && subsidySats > 0) {
    const blocksInEra = Math.min(remainingBlocks, BLOCKS_PER_HALVING);
    issuedSats += blocksInEra * subsidySats;
    remainingBlocks -= blocksInEra;
    subsidySats = Math.floor(subsidySats / 2);
  }

  let currentSubsidySats = 50 * SATS_PER_BTC;
  for (let halving = 0; halving < Math.floor(blockHeight / BLOCKS_PER_HALVING); halving += 1) {
    currentSubsidySats = Math.floor(currentSubsidySats / 2);
  }

  return {
    issuedBtc: issuedSats / SATS_PER_BTC,
    currentSubsidyBtc: currentSubsidySats / SATS_PER_BTC,
  };
}

function priceAtOrBefore(prices: PricePoint[], timestamp: number): PricePoint | null {
  for (let index = prices.length - 1; index >= 0; index -= 1) {
    if (prices[index].timestamp <= timestamp) return prices[index];
  }
  return null;
}

function changeSince(
  prices: PricePoint[],
  currentPrice: number,
  timestamp: number,
): number | null {
  const startingPoint = priceAtOrBefore(prices, timestamp);
  if (!startingPoint || startingPoint.price <= 0 || currentPrice <= 0) return null;
  if (timestamp - startingPoint.timestamp > 3 * 24 * 60 * 60 * 1000) return null;
  return ((currentPrice / startingPoint.price) - 1) * 100;
}

export function calculateMarketPerformance(
  pricePoints: readonly PricePoint[],
  currentPrice: number | null,
  now: number,
) {
  const prices = [...pricePoints]
    .filter((point) => Number.isFinite(point.timestamp) && Number.isFinite(point.price) && point.price > 0)
    .sort((a, b) => a.timestamp - b.timestamp);
  const usableCurrentPrice = currentPrice != null && Number.isFinite(currentPrice) && currentPrice > 0
    ? currentPrice
    : prices[prices.length - 1]?.price ?? null;

  const priceChange = (days: number) => usableCurrentPrice == null
    ? null
    : changeSince(prices, usableCurrentPrice, now - days * 24 * 60 * 60 * 1000);
  const yearStart = new Date(now);
  yearStart.setUTCHours(0, 0, 0, 0);
  yearStart.setUTCMonth(0, 1);

  const annualizedReturns: number[] = [];
  const oneYearAgo = now - 365 * 24 * 60 * 60 * 1000;
  for (let index = 1; index < prices.length; index += 1) {
    const previous = prices[index - 1];
    const current = prices[index];
    const gap = current.timestamp - previous.timestamp;
    if (
      current.timestamp >= oneYearAgo &&
      gap > 0 &&
      gap <= 3 * 24 * 60 * 60 * 1000
    ) {
      annualizedReturns.push(Math.log(current.price / previous.price));
    }
  }

  let annualizedVolatility: number | null = null;
  if (annualizedReturns.length > 1) {
    const mean = annualizedReturns.reduce((sum, value) => sum + value, 0) / annualizedReturns.length;
    const variance = annualizedReturns.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
      (annualizedReturns.length - 1);
    annualizedVolatility = Math.sqrt(variance * 365) * 100;
  }

  return {
    change7d: priceChange(7),
    change30d: priceChange(30),
    change90d: priceChange(90),
    changeYtd: usableCurrentPrice == null
      ? null
      : changeSince(prices, usableCurrentPrice, yearStart.getTime()),
    change1y: priceChange(365),
    change4y: priceChange(1461),
    allTimeHigh: prices.reduce<PricePoint | null>(
      (highest, point) => !highest || point.price > highest.price ? point : highest,
      null,
    ),
    allTimeLow: prices.reduce<PricePoint | null>(
      (lowest, point) => !lowest || point.price < lowest.price ? point : lowest,
      null,
    ),
    distanceFromHigh: usableCurrentPrice == null
      ? null
      : (() => {
        const highest = prices.reduce((value, point) => Math.max(value, point.price), 0);
        return highest > 0 ? ((usableCurrentPrice / highest) - 1) * 100 : null;
      })(),
    annualizedVolatility,
  };
}
