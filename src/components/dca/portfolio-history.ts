import type { PricePoint } from '@/app/dca/dca-calculations';

export interface PortfolioHistorySnapshot {
  wallet_id: string;
  balance_sats: number;
  recorded_at: string;
}

export interface PortfolioHistoryManualRecord {
  purchaseDate: string;
  btcReceived: number;
  isInWallet: boolean;
  walletTransferDate: string | null;
}

export interface PortfolioHistoryPoint {
  date: string;
  walletBtc: number | null;
  manualBtc: number;
  combinedBtc: number | null;
  combinedValue: number | null;
}

interface DatedSnapshot extends PortfolioHistorySnapshot {
  date: string;
}

interface DatedManualRecord extends PortfolioHistoryManualRecord {
  purchaseDay: string;
  transferDay: string | null;
}

const SATS_PER_BTC = 100_000_000;
const MAX_PRICE_AGE_MS = 3 * 24 * 60 * 60 * 1000;

function dateKey(value: string): string | null {
  const date = value.slice(0, 10);
  return Number.isFinite(Date.parse(`${date}T00:00:00.000Z`)) ? date : null;
}

export function buildPortfolioHistory({
  snapshots,
  manualRecords,
  priceHistory,
  walletIds,
  asOfDate,
  currentPrice,
}: {
  snapshots: PortfolioHistorySnapshot[];
  manualRecords: PortfolioHistoryManualRecord[];
  priceHistory: PricePoint[];
  walletIds: string[];
  asOfDate: string;
  currentPrice: number | null;
}): PortfolioHistoryPoint[] {
  const endDate = dateKey(asOfDate);
  if (!endDate) return [];

  const orderedSnapshots = [...snapshots]
    .map((snapshot) => ({ ...snapshot, date: dateKey(snapshot.recorded_at) }))
    .filter((snapshot): snapshot is DatedSnapshot =>
      snapshot.date !== null && snapshot.date <= endDate,
    )
    .sort((left, right) => left.recorded_at.localeCompare(right.recorded_at));
  const orderedManualRecords = [...manualRecords]
    .map((record) => ({
      ...record,
      purchaseDay: dateKey(record.purchaseDate),
      transferDay: record.walletTransferDate ? dateKey(record.walletTransferDate) : null,
    }))
    .filter((record): record is DatedManualRecord =>
      record.purchaseDay !== null && record.purchaseDay <= endDate,
    )
    .sort((left, right) => left.purchaseDate.localeCompare(right.purchaseDate));

  const startDates = [
    ...orderedSnapshots.map((snapshot) => snapshot.date),
    ...orderedManualRecords.map((record) => record.purchaseDay),
  ];
  if (startDates.length === 0) return [];
  const startDate = startDates.sort()[0];

  const pricePoints = [...priceHistory]
    .filter((point) => Number.isFinite(point.timestamp) && Number.isFinite(point.price) && point.price > 0)
    .sort((left, right) => left.timestamp - right.timestamp);
  const dates = new Set<string>([endDate]);
  for (const snapshot of orderedSnapshots) dates.add(snapshot.date);
  for (const record of orderedManualRecords) {
    dates.add(record.purchaseDay);
    if (record.transferDay && record.transferDay <= endDate) dates.add(record.transferDay);
  }
  for (const point of pricePoints) {
    const date = new Date(point.timestamp).toISOString().slice(0, 10);
    if (date >= startDate && date <= endDate) dates.add(date);
  }

  const snapshotsByDate = new Map<string, PortfolioHistorySnapshot[]>();
  for (const snapshot of orderedSnapshots) {
    const daySnapshots = snapshotsByDate.get(snapshot.date) ?? [];
    daySnapshots.push(snapshot);
    snapshotsByDate.set(snapshot.date, daySnapshots);
  }

  const balances = new Map<string, number>();
  return [...dates].sort().map((date): PortfolioHistoryPoint => {
    for (const snapshot of snapshotsByDate.get(date) ?? []) {
      balances.set(snapshot.wallet_id, snapshot.balance_sats);
    }

    const walletBtc = walletIds.length === 0
      ? 0
      : walletIds.every((walletId) => balances.has(walletId))
        ? walletIds.reduce((total, walletId) => total + (balances.get(walletId) ?? 0), 0) / SATS_PER_BTC
        : null;
    const manualBtc = orderedManualRecords.reduce((total, record) => {
      const transferred = record.isInWallet &&
        record.transferDay !== null &&
        record.transferDay <= date;
      return record.purchaseDay <= date && !transferred
        ? total + record.btcReceived
        : total;
    }, 0);
    const combinedBtc = walletBtc === null ? null : walletBtc + manualBtc;
    const timestamp = Date.parse(`${date}T23:59:59.999Z`);
    const isCurrentDay = date === endDate;
    const currentPriceAvailable = isCurrentDay && currentPrice != null && currentPrice > 0;
    const historicalPrice = pricePoints.reduce<PricePoint | null>(
      (closest, point) =>
        !closest || Math.abs(point.timestamp - timestamp) < Math.abs(closest.timestamp - timestamp)
          ? point
          : closest,
      null);
    const hasRecentPrice = currentPriceAvailable ||
      (historicalPrice !== null && Math.abs(historicalPrice.timestamp - timestamp) <= MAX_PRICE_AGE_MS);
    const price = currentPriceAvailable ? currentPrice : historicalPrice?.price ?? null;

    return {
      date,
      walletBtc,
      manualBtc,
      combinedBtc,
      combinedValue: combinedBtc !== null && price != null && hasRecentPrice
        ? combinedBtc * price
        : null,
    };
  });
}
