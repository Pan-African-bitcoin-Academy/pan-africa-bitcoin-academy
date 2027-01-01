'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  Activity,
  Archive,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Calculator,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Bell,
  Check,
  CircleAlert,
  Clock3,
  Coins,
  Download,
  Key,
  LogOut,
  Gauge,
  LockKeyhole,
  Maximize2,
  Minimize2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wallet,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CryptoAuthModal } from '@/components/dca/CryptoAuthModal';
import { LinkCryptoKeyModal } from '@/components/dca/LinkCryptoKeyModal';
import ConnectWalletModal from '@/components/dca/ConnectWalletModal';
import { NotificationBell } from '@/components/dca/NotificationBell';
import { SmartAlertsModal } from '@/components/dca/SmartAlertsModal';
import { DcaHealthScoreCard } from '@/components/dca/DcaHealthScoreCard';
import {
  BitcoinHistoryTimeline,
  bitcoinHistoryCategoryStyles,
} from '@/components/dca/BitcoinHistoryTimeline';
import WalletDashboard, {
  type ManualPortfolioRecord,
  type WalletRecord,
  type WalletSnapshotRecord,
  type WalletTxRecord,
} from '@/components/dca/WalletDashboard';
import { ForgotPasswordModal } from '@/components/ForgotPasswordModal';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  ReferenceArea,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/contexts/LanguageContext';
import { getDcaCopy } from '@/lib/translations/dca';
import type { BitcoinHistoryEvent } from '@/lib/bitcoin-history';
import { cn } from '@/lib/styles';
import {
  getNextPurchaseDate,
  getScheduledDates,
  simulateDca,
  simulateLumpSum,
  type DcaFrequency,
  type DcaSimulation,
  type PricePoint,
  type ScheduledPurchase,
} from './dca-calculations';

type Section = 'overview' | 'learn' | 'planner' | 'simulator' | 'dashboard' | 'market';
type PlanStatus = 'active' | 'paused' | 'archived';

export interface DcaPlan {
  id: string;
  name: string;
  contributionAmount: number;
  frequency: DcaFrequency;
  startDate: string;
  endDate: string;
  initialContribution: number;
  feePercent: number;
  targetBtc: number | null;
  targetDate: string | null;
  notes: string;
  status: PlanStatus;
  createdAt: string;
}

export interface DcaPurchase {
  id: string;
  planId: string | null;
  purchaseDate: string;
  amountUsd: number;
  btcPrice: number;
  btcReceived: number;
  feesUsd: number;
  transactionId: string;
  source: 'manual' | 'exchange' | 'withdrawal' | 'csv_import';
  notes: string;
  depositedToWalletId: string | null;
  isInWallet: boolean;
  walletTransferDate: string | null;
}

interface MarketData {
  currentPrice: number;
  change24h: number | null;
  absoluteChange24h: number | null;
  high24h: number | null;
  low24h: number | null;
  marketCap: number | null;
  tradingVolume24h: number | null;
  circulatingSupply: number | null;
  maxSupply: number | null;
  marketCapDominance: number | null;
  allTimeHigh: number | null;
  allTimeHighDate: string | null;
  networkStats: {
    blockHeight: number;
    blockSubsidy: number;
    blocksUntilHalving: number;
    estimatedNextHalving: string;
    previousHalvingDate: string | null;
  } | null;
  lastUpdated: string;
  currency: string;
  prices: PricePoint[];
  candles: MarketCandle[];
  candleError: string | null;
  marketCapHistory: MarketMetricPoint[];
  tradingVolumeHistory: MarketMetricPoint[];
  source: string;
}

interface MarketMetricPoint {
  timestamp: number;
  value: number;
}

function getMarketHistoryAxisTicks(points: MarketMetricPoint[]) {
  if (points.length < 2) return points.map((point) => point.timestamp);

  const first = points[0].timestamp;
  const last = points[points.length - 1].timestamp;
  const span = last - first;
  if (span >= 45 * 24 * 60 * 60 * 1000) {
    const firstDate = new Date(first);
    let month = Date.UTC(firstDate.getUTCFullYear(), firstDate.getUTCMonth() + 1, 1);
    const ticks: number[] = [];
    while (month < last) {
      ticks.push(month);
      const date = new Date(month);
      month = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    }
    return ticks.length ? ticks : [first, last];
  }

  const step = Math.max(1, Math.ceil((points.length - 1) / 5));
  return points
    .filter((_, index) => index === 0 || index === points.length - 1 || index % step === 0)
    .map((point) => point.timestamp);
}

function formatMarketHistoryTick(timestamp: number, span: number) {
  const date = new Date(timestamp);
  const options: Intl.DateTimeFormatOptions = span >= 45 * 24 * 60 * 60 * 1000
    ? { month: 'short', year: '2-digit', timeZone: 'UTC' }
    : span < 2 * 24 * 60 * 60 * 1000
      ? { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }
      : { month: 'short', day: 'numeric', timeZone: 'UTC' };
  return new Intl.DateTimeFormat('en', options).format(date);
}

interface MarketCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

const BITCOIN_SUBSIDY_BY_ERA = [
  { era: '2009', subsidy: 50 },
  { era: '2012', subsidy: 25 },
  { era: '2016', subsidy: 12.5 },
  { era: '2020', subsidy: 6.25 },
  { era: '2024', subsidy: 3.125 },
];

function synchronizeActiveCandle(
  candles: MarketCandle[],
  currentPrice: number,
  quoteTimestamp: number,
) {
  if (candles.length < 2 || !Number.isFinite(currentPrice) || currentPrice <= 0) return candles;

  const latestIndex = candles.length - 1;
  const previous = candles[latestIndex - 1];
  const latest = candles[latestIndex];
  const interval = latest.timestamp - previous.timestamp;
  const isActiveCandle =
    interval > 0 &&
    Number.isFinite(quoteTimestamp) &&
    quoteTimestamp >= latest.timestamp &&
    quoteTimestamp < latest.timestamp + interval;

  if (!isActiveCandle) return candles;

  return [
    ...candles.slice(0, latestIndex),
    {
      ...latest,
      high: Math.max(latest.high, currentPrice),
      low: Math.min(latest.low, currentPrice),
      close: currentPrice,
    },
  ];
}

const STORAGE_KEY = 'pba-dca-v1';
const SIMULATION_START_DATE = '2020-01-01';

const lessons = [
  {
    title: 'What is dollar-cost averaging?',
    body: 'DCA means investing a fixed amount on a regular schedule. It changes timing, not market risk.',
  },
  {
    title: 'How Bitcoin DCA works',
    body: 'Set an amount and schedule. Each payment buys more bitcoin at lower prices and less at higher prices.',
  },
  {
    title: 'Why people use DCA',
    body: 'A schedule reduces timing decisions, but you keep buying during downturns.',
  },
  {
    title: 'DCA versus a lump sum',
    body: 'DCA spreads purchases over time; a lump sum invests at once. Results depend on timing and market conditions.',
  },
  {
    title: 'Understanding Bitcoin volatility',
    body: 'Bitcoin prices can rise or fall sharply, and portfolios can lose substantial value.',
  },
  {
    title: 'Risks and limitations',
    body: 'DCA does not guarantee returns. Fees, taxes, and custody errors affect results; don’t invest essential funds.',
  },
  {
    title: 'Budgeting recurring purchases',
    body: 'Consider essential costs, savings, debts, and local rules before setting a recurring amount.',
  },
  {
    title: 'Bitcoin accumulation and self-custody',
    body: 'Self-custody gives you control of bitcoin and responsibility for key backups.',
  },
  {
    title: 'Transaction fees',
    body: 'Fees reduce the bitcoin received or increase its cost basis. Frequent small purchases can make fixed fees significant.',
  },
  {
    title: 'Reviewing a plan',
    body: 'Review plans against your budget, not recent prices. Historical results don’t predict future performance.',
  },
];

function todayInputValue() {
  return new Date().toISOString().slice(0, 10);
}

function dateOffset(days: number) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function formatHistoryEventDate(event: BitcoinHistoryEvent) {
  if (event.date_precision === 'year') return event.event_date.slice(0, 4);
  const date = new Date(`${event.event_date}T00:00:00.000Z`);
  if (event.date_precision === 'month') {
    return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
  }
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

function getHistoryEventChartRange(event: BitcoinHistoryEvent) {
  const [yearText, monthText] = event.event_date.split('-');
  const year = Number(yearText);
  const start = new Date(`${event.event_date}T00:00:00.000Z`).getTime();
  if (event.date_precision === 'day') return { start, end: start };
  const end = event.date_precision === 'year'
    ? Date.UTC(year + 1, 0, 1) - 1
    : Date.UTC(year, Number(monthText), 0);
  return { start, end };
}

function getTradingViewInterval(range: string) {
  if (range === '1') return { value: '15', label: '15-minute candles' };
  if (range === '7') return { value: '60', label: '1-hour candles' };
  if (range === 'max') return { value: 'W', label: 'Weekly candles' };
  return { value: 'D', label: 'Daily candles' };
}

function getTradingViewChartUrl(
  currency: string,
  range: string,
  customStart: string,
  customEnd: string,
) {
  const interval = getTradingViewInterval(range);
  const parameters = new URLSearchParams({
    frameElementId: 'tradingview_bitcoin_historical',
    symbol: `BITSTAMP:BTC${currency.toUpperCase()}`,
    interval: interval.value,
    hidesidetoolbar: '0',
    symboledit: '1',
    saveimage: '1',
    toolbarbg: 'f1f3f6',
    studies: '[]',
    theme: 'Light',
    style: '1',
    timezone: 'Etc/UTC',
    withdateranges: '1',
    hideideas: '1',
    hidevolume: '0',
    locale: 'en',
  });

  if (range === 'custom') {
    const from = Date.parse(`${customStart}T00:00:00Z`);
    const to = Date.parse(`${customEnd}T23:59:59Z`);
    if (Number.isFinite(from) && Number.isFinite(to) && from < to) {
      parameters.set('from', String(Math.floor(from / 1000)));
      parameters.set('to', String(Math.floor(to / 1000)));
    } else {
      parameters.set('range', '6M');
    }
  } else {
    const widgetRanges: Record<string, string> = {
      '1': '1D',
      '7': '5D',
      '30': '1M',
      '90': '3M',
      '180': '6M',
      '365': '12M',
      max: 'ALL',
    };
    parameters.set('range', widgetRanges[range] ?? '6M');
  }

  return `https://www.tradingview.com/widgetembed/?${parameters.toString()}`;
}

function formatCurrency(value: number, maximumFractionDigits = 2) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits,
  }).format(Number.isFinite(value) ? value : 0);
}

function formatMarketCurrency(
  value: number | null,
  currency: string,
  maximumFractionDigits = 2,
) {
  if (value === null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    maximumFractionDigits,
  }).format(value);
}

function formatMarketCompact(value: number | null, currency: string) {
  if (value === null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(value);
}

function formatBtc(value: number) {
  return `${Number.isFinite(value) ? value.toFixed(8) : '0.00000000'} BTC`;
}

function formatDate(value: string) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
  );
}

function formatMarketTimestamp(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  }).format(date);
}

function isPricePoint(value: unknown): value is PricePoint {
  if (!value || typeof value !== 'object') return false;
  const point = value as Record<string, unknown>;
  return (
    typeof point.timestamp === 'number' &&
    Number.isFinite(point.timestamp) &&
    typeof point.price === 'number' &&
    Number.isFinite(point.price) &&
    point.price > 0
  );
}

function CandleChart({
  data,
  currentPrice,
  currentPriceUpdatedAt,
  currency,
  customRange,
}: {
  data: MarketCandle[];
  currentPrice: number | null;
  currentPriceUpdatedAt: string;
  currency: string;
  customRange: boolean;
}) {
  const width = 1000;
  const height = 340;
  const left = 116;
  const right = 24;
  const top = 16;
  const bottom = 32;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;

  const validCurrentPrice = currentPrice !== null && Number.isFinite(currentPrice) && currentPrice > 0
    ? currentPrice : null;

  const [zoomLevel, setZoomLevel] = useState(1);
  const [panStart, setPanStart] = useState(0);
  const dragOrigin = useRef<{ clientX: number; start: number } | null>(null);
  const viewSize = Math.max(2, Math.ceil(data.length / zoomLevel));
  const maxPanStart = Math.max(0, data.length - viewSize);
  const safePanStart = Math.min(panStart, maxPanStart);
  const viewData = data.slice(safePanStart, safePanStart + viewSize);
  const viewLow = Math.min(...viewData.map((c) => c.low));
  const viewHigh = Math.max(...viewData.map((c) => c.high));
  const viewRange = viewHigh - viewLow || viewHigh * 0.02 || 1;
  const minViewPrice = viewLow - viewRange * 0.06;
  const maxViewPrice = viewHigh + viewRange * 0.06;
  const yForPrice = (price: number) =>
    top + ((maxViewPrice - price) / (maxViewPrice - minViewPrice)) * plotHeight;
  const candleStep  = plotWidth / viewData.length;
  const candleWidth = Math.max(2, Math.min(10, candleStep * 0.64));
  const tickCount   = Math.min(5, viewData.length);

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen]  = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  /* sync state with the browser fullscreen API */
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!isFullscreen) {
      containerRef.current?.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  };

  const resetView = () => {
    setHoveredIndex(null);
    setZoomLevel(1);
    setPanStart(0);
  };

  const zoomBy = (factor: number) => {
    const nextZoom = Math.max(1, Math.min(20, zoomLevel * factor));
    const nextSize = Math.max(2, Math.ceil(data.length / nextZoom));
    const center = safePanStart + viewData.length / 2;
    setZoomLevel(nextZoom);
    setPanStart(Math.max(0, Math.min(data.length - nextSize, Math.round(center - nextSize / 2))));
  };

  const panBy = (fraction: number) => {
    setPanStart(Math.max(0, Math.min(maxPanStart, safePanStart + Math.round(viewSize * fraction))));
    setHoveredIndex(null);
  };

  const activeIndex    = hoveredIndex === null ? null : Math.min(hoveredIndex, viewData.length - 1);
  const selectedCandle = viewData[activeIndex ?? viewData.length - 1];
  const isBullish = selectedCandle.close >= selectedCandle.open;

  const selectedDate = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  }).format(selectedCandle.timestamp);

  const axisCurrency = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: currency.toUpperCase(), notation: 'compact', maximumFractionDigits: 1,
  });

  const firstOpen    = customRange ? data[0]?.close ?? 0 : data[0]?.open ?? 0;
  const lastClose    = data[data.length - 1]?.close ?? 0;
  const periodChange = firstOpen > 0 ? ((lastClose - firstOpen) / firstOpen) * 100 : 0;
  const isPeriodUp   = lastClose >= firstOpen;

  const lastCandle  = viewData[viewData.length - 1];
  const lastCandleX = left + (viewData.length - 0.5) * candleStep;
  const previousCandle = data[data.length - 2];
  const candleInterval = previousCandle && lastCandle
    ? lastCandle.timestamp - previousCandle.timestamp
    : 0;
  const currentQuoteTimestamp = Date.parse(currentPriceUpdatedAt);
  const liveCandleActive = candleInterval > 0 &&
    Number.isFinite(currentQuoteTimestamp) &&
    currentQuoteTimestamp >= (data[data.length - 1]?.timestamp ?? Infinity) &&
    currentQuoteTimestamp < (data[data.length - 1]?.timestamp ?? -Infinity) + candleInterval;
  const latestDataVisible = safePanStart + viewData.length === data.length;
  const spotMarkerX = liveCandleActive ? lastCandleX : width - right - 6;
  const priceY = validCurrentPrice !== null &&
    validCurrentPrice >= minViewPrice &&
    validCurrentPrice <= maxViewPrice
    ? yForPrice(validCurrentPrice)
    : null;

  /* hover crosshair */
  const hoverX      = activeIndex !== null ? left + (activeIndex + 0.5) * candleStep : null;
  const hoverCloseY = activeIndex !== null ? yForPrice(viewData[activeIndex].close) : null;

  /* floating tooltip: flip to left half when cursor is in right half */
  const tooltipW = 148;
  const tooltipH = 90;
  const tooltipOnRight = activeIndex !== null && activeIndex < viewData.length / 2;
  const tooltipX = hoverX !== null
    ? (tooltipOnRight ? hoverX + 14 : hoverX - tooltipW - 14)
    : 0;
  const tooltipY = hoverCloseY !== null
    ? Math.max(top + 2, Math.min(top + plotHeight - tooltipH - 2, hoverCloseY - tooltipH / 2))
    : 0;

  return (
    <div
      ref={containerRef}
      className={cn(
        'transition-all',
        isFullscreen && 'bg-white p-6 overflow-auto flex flex-col gap-4',
      )}
    >
      {/* ── Toolbar ── */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        {/* Period performance badge */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className={cn('font-bold flex items-center gap-1', isPeriodUp ? 'text-emerald-600' : 'text-rose-600')}>
            {isPeriodUp ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
            {isPeriodUp ? '+' : ''}{periodChange.toFixed(2)}% period
          </span>
          <span className="text-zinc-400 hidden sm:inline">|</span>
          <span className="text-zinc-500 hidden sm:inline">
            Start <span className="font-semibold text-zinc-700">{formatMarketCurrency(firstOpen, currency, 0)}</span>
          </span>
          <span className="text-zinc-500 hidden sm:inline">
            High <span className="font-semibold text-emerald-600">{formatMarketCurrency(Math.max(...data.map(c => c.high)), currency, 0)}</span>
          </span>
          <span className="text-zinc-500 hidden sm:inline">
            Low <span className="font-semibold text-rose-600">{formatMarketCurrency(Math.min(...data.map(c => c.low)), currency, 0)}</span>
          </span>
          <span className="text-zinc-500">
            {new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(data[0].timestamp)}
            {' – '}
            {new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(data[data.length - 1].timestamp)}
          </span>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Reset to latest candle */}
          <button
            type="button"
            onClick={resetView}
            disabled={hoveredIndex === null && zoomLevel === 1 && safePanStart === 0}
            title="Reset zoom, pan, and selected candle"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-600 shadow-xs transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset view</span>
          </button>
          <button type="button" onClick={() => panBy(-0.75)} disabled={safePanStart === 0} aria-label="Pan chart to earlier candles" className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600 disabled:opacity-40">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => panBy(0.75)} disabled={safePanStart >= maxPanStart} aria-label="Pan chart to later candles" className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600 disabled:opacity-40">
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => zoomBy(1.5)} disabled={viewSize <= 2} aria-label="Zoom in on chart" className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600 disabled:opacity-40">
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => zoomBy(1 / 1.5)} disabled={zoomLevel <= 1} aria-label="Zoom out on chart" className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600 disabled:opacity-40">
            <ZoomOut className="h-4 w-4" aria-hidden="true" />
          </button>

          {/* Fullscreen toggle */}
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Expand chart to fullscreen'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-600 shadow-xs transition hover:border-orange-300 hover:bg-orange-50 hover:text-[#f97602]"
          >
            {isFullscreen
              ? <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              : <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>

      {/* ── OHLC info bar ── */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-zinc-50 px-3 py-2 text-xs">
        <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            { label: 'Date',  value: selectedDate,                            className: 'text-zinc-800' },
            { label: 'Open',  value: formatMarketCurrency(selectedCandle.open, currency, 0), className: 'text-zinc-800' },
            { label: 'High',  value: formatMarketCurrency(selectedCandle.high, currency, 0), className: 'text-emerald-700' },
            { label: 'Low',   value: formatMarketCurrency(selectedCandle.low, currency, 0), className: 'text-rose-700' },
            { label: 'Close', value: formatMarketCurrency(selectedCandle.close, currency, 0), className: isBullish ? 'text-emerald-700' : 'text-rose-700' },
          ].map((item, idx) => (
            <div
              key={item.label}
              className={`min-w-0 rounded-lg border border-zinc-100 bg-white px-2.5 py-2 ${idx === 0 ? 'col-span-2 sm:col-span-1' : ''}`}
            >
              <span className="block text-[10px] font-medium uppercase tracking-wide text-zinc-400">{item.label}</span>
              <span className={`mt-0.5 block truncate font-mono text-xs font-semibold tabular-nums sm:text-sm ${item.className}`}>{item.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── SVG chart ── */}
      <div className={cn('overflow-x-auto', isFullscreen && 'flex-1')}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className={cn(
            'block h-auto w-full min-w-[720px] touch-pan-y',
            zoomLevel > 1 && 'cursor-grab active:cursor-grabbing',
            isFullscreen && 'max-h-[calc(100vh-220px)]',
          )}
          role="img"
          aria-label={`Bitcoin ${currency.toUpperCase()} candlestick chart. The orange dashed line marks the current BTC price when it is within the visible price scale. Hover or use arrow keys to inspect candles.`}
          tabIndex={0}
          onPointerMove={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            if (!bounds.width) return;
            if (dragOrigin.current) {
              const distance = event.clientX - dragOrigin.current.clientX;
              const shift = Math.round((distance / bounds.width) * viewSize);
              setPanStart(Math.max(0, Math.min(maxPanStart, dragOrigin.current.start - shift)));
              setHoveredIndex(null);
              return;
            }
            const x = ((event.clientX - bounds.left) / bounds.width) * width;
            if (x < left || x >= width - right) { setHoveredIndex(null); return; }
            setHoveredIndex(Math.min(viewData.length - 1, Math.floor((x - left) / candleStep)));
          }}
          onPointerDown={(event) => {
            if (zoomLevel <= 1) return;
            dragOrigin.current = { clientX: event.clientX, start: safePanStart };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={() => { dragOrigin.current = null; }}
          onWheel={(event) => {
            event.preventDefault();
            if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
              const distance = event.deltaX || event.deltaY;
              if (maxPanStart > 0) {
                const candlesToMove = Math.max(1, Math.round(Math.abs(distance) / 80));
                const direction = distance > 0 ? 1 : -1;
                setPanStart(Math.max(0, Math.min(maxPanStart, safePanStart + direction * candlesToMove)));
                setHoveredIndex(null);
              }
              return;
            }
            zoomBy(event.deltaY < 0 ? 1.2 : 1 / 1.2);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const dir = event.key === 'ArrowLeft' ? -1 : 1;
            setHoveredIndex((cur) =>
              Math.max(0, Math.min(viewData.length - 1, (cur ?? viewData.length - 1) + dir)),
            );
          }}
          onPointerLeave={() => {
            dragOrigin.current = null;
            setHoveredIndex(null);
          }}
        >
          <defs>
            <filter id="candle-tooltip-shadow" x="-10%" y="-10%" width="120%" height="120%">
              <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#000" floodOpacity="0.08" />
            </filter>
          </defs>

          {/* Grid lines */}
          {Array.from({ length: 6 }, (_, i) => {
            const price = maxViewPrice - ((maxViewPrice - minViewPrice) * i) / 5;
            const y = top + (plotHeight * i) / 5;
            return (
              <g key={i}>
                <line x1={left} x2={width - right} y1={y} y2={y} stroke="#f0f0f0" strokeWidth="1" />
                <text x={left - 8} y={y + 4} textAnchor="end" fill="#a1a1aa" fontSize="11">
                  {axisCurrency.format(price)}
                </text>
              </g>
            );
          })}

          {/* Hover column highlight */}
          {activeIndex !== null && (
            <rect x={left + activeIndex * candleStep} y={top} width={candleStep} height={plotHeight} fill="#f4f4f5" opacity="0.65" />
          )}

          {/* Candles */}
          {viewData.map((candle, index) => {
            const x = left + (index + 0.5) * candleStep;
            const openY  = yForPrice(candle.open);
            const closeY = yForPrice(candle.close);
            const color  = candle.close >= candle.open ? '#16a34a' : '#e11d48';
            const bodyTop    = Math.min(openY, closeY);
            const bodyHeight = Math.max(2, Math.abs(openY - closeY));
            const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(candle.timestamp);
            return (
              <g key={candle.timestamp}>
                <title>{`${date} · O ${formatMarketCurrency(candle.open, currency)} · H ${formatMarketCurrency(candle.high, currency)} · L ${formatMarketCurrency(candle.low, currency)} · C ${formatMarketCurrency(candle.close, currency)}`}</title>
                <line x1={x} x2={x} y1={yForPrice(candle.high)} y2={yForPrice(candle.low)} stroke={color} strokeWidth="1.5" />
                <rect x={x - candleWidth / 2} y={bodyTop} width={candleWidth} height={bodyHeight} fill={color} rx="1" />
              </g>
            );
          })}

          {/* ── Spot price line; stale OHLC is marked at the chart edge, not on an old candle ── */}
          {validCurrentPrice !== null && priceY !== null && (
            <g>
              {/* Dashed line across the plot, with the current price label on the left axis. */}
              <line x1={left} x2={width - right + 1} y1={priceY} y2={priceY} stroke="#f97602" strokeDasharray="5 3" strokeWidth="1.5" />
              {/* Only place the spot dot on the candle when both share the active interval. */}
              {latestDataVisible && <>
                <circle cx={spotMarkerX} cy={priceY} r="8" fill="#f97602" opacity="0.15" />
                <circle cx={spotMarkerX} cy={priceY} r="4" fill="#f97602" />
              </>}
              <rect x="0" y={priceY - 11} width={left - 4} height="22" rx="5" fill="#f97602" />
              <text x={(left - 4) / 2} y={priceY + 4} textAnchor="middle" fill="white" fontSize="11" fontWeight="700">
                {formatMarketCurrency(validCurrentPrice, currency, 0)}
              </text>
            </g>
          )}

          {/* ── Hover crosshair + floating tooltip ── */}
          {activeIndex !== null && hoverX !== null && hoverCloseY !== null && (
            <g>
              {/* Vertical hair */}
              <line x1={hoverX} x2={hoverX} y1={top} y2={top + plotHeight} stroke="#94a3b8" strokeDasharray="4 3" strokeWidth="1" />
              {/* Horizontal hair */}
              <line x1={left} x2={width - right} y1={hoverCloseY} y2={hoverCloseY} stroke="#94a3b8" strokeDasharray="4 3" strokeWidth="1" />
              {/* Left Y-axis close price label */}
              <rect x={0} y={hoverCloseY - 11} width={left - 4} height="22" rx="4" fill="#3f3f46" />
              <text x={(left - 4) / 2} y={hoverCloseY + 4} textAnchor="middle" fill="white" fontSize="11" fontWeight="600">
                {axisCurrency.format(viewData[activeIndex].close)}
              </text>
              {/* Crosshair dot */}
              <circle cx={hoverX} cy={hoverCloseY} r="3.5" fill="white" stroke="#94a3b8" strokeWidth="1.5" />

              {/* Bottom X-axis date pill */}
              <rect x={hoverX - 30} y={height - bottom + 3} width="60" height="18" rx="4" fill="#3f3f46" />
              <text x={hoverX} y={height - bottom + 15} textAnchor="middle" fill="white" fontSize="10" fontWeight="600">
                {new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(viewData[activeIndex].timestamp)}
              </text>

              {/* Floating OHLC tooltip */}
              {(() => {
                const c   = viewData[activeIndex];
                const chg = c.open > 0 ? ((c.close - c.open) / c.open) * 100 : 0;
                const up  = c.close >= c.open;
                return (
                  <g filter="url(#candle-tooltip-shadow)">
                    <rect x={tooltipX} y={tooltipY} width={tooltipW} height={tooltipH} rx="8" fill="white" stroke="#e4e4e7" strokeWidth="1" />
                    {/* Candle direction badge */}
                    <rect x={tooltipX + 8} y={tooltipY + 8} width={tooltipW - 16} height="18" rx="4" fill={up ? '#f0fdf4' : '#fff1f2'} />
                    <text x={tooltipX + tooltipW / 2} y={tooltipY + 20} textAnchor="middle" fontSize="10" fontWeight="700" fill={up ? '#16a34a' : '#e11d48'}>
                      {up ? '▲' : '▼'} {up ? '+' : ''}{chg.toFixed(2)}%
                    </text>
                    {/* O H L C rows */}
                    {[
                      { label: 'O', val: formatMarketCurrency(c.open, currency, 0), color: '#52525b' },
                      { label: 'H', val: formatMarketCurrency(c.high, currency, 0), color: '#16a34a' },
                      { label: 'L', val: formatMarketCurrency(c.low, currency, 0), color: '#e11d48' },
                      { label: 'C', val: formatMarketCurrency(c.close, currency, 0), color: up ? '#16a34a' : '#e11d48' },
                    ].map((row, ri) => (
                      <g key={row.label}>
                        <text x={tooltipX + 12} y={tooltipY + 44 + ri * 13} fontSize="10" fill="#a1a1aa">{row.label}:</text>
                        <text x={tooltipX + tooltipW - 10} y={tooltipY + 44 + ri * 13} textAnchor="end" fontSize="10" fontWeight="600" fill={row.color}>{row.val}</text>
                      </g>
                    ))}
                  </g>
                );
              })()}
            </g>
          )}

          {/* X-axis date ticks */}
          {Array.from({ length: tickCount }, (_, index) => {
            const dataIndex = tickCount === 1 ? 0 : Math.round((index * (viewData.length - 1)) / (tickCount - 1));
            const candle = viewData[dataIndex];
            const x = left + (dataIndex + 0.5) * candleStep;
            const label = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(candle.timestamp);
            return (
              <text key={candle.timestamp} x={x} y={height - 8} textAnchor="middle" fill="#a1a1aa" fontSize="11">
                {label}
              </text>
            );
          })}

          {/* Last candle orange date tick */}
          {lastCandle && (() => {
            const label = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(lastCandle.timestamp);
            return (
              <text key="last-tick" x={lastCandleX} y={height - 8} textAnchor="middle" fill="#f97602" fontSize="11" fontWeight="600">
                {label}
              </text>
            );
          })()}
        </svg>
      </div>

      <div className="mt-2 flex items-center gap-3 px-1">
        <span className="shrink-0 text-[10px] text-zinc-500">
          {new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(viewData[0].timestamp)}
        </span>
        <input
          type="range"
          min={0}
          max={maxPanStart}
          step={1}
          value={safePanStart}
          disabled={maxPanStart === 0}
          aria-label="Scroll chart dates"
          title="Zoom in to scroll through dates"
          onChange={(event) => {
            setPanStart(Number(event.target.value));
            setHoveredIndex(null);
          }}
          className="h-2 min-w-0 flex-1 cursor-pointer accent-orange-500 disabled:cursor-not-allowed disabled:opacity-40"
        />
        <span className="shrink-0 text-[10px] text-zinc-500">
          {new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(viewData[viewData.length - 1].timestamp)}
        </span>
      </div>

      {/* Keyboard hint — only shown in fullscreen */}
      {isFullscreen && (
        <p className="text-center text-xs text-zinc-400">
          ← → arrow keys to step through candles · press <kbd className="rounded border border-zinc-300 bg-zinc-100 px-1 py-0.5 font-mono text-[10px]">Esc</kbd> to exit fullscreen
        </p>
      )}
    </div>
  );
}

function readPlan(value: Record<string, unknown>): DcaPlan {
  return {
    id: String(value.id),
    name: String(value.name ?? ''),
    contributionAmount: Number(value.contributionAmount ?? value.contribution_amount),
    frequency: String(value.frequency) as DcaFrequency,
    startDate: String(value.startDate ?? value.start_date),
    endDate: String(value.endDate ?? value.end_date),
    initialContribution: Number(value.initialContribution ?? value.initial_contribution ?? 0),
    feePercent: Number(value.feePercent ?? value.fee_percent ?? 0),
    targetBtc: value.targetBtc == null && value.target_btc == null
      ? null
      : Number(value.targetBtc ?? value.target_btc),
    targetDate: typeof (value.targetDate ?? value.target_date) === 'string'
      ? String(value.targetDate ?? value.target_date)
      : null,
    notes: String(value.notes ?? ''),
    status: String(value.status ?? 'active') as PlanStatus,
    createdAt: String(value.createdAt ?? value.created_at ?? new Date().toISOString()),
  };
}

function readPurchase(value: Record<string, unknown>): DcaPurchase {
  return {
    id: String(value.id),
    planId: typeof (value.planId ?? value.plan_id) === 'string'
      ? String(value.planId ?? value.plan_id)
      : null,
    purchaseDate: String(value.purchaseDate ?? value.purchase_date),
    amountUsd: Number(value.amountUsd ?? value.amount_usd),
    btcPrice: Number(value.btcPrice ?? value.btc_price),
    btcReceived: Number(value.btcReceived ?? value.btc_received),
    feesUsd: Number(value.feesUsd ?? value.fees_usd ?? 0),
    transactionId: String(value.transactionId ?? value.transaction_id ?? ''),
    source: ['manual', 'exchange', 'withdrawal', 'csv_import'].includes(String(value.source))
      ? String(value.source) as DcaPurchase['source']
      : 'manual',
    notes: String(value.notes ?? ''),
    depositedToWalletId: typeof (value.depositedToWalletId ?? value.deposited_to_wallet_id) === 'string'
      ? String(value.depositedToWalletId ?? value.deposited_to_wallet_id)
      : null,
    isInWallet: value.isInWallet === true || value.is_in_wallet === true,
    walletTransferDate: typeof (value.walletTransferDate ?? value.wallet_transfer_date) === 'string'
      ? String(value.walletTransferDate ?? value.wallet_transfer_date)
      : null,
  };
}

async function requestJson(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : 'The request could not be completed.';
    throw new Error(message);
  }
  return body as Record<string, unknown>;
}

function PrimaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#f97602] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#e06800] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function Panel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 shadow-xs ${className}`}>
      {children}
    </section>
  );
}

function Field({
  label,
  children,
  hint,
  action,
}: {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-2 text-sm font-medium text-zinc-700">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate">{label}</span>
        {action}
      </div>
      {children}
      {hint && <div className="text-xs font-normal text-zinc-500">{hint}</div>}
    </div>
  );
}

const inputClass =
  'min-h-11 w-full min-w-0 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 outline-none transition focus:border-[#f97602] focus:ring-2 focus:ring-orange-500/20 shadow-xs placeholder:text-zinc-400';


function formatChartDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const d = new Date(`${dateStr.slice(0, 10)}T00:00:00.000Z`);
    return new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(d);
  } catch {
    return dateStr;
  }
}

function formatYAxisCurrency(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${Math.round(val / 1000)}k`;
  return `${Math.round(val)}`;
}

interface SimulationTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ScheduledPurchase }>;
  valuationMode: 'historical' | 'endPrice';
}

function SimulationTooltip({ active, payload, valuationMode }: SimulationTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const value = valuationMode === 'historical' ? (item.historicalValue ?? item.portfolioValue) : item.portfolioValue;
  const invested = item.cumulativeContribution;
  const diff = value - invested;
  const pct = invested > 0 ? (diff / invested) * 100 : 0;
  const isGain = diff >= 0;

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xl min-w-[240px] text-zinc-900 pointer-events-none">
      <div className="flex items-center justify-between border-b border-zinc-100 pb-2 mb-2 text-xs">
        <span className="font-semibold text-zinc-800">{formatDate(item.date)}</span>
        <span className="font-mono text-zinc-500 font-medium">{formatCurrency(item.price, 0)}/BTC</span>
      </div>
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-zinc-500">
            <span className="h-2 w-2 rounded-full bg-zinc-400" />
            Total Invested:
          </span>
          <span className="font-semibold text-zinc-800">{formatCurrency(invested)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-zinc-500">
            <span className="h-2 w-2 rounded-full bg-[#f97602]" />
            Portfolio Value:
          </span>
          <span className="font-bold text-zinc-950 text-sm">{formatCurrency(value)}</span>
        </div>
        <div className="flex items-center justify-between pt-1 border-t border-zinc-100">
          <span className="text-zinc-500">Unrealized P&L:</span>
          <span className={`font-semibold ${isGain ? 'text-emerald-600' : 'text-red-600'}`}>
            {isGain ? '+' : ''}{formatCurrency(diff)} ({isGain ? '+' : ''}{pct.toFixed(1)}%)
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-0.5">
          <span>Accumulated BTC:</span>
          <span className="font-mono text-zinc-600 font-medium">{item.cumulativeBtc.toFixed(8)} BTC</span>
        </div>
      </div>
    </div>
  );
}


interface PortfolioValueTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: { date: string; value?: number; contributions?: number; btcPrice?: number } }>;
  currentPrice: number;
  t: ReturnType<typeof getDcaCopy>;
}

function PortfolioValueTooltip({ active, payload, currentPrice, t }: PortfolioValueTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const value = item.value ?? 0;
  const spent = item.contributions ?? 0;
  const net = value - spent;
  const pct = spent > 0 ? (net / spent) * 100 : 0;
  const isGain = net >= 0;
  const btcPrice = item.btcPrice ?? 0;

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xl min-w-[240px] text-zinc-900 pointer-events-none">
      <div className="flex items-center justify-between border-b border-zinc-100 pb-2 mb-2.5 text-xs">
        <span className="font-semibold text-zinc-800">{item.date}</span>
        <span className="font-mono text-zinc-500 font-medium">{formatCurrency(currentPrice, 0)} spot</span>
      </div>
      <div className="space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-zinc-500">
            <span className="h-2 w-2 rounded-full bg-[#f97602]" />
            {t.dashboard.current_portfolio_value}:
          </span>
          <span className="font-bold text-zinc-900">{formatCurrency(value)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-zinc-500">
            <span className="h-2 w-2 rounded-full bg-zinc-400" />
            {t.dashboard.kpi_total_spent}:
          </span>
          <span className="font-semibold text-zinc-700">{formatCurrency(spent)}</span>
        </div>
        {btcPrice > 0 && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-zinc-500">
              <span className="h-2 w-2 rounded-full bg-[#06b6d4]" />
              {t.dashboard.tooltip_btc_price}
            </span>
            <span className="font-semibold text-zinc-700 font-mono">{formatCurrency(btcPrice, 0)}</span>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-zinc-100 pt-2">
          <span className="text-zinc-500">{t.dashboard.kpi_roi}:</span>
          <span className={cn(
            "font-bold inline-flex items-center gap-0.5",
            isGain ? "text-emerald-600" : "text-red-600"
          )}>
            {isGain ? '+' : ''}{formatCurrency(net)} ({isGain ? '+' : ''}{pct.toFixed(1)}%)
          </span>
        </div>
      </div>
    </div>
  );
}

interface AccumulationTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: { date: string; btc?: number; averagePrice?: number } }>;
  currentPrice: number;
  t: ReturnType<typeof getDcaCopy>;
}

function AccumulationTooltip({ active, payload, currentPrice, t }: AccumulationTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const btc = item.btc ?? 0;
  const sats = Math.round(btc * 100_000_000);
  const avgPrice = item.averagePrice ?? 0;
  const priceDiff = currentPrice > 0 && avgPrice > 0 ? ((currentPrice - avgPrice) / avgPrice) * 100 : null;

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xl min-w-[250px] text-zinc-900 pointer-events-none">
      <div className="border-b border-zinc-100 pb-2 mb-2.5 text-xs font-semibold text-zinc-800">
        {item.date}
      </div>
      <div className="space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-zinc-500">
            <span className="h-2 w-2 rounded-full bg-[#0284c7]" />
            {t.dashboard.kpi_accumulated} BTC:
          </span>
          <span className="font-bold text-sky-800 font-mono">{btc.toFixed(6)} BTC</span>
        </div>
        <div className="flex items-center justify-between pl-3.5 text-[11px] text-zinc-500">
          <span>Sats:</span>
          <span className="font-mono font-medium text-zinc-700">{sats.toLocaleString()} sats</span>
        </div>
        <div className="flex items-center justify-between border-t border-zinc-100 pt-2">
          <span className="flex items-center gap-1.5 text-zinc-500">
            <span className="h-2 w-2 rounded-full bg-[#f97602]" />
            {t.dashboard.avg_cost} ({t.dashboard.per_btc}):
          </span>
          <span className="font-bold text-zinc-900">{formatCurrency(avgPrice, 0)}</span>
        </div>
        {priceDiff !== null && (
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-500">{t.dashboard.kpi_current_price}:</span>
            <span className={cn("font-semibold", priceDiff >= 0 ? "text-emerald-600" : "text-zinc-600")}>
              {priceDiff >= 0 ? '+' : ''}{priceDiff.toFixed(1)}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

interface MonthlyContributionsTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: { label: string; btc?: number; contributions: number } }>;
  t: ReturnType<typeof getDcaCopy>;
}

function MonthlyContributionsTooltip({ active, payload, t }: MonthlyContributionsTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const btc = item.btc ?? 0;
  const sats = Math.round(btc * 100_000_000);

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xl min-w-[230px] text-zinc-900 pointer-events-none">
      <div className="border-b border-zinc-100 pb-2 mb-2 text-xs font-semibold text-zinc-800">
        {item.label}
      </div>
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-zinc-500">{t.dashboard.tooltip_monthly_spending}</span>
          <span className="font-bold text-[#f97602]">{formatCurrency(item.contributions)}</span>
        </div>
        {btc > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">{t.dashboard.tooltip_acquired_btc}</span>
            <span className="font-semibold text-zinc-800 font-mono">{btc.toFixed(6)} BTC</span>
          </div>
        )}
        {sats > 0 && (
          <div className="flex items-center justify-between text-[11px] text-zinc-500">
            <span>{t.dashboard.tooltip_acquired_sats}</span>
            <span className="font-mono text-zinc-700">{sats.toLocaleString()} sats</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function DcaExperience() {
  const { language } = useLanguage();
  const t = useMemo(() => getDcaCopy(language), [language]);
  const { isAuthenticated, loading: authLoading, profile, sessionEmail, logout } = useAuth();
  const [linkKeyModalOpen, setLinkKeyModalOpen] = useState(false);
  const [copiedAccountKey, setCopiedAccountKey] = useState(false);

  const isCryptoUser = Boolean(
    sessionEmail?.startsWith('pba_acc_') ||
    profile?.email?.includes('@crypto.pba') ||
    profile?.studentId?.startsWith('pba_acc_')
  );
  const cryptoAccountId = profile?.studentId || (sessionEmail?.startsWith('pba_acc_') ? sessionEmail.split('@')[0] : null);
  const [section, setSection] = useState<Section>('overview');
  const [plans, setPlans] = useState<DcaPlan[]>([]);
  const [purchases, setPurchases] = useState<DcaPurchase[]>([]);
  // --- Watch-only wallet state (additive — does not replace any DCA state) ---
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [walletTxs, setWalletTxs] = useState<WalletTxRecord[]>([]);
  const [walletSnapshots, setWalletSnapshots] = useState<WalletSnapshotRecord[]>([]);
  const [walletError, setWalletError] = useState('');
  const [connectWalletOpen, setConnectWalletOpen] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [market, setMarket] = useState<MarketData | null>(null);
  const [marketDisplay, setMarketDisplay] = useState<MarketData | null>(null);
  const [marketCurrency, setMarketCurrency] = useState('usd');
  const [marketError, setMarketError] = useState('');
  const [marketLoading, setMarketLoading] = useState(true);
  const marketRequestId = useRef(0);
  const marketRequestController = useRef<AbortController | null>(null);
  const [historicalPrices, setHistoricalPrices] = useState<PricePoint[]>([]);
  const [historicalPriceSource, setHistoricalPriceSource] = useState('');
  const [historicalPriceCoverage, setHistoricalPriceCoverage] = useState<'since2020' | 'all'>('since2020');
  const [historicalPriceError, setHistoricalPriceError] = useState('');
  const [historicalPriceLoading, setHistoricalPriceLoading] = useState(false);
  const [historyEvents, setHistoryEvents] = useState<BitcoinHistoryEvent[]>([]);
  const [historyEventsLoading, setHistoryEventsLoading] = useState(false);
  const [historyEventsError, setHistoryEventsError] = useState('');
  const [selectedHistoryEventId, setSelectedHistoryEventId] = useState<string | null>(null);
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [smartAlertsOpen, setSmartAlertsOpen] = useState(false);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [planName, setPlanName] = useState('');
  const [planContribution, setPlanContribution] = useState('20');
  const [planFrequency, setPlanFrequency] = useState<DcaFrequency>('weekly');
  const [planStartDate, setPlanStartDate] = useState(todayInputValue);
  const [planEndDate, setPlanEndDate] = useState(() => dateOffset(365));
  const [planInitial, setPlanInitial] = useState('0');
  const [planFee, setPlanFee] = useState('0');
  const [planTargetBtc, setPlanTargetBtc] = useState('');
  const [planTargetDate, setPlanTargetDate] = useState('');
  const [planNotes, setPlanNotes] = useState('');
  const [simContribution, setSimContribution] = useState('20');
  const [simFrequency, setSimFrequency] = useState<DcaFrequency>('weekly');
  const [simStartDate, setSimStartDate] = useState(SIMULATION_START_DATE);
  const [simEndDate, setSimEndDate] = useState(todayInputValue);
  const [simInitial, setSimInitial] = useState('0');
  const [simFee, setSimFee] = useState('0');
  const [purchaseDate, setPurchaseDate] = useState(todayInputValue);
  const [purchaseAmount, setPurchaseAmount] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [purchaseBtc, setPurchaseBtc] = useState('');
  const [purchaseFees, setPurchaseFees] = useState('0');
  const [purchaseTxid, setPurchaseTxid] = useState('');
  const [purchaseSource, setPurchaseSource] = useState<DcaPurchase['source']>('manual');
  const [purchaseNotes, setPurchaseNotes] = useState('');
  const [purchasePlanId, setPurchasePlanId] = useState('');
  const [portfolioFilterId, setPortfolioFilterId] = useState('all');
  const [purchaseSourceFilter, setPurchaseSourceFilter] = useState<'all' | DcaPurchase['source']>('all');
  const [purchaseWalletFilter, setPurchaseWalletFilter] = useState('all');
  const [purchaseDateFrom, setPurchaseDateFrom] = useState('');
  const [purchaseDateTo, setPurchaseDateTo] = useState('');
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [selectedPurchaseIds, setSelectedPurchaseIds] = useState<Set<string>>(new Set());
  const [bulkSource, setBulkSource] = useState<DcaPurchase['source']>('manual');
  const [satsOnly, setSatsOnly] = useState(false);
  const [csvPreview, setCsvPreview] = useState<DcaPurchase[]>([]);
  const [csvPreviewPlanId, setCsvPreviewPlanId] = useState('');
  const [purchaseWalletId, setPurchaseWalletId] = useState('');
  const [purchaseWalletTransferDate, setPurchaseWalletTransferDate] = useState(todayInputValue);
  const [isBtcManual, setIsBtcManual] = useState(false);
  const purchaseFormRef = useRef<HTMLDivElement>(null);

  const calculateBtc = (amt: string, prc: string) => {
    const a = parseFloat(amt);
    const p = parseFloat(prc);
    if (Number.isFinite(a) && a > 0 && Number.isFinite(p) && p > 0) {
      const btc = a / p;
      return btc.toFixed(8).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
    }
    return '';
  };

  const calculatedBtcFromInputs = useMemo(() => {
    return calculateBtc(purchaseAmount, purchasePrice);
  }, [purchaseAmount, purchasePrice]);

  const handleAmountChange = (val: string) => {
    setPurchaseAmount(val);
    if (!isBtcManual) {
      const calc = calculateBtc(val, purchasePrice);
      if (calc) setPurchaseBtc(calc);
    }
  };

  const handlePriceChange = (val: string) => {
    setPurchasePrice(val);
    if (!isBtcManual) {
      const calc = calculateBtc(purchaseAmount, val);
      if (calc) setPurchaseBtc(calc);
    }
  };

  const handleBtcChange = (val: string) => {
    setPurchaseBtc(val);
    setIsBtcManual(true);
  };

  const handleApplyCalculatedBtc = () => {
    if (calculatedBtcFromInputs) {
      setPurchaseBtc(calculatedBtcFromInputs);
      setIsBtcManual(false);
    }
  };

  const handleUseCurrentSpotPrice = () => {
    if (market?.currentPrice) {
      const spotStr = market.currentPrice.toFixed(2);
      setPurchasePrice(spotStr);
      if (!isBtcManual) {
        const calc = calculateBtc(purchaseAmount, spotStr);
        if (calc) setPurchaseBtc(calc);
      }
    }
  };
  const [marketDays, setMarketDays] = useState('180');
  const [customMarketStart, setCustomMarketStart] = useState(dateOffset(-30));
  const [customMarketEnd, setCustomMarketEnd] = useState(todayInputValue());
  const [valuationMode, setValuationMode] = useState<'historical' | 'endPrice'>('historical');

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          const data = parsed as { plans?: unknown[]; purchases?: unknown[] };
          setPlans(Array.isArray(data.plans)
            ? data.plans.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object').map(readPlan)
            : []);
          setPurchases(Array.isArray(data.purchases)
            ? data.purchases.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object').map(readPurchase)
            : []);
        }
      }
    } catch (error) {
      console.error('Unable to read locally saved DCA records:', error);
      setErrorMessage('Saved browser records could not be read. You can continue and save new records.');
    } finally {
      setStorageReady(true);
    }
  }, []);

  useEffect(() => {
    if (!storageReady || authLoading || isAuthenticated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ plans, purchases }));
    } catch (error) {
      console.error('Unable to save DCA records in this browser:', error);
      setErrorMessage('This browser could not save your records. Check available storage and try again.');
    }
  }, [plans, purchases, storageReady, authLoading, isAuthenticated]);

  const loadMarket = useCallback(async (days: string, currency = 'usd', background = false) => {
    if (background && marketRequestController.current) return;
    marketRequestController.current?.abort();
    const requestId = ++marketRequestId.current;
    const controller = new AbortController();
    marketRequestController.current = controller;
    if (!background) setMarketLoading(true);
    setMarketError('');
    try {
      const requestDays = days === 'custom' || days === 'max' ? '365' : days;
      const response = await fetch(
        `/api/dca/market?days=${encodeURIComponent(requestDays)}&currency=${encodeURIComponent(currency)}`,
        { signal: controller.signal },
      );
      const data: unknown = await response.json();
      if (!response.ok || !data || typeof data !== 'object') {
        const message = data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
          ? data.error
          : 'Unable to load current Bitcoin market data.';
        throw new Error(message);
      }
      const result = data as MarketData;
      if (
        !Number.isFinite(result.currentPrice) ||
        !Array.isArray(result.prices) ||
        !Array.isArray(result.candles) ||
        !Array.isArray(result.marketCapHistory) ||
        !Array.isArray(result.tradingVolumeHistory)
      ) {
        throw new Error('The market data provider returned incomplete information.');
      }
      if (requestId === marketRequestId.current) {
        if (currency === marketCurrency) setMarketDisplay(result);
        if (currency === 'usd') setMarket(result);
      }
    } catch (error) {
      if (requestId === marketRequestId.current && !controller.signal.aborted) {
        setMarketError(error instanceof Error ? error.message : 'Unable to load Bitcoin market data.');
      }
    } finally {
      if (requestId === marketRequestId.current) {
        marketRequestController.current = null;
        setMarketLoading(false);
      }
    }
  }, [marketCurrency]);

  const loadHistoricalPrices = useCallback(async (includeAllHistory = false) => {
    setHistoricalPriceLoading(true);
    setHistoricalPriceError('');
    try {
      const response = await fetch(`/api/dca/history${includeAllHistory ? '?all=1' : ''}`);
      const data: unknown = await response.json();
      if (!response.ok || !data || typeof data !== 'object') {
        const message =
          data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
            ? data.error
            : 'Unable to load historical Bitcoin prices.';
        throw new Error(message);
      }

      const result = data as { prices?: unknown; source?: unknown };
      if (
        !Array.isArray(result.prices) ||
        !result.prices.length ||
        !result.prices.every(isPricePoint) ||
        typeof result.source !== 'string'
      ) {
        throw new Error('The historical price provider returned incomplete information.');
      }
      setHistoricalPrices(result.prices);
      setHistoricalPriceSource(result.source);
      setHistoricalPriceCoverage(includeAllHistory ? 'all' : 'since2020');
    } catch (error) {
      setHistoricalPriceError(
        error instanceof Error ? error.message : 'Unable to load historical Bitcoin prices.',
      );
    } finally {
      setHistoricalPriceLoading(false);
    }
  }, []);

  const loadHistoryEvents = useCallback(async () => {
    setHistoryEventsLoading(true);
    setHistoryEventsError('');
    try {
      const response = await fetch('/api/dca/history-events', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Unable to load historical events.');
      }
      if (!Array.isArray(data.events)) {
        throw new Error('The historical events response was invalid.');
      }
      setHistoryEvents(data.events as BitcoinHistoryEvent[]);
    } catch (error) {
      setHistoryEventsError(error instanceof Error ? error.message : 'Unable to load historical events.');
    } finally {
      setHistoryEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMarket(marketDays, marketCurrency);
  }, [loadMarket, marketCurrency, marketDays]);

  useEffect(() => {
    if (section !== 'market') return;
    const refresh = window.setInterval(() => {
      void loadMarket(marketDays, marketCurrency, true);
    }, 30_000);
    return () => window.clearInterval(refresh);
  }, [loadMarket, marketCurrency, marketDays, section]);

  useEffect(() => () => marketRequestController.current?.abort(), []);

  // Client-side alert trigger: runs once per page-load session when the user is
  // authenticated. Calls the alert-check endpoint so alerts fire in real time
  // even without a server-side cron job (Vercel free tier).
  useEffect(() => {
    if (!isAuthenticated || authLoading) return;
    const THROTTLE_KEY = 'pba-alert-check-last';
    const THROTTLE_MS = 15 * 60 * 1000; // at most once every 15 min per tab
    const last = Number(sessionStorage.getItem(THROTTLE_KEY) || 0);
    if (Date.now() - last < THROTTLE_MS) return;
    sessionStorage.setItem(THROTTLE_KEY, String(Date.now()));
    // Fire-and-forget — silent, no UI changes on failure
    fetch('/api/dca/alerts/check', { method: 'POST', credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        // Fire browser notification if push is enabled and alerts were triggered
        if (
          data.notificationsCreated > 0 &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          localStorage.getItem('pba-push-enabled') === 'true'
        ) {
          const isTi = localStorage.getItem('pba-alert-lang') === 'ti';
          new Notification(
            isTi ? '⚡ ናይ ብልሒ መጠንቀቕታ' : '⚡ Smart Alert Triggered',
            {
              body: isTi
                ? `${data.notificationsCreated} ናይ DCA መጠንቀቕታ ተፈጢሩ ኣሎ።`
                : `${data.notificationsCreated} DCA alert${data.notificationsCreated === 1 ? '' : 's'} triggered.`,
              icon: '/favicon.ico',
            }
          );
        }
      })
      .catch(() => undefined);
  }, [isAuthenticated, authLoading]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedSection = params.get('section');
    const action = params.get('action');

    if (action === 'log' || requestedSection === 'dashboard') {
      setSection('dashboard');
      if (action === 'log') {
        setTimeout(() => {
          document.getElementById('log-purchase-form')?.scrollIntoView({ behavior: 'smooth' });
        }, 500);
      }
    } else if (requestedSection === 'learn') {
      setSection(requestedSection);
    }
  }, []);

  useEffect(() => {
    if (section === 'market' && marketDays === 'max' && !historyEvents.length && !historyEventsError) {
      void loadHistoryEvents();
    }
  }, [historyEvents.length, historyEventsError, loadHistoryEvents, marketDays, section]);

  useEffect(() => {
    if (section === 'simulator' && !historicalPrices.length && !historicalPriceError) {
      void loadHistoricalPrices();
    }
    if (
      section === 'market' &&
      marketDays === 'max' &&
      historicalPriceCoverage !== 'all' &&
      !historicalPriceLoading &&
      !historicalPriceError
    ) {
      void loadHistoricalPrices(true);
    }
  }, [
    historicalPriceCoverage,
    historicalPriceError,
    historicalPriceLoading,
    historicalPrices.length,
    loadHistoricalPrices,
    marketDays,
    section,
  ]);

  useEffect(() => {
    if (authLoading || !storageReady) return;
    if (!isAuthenticated) return;

    let active = true;
    const loadAccountRecords = async () => {
      try {
        const [planResponse, purchaseResponse, walletResponse] = await Promise.all([
          requestJson('/api/dca/plans'),
          requestJson('/api/dca/purchases'),
          // Load wallets in parallel — failure does not break DCA records
          fetch('/api/dca/wallets', { credentials: 'include' })
            .then(async (response) => {
              const data = await response.json() as {
                error?: string;
                wallets?: unknown[];
                transactions?: unknown[];
                snapshots?: unknown[];
              };
              return response.ok
                ? data
                : { error: data.error || 'Could not load connected wallets.', wallets: [], transactions: [] };
            })
            .catch(() => ({ error: 'Could not load connected wallets.', wallets: [], transactions: [] })),
        ]);
        if (!active) return;
        const accountPlans = Array.isArray(planResponse.plans)
          ? planResponse.plans.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object').map(readPlan)
          : [];
        const accountPurchases = Array.isArray(purchaseResponse.purchases)
          ? purchaseResponse.purchases.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object').map(readPurchase)
          : [];
        setPlans(accountPlans);
        setPurchases(accountPurchases);
        // Load wallet data (additive — does not affect DCA state)
        const walletData = walletResponse as {
          wallets?: unknown[];
          transactions?: unknown[];
          snapshots?: unknown[];
        };
        setWalletError('error' in walletResponse && typeof walletResponse.error === 'string' ? walletResponse.error : '');
        if (Array.isArray(walletData.wallets)) {
          setWallets(walletData.wallets as WalletRecord[]);
        }
        if (Array.isArray(walletData.transactions)) {
          setWalletTxs(walletData.transactions as WalletTxRecord[]);
        }
        if (Array.isArray(walletData.snapshots)) {
          setWalletSnapshots(walletData.snapshots as WalletSnapshotRecord[]);
        }
        setErrorMessage('');
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify({ plans: accountPlans, purchases: accountPurchases }));
        } catch (error) {
          console.error('Unable to cache account DCA records in this browser:', error);
        }
      } catch (error) {
        if (active) {
          setErrorMessage(error instanceof Error ? error.message : 'Could not load your saved DCA records.');
        }
      }
    };
    void loadAccountRecords();
    return () => {
      active = false;
    };
  }, [authLoading, isAuthenticated, storageReady]);

  const clearMessages = () => {
    setErrorMessage('');
    setNotice('');
  };

  const planSchedule = useMemo(
    () => getScheduledDates(planStartDate, planEndDate, planFrequency),
    [planStartDate, planEndDate, planFrequency],
  );
  const planAmount = Math.max(0, Number(planContribution) || 0);
  const planInitialAmount = Math.max(0, Number(planInitial) || 0);
  const planFeePercent = Math.min(100, Math.max(0, Number(planFee) || 0));
  const plannedContributions = planAmount * planSchedule.length + planInitialAmount;
  const plannedFees = plannedContributions * planFeePercent / 100;
  const estimatedBtc = market?.currentPrice
    ? (plannedContributions - plannedFees) / market.currentPrice
    : null;
  const planTargetBtcNumber = planTargetBtc.trim() ? Number(planTargetBtc) : null;
  const accumulatedBtc = editingPlanId
    ? purchases.reduce((sum, purchase) =>
      purchase.planId === editingPlanId ? sum + purchase.btcReceived : sum, 0)
    : 0;
  const remainingTargetBtc = planTargetBtcNumber ? Math.max(0, planTargetBtcNumber - accumulatedBtc) : null;
  const targetDateMs = planTargetDate ? new Date(`${planTargetDate}T00:00:00.000Z`).getTime() : null;
  const daysToTarget = targetDateMs
    ? Math.ceil((targetDateMs - Date.parse(`${todayInputValue()}T00:00:00.000Z`)) / 86400000)
    : null;
  const scheduledGoalPurchases = planTargetDate
    ? getScheduledDates(planStartDate, planTargetDate, planFrequency)
      .filter((date) => date >= todayInputValue()).length
    : 0;

  const simulation: DcaSimulation | null = useMemo(() => {
    const amount = Number(simContribution);
    if (!historicalPrices.length || !Number.isFinite(amount) || amount <= 0 || simStartDate > simEndDate) return null;
    const rangeStart = new Date(`${simStartDate}T00:00:00.000Z`).getTime();
    const rangeEnd = new Date(`${simEndDate}T23:59:59.999Z`).getTime();
    const prices = historicalPrices.filter((point) => point.timestamp >= rangeStart - 3 * 86400000 && point.timestamp <= rangeEnd + 3 * 86400000);
    return simulateDca({
      startDate: simStartDate,
      endDate: simEndDate,
      contribution: amount,
      frequency: simFrequency,
      feePercent: Math.min(100, Math.max(0, Number(simFee) || 0)),
      initialContribution: Math.max(0, Number(simInitial) || 0),
      prices,
    });
  }, [historicalPrices, simContribution, simEndDate, simFee, simFrequency, simInitial, simStartDate]);

  const lumpSumSimulation: DcaSimulation | null = useMemo(() => {
    if (!simulation || !historicalPrices.length) return null;
    const rangeStart = new Date(`${simStartDate}T00:00:00.000Z`).getTime();
    const rangeEnd = new Date(`${simEndDate}T23:59:59.999Z`).getTime();
    const prices = historicalPrices.filter((point) =>
      point.timestamp >= rangeStart - 3 * 86400000 &&
      point.timestamp <= rangeEnd + 3 * 86400000
    );
    return simulateLumpSum({
      startDate: simStartDate,
      endDate: simEndDate,
      amount: simulation.totalContributions,
      feePercent: Math.min(100, Math.max(0, Number(simFee) || 0)),
      prices,
    });
  }, [historicalPrices, simEndDate, simFee, simStartDate, simulation]);

  const feeSensitivity = useMemo(() => {
    if (!simulation || !historicalPrices.length) return [];
    const baseFee = Math.min(100, Math.max(0, Number(simFee) || 0));
    const rangeStart = new Date(`${simStartDate}T00:00:00.000Z`).getTime();
    const rangeEnd = new Date(`${simEndDate}T23:59:59.999Z`).getTime();
    const prices = historicalPrices.filter((point) =>
      point.timestamp >= rangeStart - 3 * 86400000 &&
      point.timestamp <= rangeEnd + 3 * 86400000
    );
    return [...new Set([0, baseFee, Math.min(100, baseFee * 2)])].map((feePercent) => ({
      feePercent,
      result: simulateDca({
        startDate: simStartDate,
        endDate: simEndDate,
        contribution: Number(simContribution) || 0,
        frequency: simFrequency,
        feePercent,
        initialContribution: Math.max(0, Number(simInitial) || 0),
        prices,
      }),
    }));
  }, [historicalPrices, simContribution, simEndDate, simFee, simFrequency, simInitial, simStartDate, simulation]);

  const frequencySensitivity = useMemo(() => {
    if (!historicalPrices.length) return [];
    const rangeStart = new Date(`${simStartDate}T00:00:00.000Z`).getTime();
    const rangeEnd = new Date(`${simEndDate}T23:59:59.999Z`).getTime();
    const prices = historicalPrices.filter((point) =>
      point.timestamp >= rangeStart - 3 * 86400000 &&
      point.timestamp <= rangeEnd + 3 * 86400000
    );
    const frequencyResults: Array<{ frequency: DcaFrequency; result: DcaSimulation }> = [];
    const recurringBudget = Math.max(0, (simulation?.totalContributions ?? 0) - Math.max(0, Number(simInitial) || 0));
    for (const frequency of ['daily', 'weekly', 'biweekly', 'monthly'] as DcaFrequency[]) {
      const scheduledDates = getScheduledDates(simStartDate, simEndDate, frequency);
      const contribution = scheduledDates.length > 0
        ? recurringBudget / scheduledDates.length
        : 0;
      frequencyResults.push({
        frequency,
        result: simulateDca({
          startDate: simStartDate,
          endDate: simEndDate,
          contribution,
          frequency,
          feePercent: Math.min(100, Math.max(0, Number(simFee) || 0)),
          initialContribution: Math.max(0, Number(simInitial) || 0),
          prices,
        }),
      });
    }
    return frequencyResults;
  }, [historicalPrices, simEndDate, simFee, simInitial, simStartDate, simulation]);

  const portfolioPurchases = useMemo(() => {
    let records = purchases;
    if (portfolioFilterId === 'main') records = records.filter((purchase) => !purchase.planId);
    else if (portfolioFilterId !== 'all') records = records.filter((purchase) => purchase.planId === portfolioFilterId);
    if (purchaseSourceFilter !== 'all') records = records.filter((purchase) => purchase.source === purchaseSourceFilter);
    if (purchaseWalletFilter === 'none') records = records.filter((purchase) => !purchase.depositedToWalletId);
    else if (purchaseWalletFilter !== 'all') {
      records = records.filter((purchase) => purchase.depositedToWalletId === purchaseWalletFilter);
    }
    if (purchaseDateFrom) records = records.filter((purchase) => purchase.purchaseDate >= purchaseDateFrom);
    if (purchaseDateTo) records = records.filter((purchase) => purchase.purchaseDate <= purchaseDateTo);
    const query = purchaseSearch.trim().toLowerCase();
    if (query) {
      records = records.filter((purchase) =>
        purchase.transactionId.toLowerCase().includes(query) ||
        purchase.notes.toLowerCase().includes(query) ||
        purchase.purchaseDate.includes(query)
      );
    }
    return records;
  }, [portfolioFilterId, purchaseDateFrom, purchaseDateTo, purchaseSearch, purchaseSourceFilter, purchaseWalletFilter, purchases]);

  const portfolioLabel = (planId: string | null) => {
    if (!planId) return 'Main portfolio (Other)';
    return plans.find((plan) => plan.id === planId)?.name ?? 'Main portfolio (Other)';
  };

  const purchaseSourceLabel = (source: DcaPurchase['source']) => {
    if (source === 'exchange') return t.dca_updates.source_exchange;
    if (source === 'withdrawal') return t.dca_updates.source_withdrawal;
    if (source === 'csv_import') return t.dca_updates.source_csv;
    return t.dca_updates.source_manual;
  };

  const purchaseStats = useMemo(() => {
    const totalSpent = portfolioPurchases.reduce((sum, item) => sum + item.amountUsd, 0);
    const totalFees = portfolioPurchases.reduce((sum, item) => sum + item.feesUsd, 0);
    const totalBtc = portfolioPurchases.reduce((sum, item) => sum + item.btcReceived, 0);
    const value = totalBtc * (market?.currentPrice ?? 0);
    return {
      totalSpent,
      totalFees,
      totalBtc,
      value,
      profitLoss: value - totalSpent - totalFees,
      averagePrice: totalBtc > 0 ? (totalSpent + totalFees) / totalBtc : 0,
    };
  }, [portfolioPurchases, market?.currentPrice]);

  const holdingsBySource = useMemo(() => {
    const totals = new Map<DcaPurchase['source'], number>();
    for (const purchase of portfolioPurchases) {
      totals.set(purchase.source, (totals.get(purchase.source) ?? 0) + purchase.btcReceived);
    }
    return [...totals.entries()].map(([source, btc]) => ({ source, btc }));
  }, [portfolioPurchases]);

  const nextAction = useMemo(() => {
    const activePlan = plans.find((plan) => plan.status === 'active') ?? plans[0];
    if (!activePlan) {
      return {
        title: t.dca_updates.create_first_plan,
        detail: t.dca_updates.new_plan_detail,
        action: t.overview.card_02_action,
        targetPlanId: null,
      };
    }
    const today = todayInputValue();
    const nextDate = today <= activePlan.endDate
      ? getNextPurchaseDate(activePlan.startDate, activePlan.frequency)
      : null;
    const planPurchases = purchases.filter((purchase) => purchase.planId === activePlan.id);
    const dueDates = today >= activePlan.startDate
      ? getScheduledDates(activePlan.startDate, today < activePlan.endDate ? today : activePlan.endDate, activePlan.frequency)
      : [];
    const loggedSlots = dueDates.map((date, index) => {
      const periodEnd = dueDates[index + 1] ?? today;
      return planPurchases.some((purchase) =>
        purchase.purchaseDate >= date &&
        (index === dueDates.length - 1 ? purchase.purchaseDate <= periodEnd : purchase.purchaseDate < periodEnd)
      );
    });
    let streak = 0;
    for (let index = loggedSlots.length - 1; index >= 0 && loggedSlots[index]; index -= 1) streak += 1;
    const targetProgress = activePlan.targetBtc
      ? Math.min(100, (planPurchases.reduce((sum, purchase) => sum + purchase.btcReceived, 0) / activePlan.targetBtc) * 100)
      : null;
    const missed = loggedSlots.filter((logged) => !logged).length;
    const setupSteps = [
      Boolean(activePlan),
      purchases.length > 0,
      wallets.length > 0,
    ].filter(Boolean).length;
    return {
      title: nextDate ? `${t.dca_updates.next_purchase_date}: ${formatDate(nextDate)}` : t.dca_updates.plan_complete,
      detail: `${formatCurrency(activePlan.contributionAmount)} · ${activePlan.frequency} · ${t.dca_updates.purchase_streak.replace('{n}', String(streak))}${missed > 0 ? ` · ${t.dca_updates.missed_period_count.replace('{n}', String(missed)).replace('{s}', missed === 1 ? '' : 's')}` : ''}${targetProgress !== null ? ` · ${t.dca_updates.goal_percent.replace('{n}', targetProgress.toFixed(1))}` : ''} · ${t.dca_updates.setup_progress} ${setupSteps}/3`,
      action: t.dca_updates.log_purchase,
      targetPlanId: activePlan.id,
    };
  }, [plans, purchases, wallets, t]);

  const monthlyData = useMemo(() => {
    const buckets = new Map<string, { month: string; contributions: number; btc: number }>();
    for (const purchase of [...portfolioPurchases].sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate))) {
      const month = purchase.purchaseDate.slice(0, 7);
      const entry = buckets.get(month) ?? { month, contributions: 0, btc: 0 };
      entry.contributions += purchase.amountUsd + purchase.feesUsd;
      entry.btc += purchase.btcReceived;
      buckets.set(month, entry);
    }
    return [...buckets.values()].map((item) => ({
      ...item,
      label: new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit', timeZone: 'UTC' })
        .format(new Date(`${item.month}-01T00:00:00.000Z`)),
    }));
  }, [portfolioPurchases]);

  const purchaseHistory = useMemo(() => {
    let totalSpent = 0;
    let totalBtc = 0;
    const sorted = [...portfolioPurchases].sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));
    return sorted.map((purchase, index) => {
      totalSpent += purchase.amountUsd + purchase.feesUsd;
      totalBtc += purchase.btcReceived;
      const isLatest = index === sorted.length - 1;
      const effectiveBtcPrice = isLatest && market?.currentPrice && market.currentPrice > 0
        ? market.currentPrice
        : (purchase.btcPrice > 0 ? purchase.btcPrice : (purchase.btcReceived > 0 ? (purchase.amountUsd / purchase.btcReceived) : (market?.currentPrice ?? 0)));
      return {
        date: formatDate(purchase.purchaseDate),
        contributions: totalSpent,
        btc: totalBtc,
        value: totalBtc * effectiveBtcPrice,
        averagePrice: totalBtc > 0 ? totalSpent / totalBtc : 0,
        btcPrice: effectiveBtcPrice,
      };
    });
  }, [portfolioPurchases, market?.currentPrice]);

  const latestPurchase = purchaseHistory.length > 0 ? purchaseHistory[purchaseHistory.length - 1] : null;
  const portfolioNetPnl = latestPurchase ? latestPurchase.value - latestPurchase.contributions : 0;
  const portfolioPnlPercent = latestPurchase && latestPurchase.contributions > 0
    ? (portfolioNetPnl / latestPurchase.contributions) * 100
    : 0;
  const isPortfolioGain = portfolioNetPnl >= 0;
  const portfolioCostEfficiency = latestPurchase && market?.currentPrice && latestPurchase.averagePrice > 0
    ? ((market.currentPrice - latestPurchase.averagePrice) / latestPurchase.averagePrice) * 100
    : null;

  const totalMonthlySpent = useMemo(() => {
    return monthlyData.reduce((acc, m) => acc + m.contributions, 0);
  }, [monthlyData]);
  const avgMonthlyContribution = monthlyData.length > 0 ? totalMonthlySpent / monthlyData.length : 0;
  const peakMonthlyEntry = useMemo(() => {
    if (!monthlyData.length) return null;
    return [...monthlyData].sort((a, b) => b.contributions - a.contributions)[0];
  }, [monthlyData]);
  const totalMonthlyBtc = useMemo(() => {
    return monthlyData.reduce((acc, m) => acc + m.btc, 0);
  }, [monthlyData]);

  const updatePlan = useCallback(async (plan: DcaPlan, method: 'POST' | 'PATCH') => {
    if (!isAuthenticated) return plan;
    const body = {
      ...plan,
      ...(method === 'PATCH' ? { id: plan.id } : {}),
    };
    const data = await requestJson('/api/dca/plans', {
      method,
      body: JSON.stringify(body),
    });
    if (!data.plan || typeof data.plan !== 'object') throw new Error('The saved plan could not be confirmed.');
    return readPlan(data.plan as Record<string, unknown>);
  }, [isAuthenticated]);

  const updatePurchase = useCallback(async (purchase: DcaPurchase, method: 'POST' | 'PATCH') => {
    if (!isAuthenticated) return purchase;
    const data = await requestJson('/api/dca/purchases', {
      method,
      body: JSON.stringify({
        ...purchase,
        ...(method === 'PATCH' ? { id: purchase.id } : {}),
      }),
    });
    if (!data.purchase || typeof data.purchase !== 'object') throw new Error('The saved purchase could not be confirmed.');
    return readPurchase(data.purchase as Record<string, unknown>);
  }, [isAuthenticated]);

  const handleSavePlan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearMessages();
    const contributionAmount = Number(planContribution);
    const initialContribution = Number(planInitial);
    const feePercent = Number(planFee);
    const targetBtc = planTargetBtc.trim() ? Number(planTargetBtc) : null;
    const targetDate = planTargetDate.trim() || null;
    if (
      !planName.trim() ||
      !Number.isFinite(contributionAmount) ||
      contributionAmount <= 0 ||
      !Number.isFinite(initialContribution) ||
      initialContribution < 0 ||
      !Number.isFinite(feePercent) ||
      feePercent < 0 ||
      feePercent > 100 ||
      (targetBtc !== null && (!Number.isFinite(targetBtc) || targetBtc <= 0)) ||
      (targetDate !== null && targetDate < planStartDate) ||
      planStartDate > planEndDate
    ) {
      setErrorMessage('Check the plan name, contribution, fee, and date range.');
      return;
    }

    setSaving(true);
    try {
      const existing = editingPlanId ? plans.find((plan) => plan.id === editingPlanId) : undefined;
      const draft: DcaPlan = {
        id: existing?.id ?? crypto.randomUUID(),
        name: planName.trim(),
        contributionAmount,
        frequency: planFrequency,
        startDate: planStartDate,
        endDate: planEndDate,
        initialContribution,
        feePercent,
        targetBtc,
        targetDate,
        notes: planNotes.trim(),
        status: existing?.status ?? 'active',
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      const saved = await updatePlan(draft, existing ? 'PATCH' : 'POST');
      setPlans((current) => existing
        ? current.map((plan) => plan.id === saved.id ? saved : plan)
        : [saved, ...current]);
      setPlanName('');
      setPlanContribution('20');
      setPlanFrequency('weekly');
      setPlanStartDate(todayInputValue());
      setPlanEndDate(dateOffset(365));
      setPlanInitial('0');
      setPlanFee('0');
      setPlanTargetBtc('');
      setPlanTargetDate('');
      setPlanNotes('');
      setEditingPlanId(null);
      setNotice(existing ? 'Plan updated.' : 'Plan saved.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to save this plan.');
    } finally {
      setSaving(false);
    }
  };

  const beginPlanEdit = (plan: DcaPlan) => {
    clearMessages();
    setEditingPlanId(plan.id);
    setPlanName(plan.name);
    setPlanContribution(String(plan.contributionAmount));
    setPlanFrequency(plan.frequency);
    setPlanStartDate(plan.startDate);
    setPlanEndDate(plan.endDate);
    setPlanInitial(String(plan.initialContribution));
    setPlanFee(String(plan.feePercent));
    setPlanTargetBtc(plan.targetBtc ? String(plan.targetBtc) : '');
    setPlanTargetDate(plan.targetDate ?? '');
    setPlanNotes(plan.notes);
    setSection('planner');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const changePlanStatus = async (plan: DcaPlan, status: PlanStatus) => {
    clearMessages();
    setSaving(true);
    try {
      const updated = await updatePlan({ ...plan, status }, 'PATCH');
      setPlans((current) => current.map((item) => item.id === plan.id ? updated : item));
      setNotice(status === 'archived' ? 'Plan archived.' : `Plan ${status}.`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to update this plan.');
    } finally {
      setSaving(false);
    }
  };

  const deletePlan = async (plan: DcaPlan) => {
    clearMessages();
    if (!window.confirm(`Delete “${plan.name}”? This cannot be undone.`)) return;
    setSaving(true);
    try {
      if (isAuthenticated) {
        await requestJson(`/api/dca/plans?id=${encodeURIComponent(plan.id)}`, { method: 'DELETE' });
      }
      setPlans((current) => current.filter((item) => item.id !== plan.id));
      setPurchases((current) => current.map((purchase) =>
        purchase.planId === plan.id ? { ...purchase, planId: null } : purchase
      ));
      if (portfolioFilterId === plan.id) setPortfolioFilterId('all');
      setNotice('Plan deleted.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to delete this plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePurchase = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearMessages();
    const amountUsd = Number(purchaseAmount);
    const btcPrice = Number(purchasePrice);
    const btcReceived = Number(purchaseBtc);
    const feesUsd = Number(purchaseFees);
    if (
      !purchaseDate ||
      !Number.isFinite(amountUsd) ||
      amountUsd <= 0 ||
      !Number.isFinite(btcPrice) ||
      btcPrice <= 0 ||
      !Number.isFinite(btcReceived) ||
      btcReceived <= 0 ||
      !Number.isFinite(feesUsd) ||
      feesUsd < 0
    ) {
      setErrorMessage('Enter a valid date, amount, purchase price, BTC received, and fee.');
      return;
    }
    if (!editingPurchaseId) {
      const duplicate = purchases.find((item) =>
        item.purchaseDate === purchaseDate &&
        item.amountUsd === amountUsd &&
        item.btcPrice === btcPrice &&
        item.btcReceived === btcReceived &&
        (purchaseTxid.trim() === '' || item.transactionId === purchaseTxid.trim())
      );
      const duplicateTxid = purchaseTxid.trim()
        ? purchases.find((item) => item.transactionId.toLowerCase() === purchaseTxid.trim().toLowerCase())
        : undefined;
      if (duplicateTxid) {
        if (!window.confirm('A purchase with this transaction ID already exists. Save it again?')) return;
      }
      if (duplicate && !window.confirm('A similar purchase record already exists. Save it again?')) return;
    }

    setSaving(true);
    try {
      const existing = editingPurchaseId
        ? purchases.find((purchase) => purchase.id === editingPurchaseId)
        : undefined;
      const draft: DcaPurchase = {
        id: existing?.id ?? crypto.randomUUID(),
        planId: purchasePlanId || null,
        purchaseDate,
        amountUsd,
        btcPrice,
        btcReceived,
        feesUsd,
        transactionId: purchaseTxid.trim(),
        source: purchaseSource,
        notes: purchaseNotes.trim(),
        depositedToWalletId: purchaseWalletId || null,
        isInWallet: Boolean(purchaseWalletId),
        walletTransferDate: purchaseWalletId ? purchaseWalletTransferDate : null,
      };
      const saved = await updatePurchase(draft, existing ? 'PATCH' : 'POST');
      setPurchases((current) => existing
        ? current.map((purchase) => purchase.id === saved.id ? saved : purchase)
        : [saved, ...current]);
      resetPurchaseForm();
      setNotice(existing ? 'Purchase record updated.' : 'Purchase recorded.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to save this purchase.');
    } finally {
      setSaving(false);
    }
  };

  const resetPurchaseForm = () => {
    setEditingPurchaseId(null);
    setPurchaseDate(todayInputValue());
    setPurchaseAmount('');
    setPurchasePrice('');
    setPurchaseBtc('');
    setPurchaseFees('0');
    setPurchaseTxid('');
    setPurchaseSource('manual');
    setPurchaseNotes('');
    setPurchasePlanId('');
    setPurchaseWalletId('');
    setPurchaseWalletTransferDate(todayInputValue());
    setIsBtcManual(false);
  };

  const beginPurchaseEdit = (purchase: DcaPurchase) => {
    clearMessages();
    setEditingPurchaseId(purchase.id);
    setPurchaseDate(purchase.purchaseDate);
    setPurchaseAmount(String(purchase.amountUsd));
    setPurchasePrice(String(purchase.btcPrice));
    setPurchaseBtc(String(purchase.btcReceived));
    setPurchaseFees(String(purchase.feesUsd));
    setPurchaseTxid(purchase.transactionId);
    setPurchaseSource(purchase.source);
    setPurchaseNotes(purchase.notes);
    setPurchasePlanId(purchase.planId ?? '');
    setPurchaseWalletId(purchase.isInWallet ? purchase.depositedToWalletId ?? '' : '');
    setPurchaseWalletTransferDate(purchase.walletTransferDate ?? todayInputValue());
    setIsBtcManual(true);
    setTimeout(() => {
      purchaseFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const deletePurchase = async (purchase: DcaPurchase) => {
    clearMessages();
    if (!window.confirm('Delete this manual purchase record? This cannot be undone.')) return;
    setSaving(true);
    try {
      if (isAuthenticated) {
        await requestJson(`/api/dca/purchases?id=${encodeURIComponent(purchase.id)}`, { method: 'DELETE' });
      }
      setPurchases((current) => current.filter((item) => item.id !== purchase.id));
      if (editingPurchaseId === purchase.id) resetPurchaseForm();
      setNotice('Purchase record deleted.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to delete this purchase.');
    } finally {
      setSaving(false);
    }
  };

  const exportPurchases = () => {
    const rows = [
      ['Date', 'Portfolio', 'Amount USD', 'BTC price USD', 'BTC received', 'Fees USD', 'Transaction ID', 'Source', 'Notes'],
      ...purchases.map((item) => [
        item.purchaseDate,
        portfolioLabel(item.planId),
        item.amountUsd,
        item.btcPrice,
        item.btcReceived,
        item.feesUsd,
        item.transactionId,
        item.source,
        item.notes,
      ]),
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'pba-dca-purchases.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const applyBulkSource = async () => {
    if (!selectedPurchaseIds.size) return;
    clearMessages();
    setSaving(true);
    try {
      let updatedRecords: DcaPurchase[];
      if (isAuthenticated) {
        const data = await requestJson('/api/dca/purchases', {
          method: 'PATCH',
          body: JSON.stringify({ ids: [...selectedPurchaseIds], source: bulkSource }),
        });
        if (!Array.isArray(data.purchases)) throw new Error('The updated purchases could not be confirmed.');
        updatedRecords = data.purchases
          .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
          .map(readPurchase);
        if (updatedRecords.length !== selectedPurchaseIds.size) {
          throw new Error('The selected purchases could not all be confirmed.');
        }
      } else {
        updatedRecords = purchases
          .filter((purchase) => selectedPurchaseIds.has(purchase.id))
          .map((purchase) => ({ ...purchase, source: bulkSource }));
      }
      const updateMap = new Map(updatedRecords.map((purchase) => [purchase.id, purchase]));
      setPurchases((current) => current.map((purchase) => updateMap.get(purchase.id) ?? purchase));
      setSelectedPurchaseIds(new Set());
      setNotice(`${updatedRecords.length} purchase${updatedRecords.length === 1 ? '' : 's'} updated.`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to update selected purchases.');
    } finally {
      setSaving(false);
    }
  };

  const importPurchases = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    clearMessages();
    setCsvPreview([]);
    setCsvPreviewPlanId('');
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('CSV files must be 5 MB or smaller.');
      const text = await file.text();
      const parseRows = (csv: string) => {
        const rows: string[][] = [];
        let row: string[] = [];
        let value = '';
        let quoted = false;
        for (let index = 0; index < csv.length; index += 1) {
          const char = csv[index];
          if (char === '"') {
            if (quoted && csv[index + 1] === '"') {
              value += '"';
              index += 1;
            } else {
              quoted = !quoted;
            }
          } else if (char === ',' && !quoted) {
            row.push(value);
            value = '';
          } else if ((char === '\n' || char === '\r') && !quoted) {
            if (char === '\r' && csv[index + 1] === '\n') index += 1;
            row.push(value);
            if (row.some((cell) => cell.trim())) rows.push(row);
            row = [];
            value = '';
          } else {
            value += char;
          }
        }
        if (quoted) throw new Error('The CSV contains an unclosed quoted field.');
        row.push(value);
        if (row.some((cell) => cell.trim())) rows.push(row);
        return rows;
      };
      const rows = parseRows(text);
      if (rows.length < 2) throw new Error('The CSV must contain a header and at least one purchase.');
      const header = rows[0].map((item) => item.trim().toLowerCase());
      const indexOf = (name: string) => header.findIndex((item) => item.includes(name));
      const dateIndex = indexOf('date');
      const amountIndex = indexOf('amount usd');
      const priceIndex = indexOf('btc price');
      const btcIndex = indexOf('btc received');
      const feesIndex = indexOf('fees');
      const txidIndex = indexOf('transaction');
      const notesIndex = indexOf('notes');
      if ([dateIndex, amountIndex, priceIndex, btcIndex].includes(-1)) {
        throw new Error('Expected Date, Amount USD, BTC price USD, and BTC received columns.');
      }
      const imported: DcaPurchase[] = [];
      const importedTransactionIds = new Set<string>();
      const importedSignatures = new Set<string>();
      const parseAmount = (value: string | undefined) => Number((value ?? '').replace(/[$,\s]/g, ''));
      for (const cells of rows.slice(1)) {
        const purchaseDateValue = cells[dateIndex]?.trim();
        const amountUsdValue = parseAmount(cells[amountIndex]);
        const btcPriceValue = parseAmount(cells[priceIndex]);
        const btcReceivedValue = parseAmount(cells[btcIndex]);
        const feesUsdValue = feesIndex >= 0 ? parseAmount(cells[feesIndex] || '0') : 0;
        const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(purchaseDateValue) &&
          new Date(`${purchaseDateValue}T00:00:00.000Z`).toISOString().slice(0, 10) === purchaseDateValue;
        if (!isValidDate ||
          !Number.isFinite(amountUsdValue) || amountUsdValue <= 0 ||
          !Number.isFinite(btcPriceValue) || btcPriceValue <= 0 ||
          !Number.isFinite(btcReceivedValue) || btcReceivedValue <= 0 ||
          !Number.isFinite(feesUsdValue) || feesUsdValue < 0) continue;
        const duplicate = purchases.find((item) =>
          item.purchaseDate === purchaseDateValue &&
          item.amountUsd === amountUsdValue &&
          item.btcReceived === btcReceivedValue
        );
        const txid = txidIndex >= 0 ? cells[txidIndex]?.trim() ?? '' : '';
        const duplicateTxid = txid
          ? purchases.find((item) => item.transactionId.toLowerCase() === txid.toLowerCase())
          : undefined;
        const signature = `${purchaseDateValue}|${amountUsdValue}|${btcReceivedValue}`;
        if (duplicate || duplicateTxid ||
          (txid && importedTransactionIds.has(txid.toLowerCase())) ||
          importedSignatures.has(signature)) continue;
        if (txid) importedTransactionIds.add(txid.toLowerCase());
        importedSignatures.add(signature);
        imported.push({
          id: crypto.randomUUID(),
          planId: null,
          purchaseDate: purchaseDateValue,
          amountUsd: amountUsdValue,
          btcPrice: btcPriceValue,
          btcReceived: btcReceivedValue,
          feesUsd: feesUsdValue,
          transactionId: txid,
          source: 'csv_import',
          notes: notesIndex >= 0 ? cells[notesIndex]?.trim() ?? '' : '',
          depositedToWalletId: null,
          isInWallet: false,
          walletTransferDate: null,
        });
      }
      if (imported.length > 500) throw new Error('Import up to 500 records at a time.');
      if (!imported.length) throw new Error('No new valid purchase records were found.');
      setCsvPreview(imported);
      setNotice(`${imported.length} purchase record${imported.length === 1 ? '' : 's'} ready to import.`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to import the CSV.');
    }
  };

  const confirmCsvImport = async () => {
    if (!csvPreview.length) return;
    clearMessages();
    setSaving(true);
    try {
      const purchasesToImport = csvPreview.map((purchase) => ({
        ...purchase,
        planId: csvPreviewPlanId || null,
      }));
      let saved: DcaPurchase[];
      if (isAuthenticated) {
        const data = await requestJson('/api/dca/purchases', {
          method: 'POST',
          body: JSON.stringify({ purchases: purchasesToImport }),
        });
        if (!Array.isArray(data.purchases)) throw new Error('The imported purchases could not be confirmed.');
        saved = data.purchases
          .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
          .map(readPurchase);
        if (saved.length !== purchasesToImport.length) {
          throw new Error('The imported purchases could not be confirmed.');
        }
      } else {
        saved = purchasesToImport;
      }
      setPurchases((current) => [...saved, ...current]);
      setCsvPreview([]);
      setCsvPreviewPlanId('');
      setNotice(`${saved.length} purchase record${saved.length === 1 ? '' : 's'} imported.`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to import the CSV.');
    } finally {
      setSaving(false);
    }
  };

  const displayMarket = marketCurrency === 'usd'
    ? market
    : marketDisplay?.currency === marketCurrency
      ? marketDisplay
      : null;
  const marketCapHistory = displayMarket?.marketCapHistory ?? [];
  const marketHistorySpan = marketCapHistory.length > 1
    ? marketCapHistory[marketCapHistory.length - 1].timestamp - marketCapHistory[0].timestamp
    : 0;
  const marketHistoryTicks = getMarketHistoryAxisTicks(marketCapHistory);
  const circulatingSupply = displayMarket?.circulatingSupply;
  const maxSupply = displayMarket?.maxSupply;
  const remainingSupply = circulatingSupply != null && maxSupply != null
    ? Math.max(0, maxSupply - circulatingSupply)
    : null;
  const supplyIssuedPercent = circulatingSupply != null && maxSupply != null && maxSupply > 0
    ? (circulatingSupply / maxSupply) * 100
    : null;
  const marketCandles = useMemo(() => {
    if (!displayMarket) return [];
    let candles: MarketCandle[];
    if (marketDays === 'custom') {
      const start = Date.parse(`${customMarketStart}T00:00:00.000Z`);
      const end = Date.parse(`${customMarketEnd}T23:59:59.999Z`);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return [];
      candles = displayMarket.candles.filter(
        (candle) => candle.timestamp >= start && candle.timestamp <= end,
      );
    } else {
      const start = Date.now() - Number(marketDays) * 24 * 60 * 60 * 1000;
      candles = marketDays === 'max'
        ? displayMarket.candles
        : displayMarket.candles.filter((candle) => candle.timestamp >= start);
    }
    return synchronizeActiveCandle(
      candles,
      displayMarket.currentPrice,
      Date.parse(displayMarket.lastUpdated),
    );
  }, [customMarketEnd, customMarketStart, displayMarket, marketDays]);

  // --- Wallet callbacks (additive — DCA records unaffected) ---
  const handleWalletConnected = useCallback((
    wallet: WalletRecord,
    transactions: WalletTxRecord[],
    snapshots: WalletSnapshotRecord[],
  ) => {
    setWalletError('');
    setWallets((prev) => [wallet, ...prev.filter((w) => w.id !== wallet.id)]);
    setWalletTxs((prev) => {
      const existing = prev.filter((tx) => tx.wallet_id !== wallet.id);
      return [...transactions, ...existing];
    });
    setWalletSnapshots((prev) => [
      ...prev.filter((snapshot) => snapshot.wallet_id !== wallet.id),
      ...snapshots,
    ]);
  }, []);

  const handleWalletRemoved = useCallback((walletId: string) => {
    setWallets((prev) => prev.filter((w) => w.id !== walletId));
    setWalletTxs((prev) => prev.filter((tx) => tx.wallet_id !== walletId));
    setWalletSnapshots((prev) => prev.filter((snapshot) => snapshot.wallet_id !== walletId));
    setPurchases((prev) => prev.map((purchase) => purchase.depositedToWalletId === walletId
      ? { ...purchase, depositedToWalletId: null, isInWallet: false, walletTransferDate: null }
      : purchase));
  }, []);

  const handleWalletsRefreshed = useCallback((
    updatedWallets: WalletRecord[],
    transactions: WalletTxRecord[],
    snapshots: WalletSnapshotRecord[],
  ) => {
    setWallets((prev) => {
      const updated = new Map(updatedWallets.map((w) => [w.id, w]));
      return prev.map((w) => updated.get(w.id) ?? w);
    });
    setWalletTxs(transactions);
    setWalletSnapshots(snapshots);
  }, []);

  useEffect(() => {
    if (!isAuthenticated || wallets.length === 0) return;

    let active = true;
    let syncing = false;
    const synchronize = async () => {
      if (syncing || document.visibilityState !== 'visible') return;
      syncing = true;
      try {
        const response = await fetch('/api/dca/wallets/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({}),
        });
        const data = await response.json() as {
          error?: string;
          message?: string;
          syncedCount?: number;
          updatedWallets?: WalletRecord[];
          transactions?: WalletTxRecord[];
          snapshots?: WalletSnapshotRecord[];
        };
        if (!response.ok) throw new Error(data.error || 'Automatic wallet refresh failed.');
        if (!active) return;
        handleWalletsRefreshed(data.updatedWallets ?? [], data.transactions ?? [], data.snapshots ?? []);
        setWalletError(
          typeof data.syncedCount === 'number' && data.syncedCount < wallets.length
            ? data.message || 'Some connected wallets could not be refreshed.'
            : '',
        );
      } catch (error) {
        if (active) {
          setWalletError(error instanceof Error ? error.message : 'Automatic wallet refresh failed.');
        }
      } finally {
        syncing = false;
      }
    };

    const timer = window.setInterval(() => void synchronize(), 5 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [handleWalletsRefreshed, isAuthenticated, wallets.length]);

  const setSectionAndScroll = (next: Section) => {
    clearMessages();
    const signInRequired = next === 'planner' || next === 'dashboard';
    if (signInRequired && authLoading) return;
    if (signInRequired && !isAuthenticated) {
      setSignInModalOpen(true);
      return;
    }
    setSection(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!authLoading && !isAuthenticated && (section === 'planner' || section === 'dashboard')) {
      setSection('overview');
    }
  }, [authLoading, isAuthenticated, section]);

  return (
    <main className="relative min-h-screen w-full bg-[#FFFFFF] text-zinc-900">
      {/* Subtle Bitcoin illustration watermark adapted to clean white theme */}
      <div
        className="pointer-events-none absolute inset-0 bg-[url('/images/bitcoin-bg.jpg')] bg-cover bg-center bg-fixed opacity-[0.035] mix-blend-multiply"
        aria-hidden="true"
      />
      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-3 pb-16 pt-6 sm:px-5 lg:px-8 lg:pt-10">
      <header className="mb-6 flex flex-col gap-5 lg:mb-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-[#f97602]">
            <Coins className="h-4 w-4" aria-hidden="true" />
            {t.hero.badge}
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl lg:text-5xl">
            {t.hero.title_start} <span className="text-[#f97602]">{t.hero.title_highlight}</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600 sm:text-base">
            {t.hero.subtitle}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2">
            <NotificationBell onOpenSettings={() => setSmartAlertsOpen(true)} />
            <button
              type="button"
              onClick={() => setSmartAlertsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 shadow-2xs transition cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5 text-[#f97602]" />
              Smart Alerts
            </button>
          </div>
          <div className="flex items-start gap-2 rounded-xl border border-cyan-200 bg-cyan-50/70 p-2.5 sm:p-3 text-xs leading-5 text-cyan-900 sm:max-w-sm">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700" aria-hidden="true" />
            <p>{t.hero.disclaimer}</p>
          </div>
        </div>
      </header>

      <nav aria-label="DCA sections" className="mb-6">
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100/80 p-1.5 shadow-xs sm:grid-cols-3 lg:flex lg:flex-wrap">
          {[
            { id: 'overview' as Section, label: t.nav.overview, icon: Gauge },
            { id: 'learn' as Section, label: t.nav.learn, icon: BookOpen },
            { id: 'planner' as Section, label: t.nav.planner, icon: CalendarDays },
            { id: 'simulator' as Section, label: t.nav.simulator, icon: Activity },
            { id: 'dashboard' as Section, label: t.nav.dashboard, icon: Wallet },
            { id: 'market' as Section, label: t.nav.market, icon: Coins },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSectionAndScroll(id)}
              disabled={authLoading && (id === 'planner' || id === 'dashboard')}
              aria-current={section === id ? 'page' : undefined}
              aria-label={
                (id === 'planner' || id === 'dashboard') && !isAuthenticated
                  ? `${label} (${t.nav.sign_in_required})`
                  : undefined
              }
              className={`inline-flex min-h-11 min-w-0 w-full items-center justify-center gap-2 rounded-xl px-2.5 text-center text-xs font-semibold transition active:scale-[0.98] sm:text-sm lg:w-auto lg:px-3.5 ${
                section === id
                  ? 'bg-[#f97602] text-white shadow-xs'
                  : 'text-zinc-600 hover:bg-white hover:text-zinc-900'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
              {(id === 'planner' || id === 'dashboard') && !isAuthenticated && (
                <LockKeyhole className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
      </nav>

      {errorMessage && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {errorMessage}
        </div>
      )}
      {notice && (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          {notice}
        </div>
      )}
      {!authLoading && !isAuthenticated && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-200 bg-orange-50/70 p-3.5 text-sm text-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f97602] text-white shrink-0">
              <Key className="h-4 w-4" />
            </div>
            <div>
              <p className="font-semibold text-zinc-900">{t.auth.private_key_account}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSignInModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#f97602] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#d46200] transition cursor-pointer"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {t.auth.access_dca_account}
          </button>
        </div>
      )}
      {!authLoading && isAuthenticated && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/80 px-3.5 py-2.5 text-xs text-zinc-700">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
            {isCryptoUser ? (
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-zinc-800">{t.auth.authenticated_via_key}</span>
                <span className="font-mono bg-white px-2 py-0.5 rounded border border-zinc-200 text-zinc-900">{cryptoAccountId}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (cryptoAccountId) {
                      navigator.clipboard.writeText(cryptoAccountId);
                      setCopiedAccountKey(true);
                      setTimeout(() => setCopiedAccountKey(false), 2000);
                    }
                  }}
                  className="text-[#f97602] hover:underline cursor-pointer"
                >
                  {copiedAccountKey ? t.auth.copied : t.auth.copy_id}
                </button>
              </span>
            ) : (
              <span className="flex flex-wrap items-center gap-1.5">
                <span>{t.auth.signed_in_as} <strong className="text-zinc-900">{profile?.email || sessionEmail}</strong></span>
                <button
                  type="button"
                  onClick={() => setLinkKeyModalOpen(true)}
                  className="ml-2 font-medium text-[#f97602] underline decoration-orange-300 hover:text-[#d46200] cursor-pointer"
                >
                  {t.auth.link_private_key}
                </button>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="font-medium text-zinc-500 hover:text-zinc-900 transition flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t.auth.sign_out}
          </button>
        </div>
      )}

      {section === 'overview' && (
        <div className="space-y-5">
          {marketError && <MarketError message={marketError} onRetry={() => void loadMarket(marketDays)} />}
          <div className="grid gap-5 xl:grid-cols-[1.35fr_0.65fr]">
            <Panel className="border-zinc-200 bg-white">
              <div className="relative">
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-[#f97602]">
                  {t.overview.tagline}
                </p>
                <h2 className="max-w-2xl text-2xl font-bold leading-tight text-zinc-900 sm:text-3xl">
                  {t.overview.heading}
                </h2>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-600">
                  {t.overview.body}
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <PrimaryButton onClick={() => setSectionAndScroll('learn')}>
                    {t.overview.btn_learn} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </PrimaryButton>
                  <button
                    type="button"
                    onClick={() => setSectionAndScroll('simulator')}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-bold text-zinc-800 shadow-xs transition hover:bg-zinc-50 active:scale-[0.98]"
                  >
                    {t.overview.btn_simulator}
                  </button>
                </div>
              </div>
            </Panel>
            <MarketSnapshot
              market={market}
              loading={marketLoading}
              error={marketError}
              onRetry={() => void loadMarket(marketDays)}
              onOpen={() => setSectionAndScroll('market')}
            />
          </div>

          <Panel className="border-orange-200 bg-gradient-to-r from-orange-50 to-white">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f97602] text-white shadow-sm">
                  <CalendarDays className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#f97602]">{t.dca_updates.next_action}</p>
                  <h3 className="mt-1 text-lg font-bold text-zinc-900">{nextAction.title}</h3>
                  <p className="mt-1 text-sm text-zinc-600">{nextAction.detail}</p>
                </div>
              </div>
              <PrimaryButton onClick={() => {
                if (nextAction.targetPlanId) {
                  setPurchasePlanId(nextAction.targetPlanId);
                  setSectionAndScroll('dashboard');
                  setTimeout(() => purchaseFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
                } else {
                  setSectionAndScroll('planner');
                }
              }}>
                {nextAction.action} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </PrimaryButton>
            </div>
          </Panel>

          <Panel>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold text-zinc-900">{t.dca_updates.setup_progress}</h3>
              <span className="text-xs font-semibold text-zinc-500">{plans.length + (purchases.length > 0 ? 1 : 0) + (wallets.length > 0 ? 1 : 0)}/3</span>
            </div>
            <div className="grid gap-2 md:grid-cols-3">
              {[
                {
                  complete: plans.length > 0,
                  label: t.dca_updates.setup_create_plan,
                  target: plans.length ? 'planner' : 'planner',
                },
                {
                  complete: purchases.length > 0,
                  label: t.dca_updates.setup_record_purchase,
                  target: 'dashboard',
                },
                {
                  complete: wallets.length > 0,
                  label: t.dca_updates.setup_connect_wallet,
                  target: 'dashboard',
                },
              ].map((step) => (
                <button
                  key={step.label}
                  type="button"
                  onClick={() => {
                    if (step.label === t.dca_updates.setup_connect_wallet) setConnectWalletOpen(true);
                    else setSectionAndScroll(step.target as Section);
                  }}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 text-left text-sm font-semibold text-zinc-700 hover:border-orange-300 hover:bg-orange-50/50"
                >
                  {step.complete
                    ? <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    : <CircleAlert className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />}
                  {step.label}
                </button>
              ))}
            </div>
          </Panel>

          <div className="grid gap-4 md:grid-cols-3">
            <InfoCard
              number="01"
              title={t.overview.card_01_title}
              description={t.overview.card_01_text}
              action={t.overview.card_01_action}
              onClick={() => setSectionAndScroll('learn')}
            />
            <InfoCard
              number="02"
              title={t.overview.card_02_title}
              description={t.overview.card_02_text}
              action={t.overview.card_02_action}
              onClick={() => setSectionAndScroll('planner')}
            />
            <InfoCard
              number="03"
              title={t.overview.card_03_title}
              description={t.overview.card_03_text}
              action={t.overview.card_03_action}
              onClick={() => setSectionAndScroll('dashboard')}
            />
          </div>
        </div>
      )}

      {section === 'learn' && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <Panel>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#f97602]">{t.learn.badge}</p>
            <h2 className="mt-2 text-2xl font-bold text-zinc-900">{t.learn.heading}</h2>
            <div className="mt-5 divide-y divide-zinc-200">
              {(t.learn.lessons || lessons).map((lesson, index) => (
                <details key={index} className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center gap-3 text-left font-semibold text-zinc-900 marker:hidden">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-100 text-sm font-bold text-[#f97602]">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="flex-1">{lesson.title}</span>
                    <span className="text-zinc-400 font-bold text-lg transition group-open:rotate-45" aria-hidden="true">+</span>
                  </summary>
                  <p className="ml-11 mt-3 max-w-3xl text-sm leading-6 text-zinc-600">{lesson.body}</p>
                </details>
              ))}
            </div>
          </Panel>
          <div className="space-y-4">
            <Panel>
              <BookOpen className="h-5 w-5 text-[#f97602]" aria-hidden="true" />
              <h3 className="mt-3 font-semibold text-zinc-900">{t.learn.knowledge_check_title}</h3>
              <p className="mt-2 text-sm leading-6 text-zinc-600">
                {t.learn.knowledge_check_question}
              </p>
              <details className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                <summary className="cursor-pointer text-sm font-semibold text-[#f97602]">{t.learn.knowledge_check_show}</summary>
                <p className="mt-2 text-sm leading-6 text-zinc-600">
                  {t.learn.knowledge_check_answer}
                </p>
              </details>
            </Panel>
            <Panel className="border-red-200 bg-red-50/50">
              <CircleAlert className="h-5 w-5 text-red-600" aria-hidden="true" />
              <h3 className="mt-3 font-semibold text-zinc-900">{t.learn.risk_title}</h3>
              <p className="mt-2 text-sm leading-6 text-zinc-600">
                {t.learn.risk_body}
              </p>
            </Panel>
            <PrimaryButton onClick={() => setSectionAndScroll('planner')}>
              {t.learn.btn_try_planner} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PrimaryButton>
          </div>
        </div>
      )}

      {section === 'planner' && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
          <Panel>
            <div className="mb-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#f97602]">{t.planner.badge}</p>
              <h2 className="mt-2 text-2xl font-bold text-zinc-900">{editingPlanId ? t.planner.heading_edit : t.planner.heading_new}</h2>
            </div>
            <form onSubmit={handleSavePlan} className="grid gap-4 sm:grid-cols-2">
              <Field label={t.planner.field_plan_name}>
                <input className={inputClass} value={planName} onChange={(event) => setPlanName(event.target.value)} maxLength={100} required placeholder={t.planner.field_plan_name_placeholder} />
              </Field>
              <Field label={t.planner.field_contribution}>
                <input className={inputClass} type="number" min="0.01" step="0.01" value={planContribution} onChange={(event) => setPlanContribution(event.target.value)} required />
              </Field>
              <Field label={t.planner.field_frequency}>
                <select className={inputClass} value={planFrequency} onChange={(event) => setPlanFrequency(event.target.value as DcaFrequency)}>
                  <option value="daily">{t.planner.freq_daily}</option>
                  <option value="weekly">{t.planner.freq_weekly}</option>
                  <option value="biweekly">{t.planner.freq_biweekly}</option>
                  <option value="monthly">{t.planner.freq_monthly}</option>
                </select>
              </Field>
              <Field label={t.planner.field_fee}>
                <input className={inputClass} type="number" min="0" max="100" step="0.01" value={planFee} onChange={(event) => setPlanFee(event.target.value)} />
              </Field>
              <Field label={t.planner.field_start_date}>
                <input className={inputClass} type="date" value={planStartDate} onChange={(event) => setPlanStartDate(event.target.value)} required />
              </Field>
              <Field label={t.planner.field_end_date}>
                <input className={inputClass} type="date" min={planStartDate} value={planEndDate} onChange={(event) => setPlanEndDate(event.target.value)} required />
              </Field>
              <Field label={t.planner.field_initial}>
                <input className={inputClass} type="number" min="0" step="0.01" value={planInitial} onChange={(event) => setPlanInitial(event.target.value)} />
              </Field>
              <Field label={t.dca_updates.goal_target_btc}>
                <input
                  className={inputClass}
                  type="number"
                  min="0.00000001"
                  step="0.00000001"
                  value={planTargetBtc}
                  onChange={(event) => setPlanTargetBtc(event.target.value)}
                  placeholder="e.g. 0.10"
                />
              </Field>
              <Field label={t.dca_updates.goal_target_date}>
                <input
                  className={inputClass}
                  type="date"
                  min={planStartDate}
                  value={planTargetDate}
                  onChange={(event) => setPlanTargetDate(event.target.value)}
                />
              </Field>
              <Field label={t.planner.field_notes}>
                <input className={inputClass} maxLength={2000} value={planNotes} onChange={(event) => setPlanNotes(event.target.value)} placeholder={t.planner.field_notes_placeholder} />
              </Field>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <PrimaryButton type="submit" disabled={saving}>
                  {saving ? t.planner.btn_saving : editingPlanId ? <><Check className="h-4 w-4" /> {t.planner.btn_update}</> : <><Plus className="h-4 w-4" /> {t.planner.btn_save}</>}
                </PrimaryButton>
                {editingPlanId && (
                  <button type="button" className="min-h-11 rounded-xl border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 shadow-xs" onClick={() => { setEditingPlanId(null); setPlanName(''); }}>
                    {t.planner.btn_cancel_edit}
                  </button>
                )}
              </div>
            </form>
          </Panel>

          <div className="space-y-5">
            <Panel>
              <h3 className="font-semibold text-zinc-900">{t.planner.estimate_title}</h3>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Metric label={t.planner.estimate_scheduled} value={String(planSchedule.length + (planInitialAmount > 0 ? 1 : 0))} />
                <Metric label={t.planner.estimate_contributions} value={formatCurrency(plannedContributions)} />
                <Metric label={t.planner.estimate_fees} value={formatCurrency(plannedFees)} />
                <Metric label={t.planner.estimate_btc} value={estimatedBtc === null ? t.planner.estimate_btc_unavailable : formatBtc(estimatedBtc)} />
                {planTargetBtcNumber && (
                  <>
                    <Metric label={t.dca_updates.target_remaining} value={formatBtc(remainingTargetBtc ?? 0)} />
                    <Metric
                      label={planTargetDate ? t.dca_updates.estimated_contribution : t.dca_updates.target_progress}
                      value={
                        planTargetDate
                          ? daysToTarget !== null && daysToTarget < 0
                            ? t.dca_updates.target_date_passed
                            : market?.currentPrice && remainingTargetBtc !== null && scheduledGoalPurchases > 0
                              ? formatCurrency((remainingTargetBtc * market.currentPrice) / scheduledGoalPurchases)
                              : t.planner.estimate_btc_unavailable
                          : `${planTargetBtcNumber > 0 ? Math.min(100, (accumulatedBtc / planTargetBtcNumber) * 100).toFixed(1) : '0'}%`
                      }
                    />
                  </>
                )}
              </div>
            </Panel>

            <Panel>
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-zinc-900">{t.planner.saved_plans_title}</h3>
                  <p className="mt-1 text-xs text-zinc-500">{plans.length} {t.planner.saved_plans_title}</p>
                </div>
                <CalendarDays className="h-5 w-5 text-[#f97602]" aria-hidden="true" />
              </div>
              {plans.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/50 p-4 text-sm text-zinc-500">{t.planner.saved_plans_empty}</p>
              ) : (
                <div className="space-y-3">
                  {plans.map((plan) => (
                    <article key={plan.id} className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h4 className="break-words font-semibold text-zinc-900">{plan.name}</h4>
                          <p className="mt-1 text-sm text-zinc-600">
                            {formatCurrency(plan.contributionAmount)} · {plan.frequency} · {formatDate(plan.startDate)} – {formatDate(plan.endDate)}
                          </p>
                          <p className="mt-1 text-xs capitalize text-zinc-500">
                            {plan.status}{plan.status === 'active' && ` · ${t.planner.plan_next_date} ${todayInputValue() <= plan.endDate ? getNextPurchaseDate(plan.startDate, plan.frequency) ?? t.planner.plan_not_scheduled : t.planner.plan_not_scheduled}`}
                          </p>
                          {plan.targetBtc && (
                            <p className="mt-1 text-xs font-semibold text-zinc-600">
                              {t.dca_updates.goal_target_btc}: {formatBtc(plan.targetBtc)} · {
                                t.dca_updates.goal_percent.replace(
                                  '{n}',
                                  Math.min(
                                    100,
                                    (purchases
                                      .filter((purchase) => purchase.planId === plan.id)
                                      .reduce((sum, purchase) => sum + purchase.btcReceived, 0) / plan.targetBtc) * 100,
                                  ).toFixed(1),
                                )
                              }
                              {plan.targetDate ? ` · ${formatDate(plan.targetDate)}` : ''}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <IconButton label={t.planner.plan_edit_label} onClick={() => beginPlanEdit(plan)}><Pencil /></IconButton>
                          {plan.status === 'active'
                            ? <IconButton label={t.planner.plan_pause_label} onClick={() => void changePlanStatus(plan, 'paused')}><Clock3 /></IconButton>
                            : plan.status === 'paused'
                              ? <IconButton label={t.planner.plan_resume_label} onClick={() => void changePlanStatus(plan, 'active')}><Play /></IconButton>
                              : <IconButton label={t.planner.plan_restore_label} onClick={() => void changePlanStatus(plan, 'active')}><RefreshCw /></IconButton>}
                          {plan.status !== 'archived' && <IconButton label={t.planner.plan_archive_label} onClick={() => void changePlanStatus(plan, 'archived')}><Archive /></IconButton>}
                          <IconButton label={t.planner.plan_delete_label} onClick={() => void deletePlan(plan)}><Trash2 /></IconButton>
                        </div>
                      </div>
                      {plan.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-500">{plan.notes}</p>}
                    </article>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}

      {section === 'simulator' && (
        <div className="space-y-5">
          <Panel>
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#f97602]">{t.simulator.badge}</p>
                <h2 className="mt-2 text-2xl font-bold text-zinc-900">{t.simulator.heading}</h2>
              </div>
              <button
                type="button"
                onClick={() => void loadHistoricalPrices()}
                disabled={historicalPriceLoading}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-700 shadow-xs hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" /> {historicalPriceLoading ? t.simulator.btn_loading : t.simulator.btn_reload}
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label={t.simulator.field_contribution}>
                <input className={inputClass} type="number" min="0.01" step="0.01" value={simContribution} onChange={(event) => setSimContribution(event.target.value)} />
              </Field>
              <Field label={t.simulator.field_frequency}>
                <select className={inputClass} value={simFrequency} onChange={(event) => setSimFrequency(event.target.value as DcaFrequency)}>
                  <option value="daily">{t.planner.freq_daily}</option>
                  <option value="weekly">{t.planner.freq_weekly}</option>
                  <option value="biweekly">{t.planner.freq_biweekly}</option>
                  <option value="monthly">{t.planner.freq_monthly}</option>
                </select>
              </Field>
              <Field label={t.simulator.field_fee}>
                <input className={inputClass} type="number" min="0" max="100" step="0.01" value={simFee} onChange={(event) => setSimFee(event.target.value)} />
              </Field>
              <Field label={t.simulator.field_start_date} hint={historicalPrices[0] ? `From ${formatDate(new Date(historicalPrices[0].timestamp).toISOString().slice(0, 10))}` : 'From Jan 1, 2020.'}>
                <input className={inputClass} type="date" min={SIMULATION_START_DATE} max={todayInputValue()} value={simStartDate} onChange={(event) => setSimStartDate(event.target.value)} />
              </Field>
              <Field label={t.simulator.field_end_date}>
                <input className={inputClass} type="date" min={simStartDate} max={todayInputValue()} value={simEndDate} onChange={(event) => setSimEndDate(event.target.value)} />
              </Field>
              <Field label={t.simulator.field_initial}>
                <input className={inputClass} type="number" min="0" step="0.01" value={simInitial} onChange={(event) => setSimInitial(event.target.value)} />
              </Field>
            </div>
          </Panel>

          {historicalPriceError ? <MarketError message={historicalPriceError} onRetry={() => void loadHistoricalPrices()} /> : null}
          {historicalPriceLoading && <LoadingPanel text={t.common.loading_history} />}
          {!historicalPriceLoading && !historicalPriceError && simulation && (
            <>
              {simulation.purchases.length === 0 ? (
                <Panel><p className="text-sm text-zinc-600">{t.simulator.no_prices}</p></Panel>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <MetricPanel label={t.simulator.metric_contributions} value={formatCurrency(simulation.totalContributions)} />
                    <MetricPanel label={t.simulator.metric_btc} value={formatBtc(simulation.totalBtc)} />
                    <MetricPanel label={t.simulator.metric_avg_price} value={formatCurrency(simulation.averagePrice)} />
                    <MetricPanel label={t.simulator.metric_value} value={formatCurrency(simulation.portfolioValue)} detail={`${simulation.profitLoss >= 0 ? '+' : ''}${formatCurrency(simulation.profitLoss)} ${t.simulator.metric_value_detail}`} />
                  </div>
                  {lumpSumSimulation && (
                    <Panel>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#f97602]">{t.dca_updates.dca_vs_lump_sum}</p>
                          <h3 className="mt-1 text-base font-bold text-zinc-900">{t.dca_updates.historical_comparison}</h3>
                        </div>
                        <span className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-semibold text-zinc-600">
                          {t.dca_updates.illustrative_only}
                        </span>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        <MetricPanel label={t.dca_updates.dca_value} value={formatCurrency(simulation.portfolioValue)} detail={formatBtc(simulation.totalBtc)} />
                        <MetricPanel label={t.dca_updates.lump_sum_value} value={formatCurrency(lumpSumSimulation.portfolioValue)} detail={formatBtc(lumpSumSimulation.totalBtc)} />
                        <MetricPanel
                          label={t.dca_updates.difference}
                          value={formatCurrency(simulation.portfolioValue - lumpSumSimulation.portfolioValue)}
                          detail={simulation.portfolioValue >= lumpSumSimulation.portfolioValue ? t.dca_updates.dca_ahead : t.dca_updates.lump_sum_ahead}
                        />
                      </div>
                    </Panel>
                  )}
                  <div className="grid gap-4 lg:grid-cols-2">
                    <Panel>
                      <h3 className="text-base font-bold text-zinc-900">{t.dca_updates.fee_sensitivity}</h3>
                      <div className="mt-3 grid gap-2">
                        {feeSensitivity.map(({ feePercent, result }) => (
                          <div key={feePercent} className="grid grid-cols-[80px_1fr_1fr] items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs">
                            <span className="font-bold text-zinc-700">{feePercent}%</span>
                            <span className="font-mono text-zinc-600">{formatBtc(result.totalBtc)}</span>
                            <span className="text-right font-bold text-zinc-900">{formatCurrency(result.portfolioValue)}</span>
                          </div>
                        ))}
                      </div>
                    </Panel>
                    <Panel>
                      <h3 className="text-base font-bold text-zinc-900">{t.dca_updates.frequency_sensitivity}</h3>
                      <div className="mt-3 grid gap-2">
                        {frequencySensitivity.map(({ frequency, result }) => (
                          <div key={frequency} className="grid grid-cols-[90px_1fr_1fr] items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs">
                            <span className="font-bold text-zinc-700">
                              {frequency === 'daily' ? t.planner.freq_daily :
                                frequency === 'weekly' ? t.planner.freq_weekly :
                                frequency === 'biweekly' ? t.planner.freq_biweekly : t.planner.freq_monthly}
                            </span>
                            <span className="font-mono text-zinc-600">{formatBtc(result.totalBtc)}</span>
                            <span className="text-right font-bold text-zinc-900">{formatCurrency(result.portfolioValue)}</span>
                          </div>
                        ))}
                      </div>
                    </Panel>
                  </div>
                  <Panel className="border-zinc-200 bg-white shadow-xs">
                    {/* Header with Title and Interactive Valuation Mode Toggle */}
                    <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-100 pb-4">
                      <div>
                        <h3 className="text-base sm:text-lg font-bold text-zinc-900">
                          {t.simulator.chart_title}
                        </h3>
                      </div>

                      {/* Valuation Switcher */}
                      <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 self-start sm:self-auto shrink-0 shadow-xs">
                        <button
                          type="button"
                          onClick={() => setValuationMode('historical')}
                          className={cn(
                            "rounded-lg px-3 py-1.5 text-xs font-semibold transition active:scale-95 touch-manipulation",
                            valuationMode === 'historical'
                              ? "bg-[#f97602] text-white shadow-xs"
                              : "text-zinc-600 hover:text-zinc-900 hover:bg-white"
                          )}
                        >
                          {t.simulator.mode_historical}
                        </button>
                        <button
                          type="button"
                          onClick={() => setValuationMode('endPrice')}
                          className={cn(
                            "rounded-lg px-3 py-1.5 text-xs font-semibold transition active:scale-95 touch-manipulation",
                            valuationMode === 'endPrice'
                              ? "bg-[#f97602] text-white shadow-xs"
                              : "text-zinc-600 hover:text-zinc-900 hover:bg-white"
                          )}
                        >
                          {t.simulator.mode_end.replace('{price}', formatCurrency(simulation.endPrice, 0))}
                        </button>
                      </div>
                    </div>

                    {/* Rich Interactive Legend and Metric Bar */}
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                        {/* Total Contributions */}
                        <div className="flex items-center gap-2">
                          <span className="flex h-3 w-4 items-center justify-center">
                            <span className="h-0.5 w-4 border-b-2 border-dashed border-zinc-500" />
                          </span>
                          <span className="text-zinc-500 font-medium">{t.simulator.legend_total_invested}</span>
                          <span className="font-bold text-zinc-800">{formatCurrency(simulation.totalContributions)}</span>
                        </div>

                        {/* Portfolio Value */}
                        <div className="flex items-center gap-2">
                          <span className="flex h-3 w-4 items-center justify-center">
                            <span className="h-1 w-4 rounded-full bg-[#f97602]" />
                          </span>
                          <span className="text-zinc-500 font-medium">{t.simulator.legend_portfolio_value}</span>
                          <span className="font-bold text-zinc-900">{formatCurrency(simulation.portfolioValue)}</span>
                        </div>

                        {/* Profit / Loss Badge */}
                        <div className="flex items-center gap-1.5">
                          <span className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                            simulation.profitLoss >= 0
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                              : "bg-red-100 text-red-800 border border-red-200"
                          )}>
                            {simulation.profitLoss >= 0 ? '+' : ''}
                            {simulation.totalContributions > 0 ? ((simulation.profitLoss / simulation.totalContributions) * 100).toFixed(1) : '0.0'}%
                            {' '}({simulation.profitLoss >= 0 ? '+' : ''}{formatCurrency(simulation.profitLoss)})
                          </span>
                        </div>
                      </div>

                      {/* Period Metadata */}
                      <div className="flex items-center gap-3 text-zinc-500 text-[11px]">
                        <span>{t.simulator.legend_fees} <strong className="text-zinc-700">{formatCurrency(simulation.totalFees)}</strong></span>
                        <span>·</span>
                        <span>{t.simulator.legend_end_price} <strong className="text-zinc-700">{formatCurrency(simulation.endPrice)}</strong></span>
                      </div>
                    </div>

                    {/* Graphical Chart with Gradient Fills and Clean Ticks */}
                    <div className="h-80 sm:h-96 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={simulation.purchases} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                          <defs>
                            <linearGradient id="dcaValueGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#f97602" stopOpacity={0.30} />
                              <stop offset="95%" stopColor="#f97602" stopOpacity={0.01} />
                            </linearGradient>
                            <linearGradient id="dcaContribGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#71717a" stopOpacity={0.12} />
                              <stop offset="95%" stopColor="#71717a" stopOpacity={0.01} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke="#f1f5f9" strokeDasharray="3 3" vertical={false} />
                          <XAxis
                            dataKey="date"
                            tick={{ fill: '#71717a', fontSize: 11 }}
                            minTickGap={40}
                            tickFormatter={formatChartDate}
                            axisLine={{ stroke: '#e4e4e7' }}
                            tickLine={{ stroke: '#e4e4e7' }}
                          />
                          <YAxis
                            tick={{ fill: '#71717a', fontSize: 11 }}
                            tickFormatter={formatYAxisCurrency}
                            width={56}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip content={<SimulationTooltip valuationMode={valuationMode} />} />
                          <Area
                            type="monotone"
                            dataKey="cumulativeContribution"
                            name="Total Invested"
                            stroke="#71717a"
                            strokeWidth={1.75}
                            strokeDasharray="4 4"
                            fill="url(#dcaContribGrad)"
                          />
                          <Area
                            type="monotone"
                            dataKey={valuationMode === 'historical' ? 'historicalValue' : 'portfolioValue'}
                            name="Portfolio Value"
                            stroke="#f97602"
                            strokeWidth={2.5}
                            fill="url(#dcaValueGrad)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>

                    {simulation.skippedPurchases > 0 && (
                      <p className="mt-3 flex items-start gap-2 text-sm text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200">
                        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        {t.simulator.skipped_purchases.replace('{n}', String(simulation.skippedPurchases)).replace('{s}', simulation.skippedPurchases === 1 ? '' : 's')}
                      </p>
                    )}
                  </Panel>
                  <Panel>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h3 className="font-semibold text-zinc-900">{t.simulator.schedule_title}</h3>
                      <p className="text-xs text-zinc-500">{t.simulator.schedule_matched.replace('{n}', String(simulation.purchases.length))}</p>
                    </div>
                    <div className="max-h-80 overflow-auto">
                      <table className="w-full min-w-[560px] text-left text-sm">
                        <thead className="sticky top-0 bg-zinc-100 text-xs uppercase text-zinc-600 border-b border-zinc-200">
                          <tr><th className="p-3">{t.simulator.table_date}</th><th className="p-3">{t.simulator.table_price}</th><th className="p-3">{t.simulator.table_contribution}</th><th className="p-3">{t.simulator.table_btc}</th><th className="p-3">{t.simulator.table_fees}</th></tr>
                        </thead>
                        <tbody>
                          {simulation.purchases.map((item, index) => (
                            <tr key={`${item.date}-${index}`} className="border-t border-zinc-200 text-zinc-800 hover:bg-zinc-50">
                              <td className="p-3">{formatDate(item.date)}</td><td className="p-3">{formatCurrency(item.price)}</td><td className="p-3">{formatCurrency(item.contribution)}</td><td className="p-3">{item.btc.toFixed(8)}</td><td className="p-3">{formatCurrency(item.fees)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Panel>
                </>
              )}
            </>
          )}
          {!historicalPriceLoading && !historicalPriceError && !simulation && (
            <Panel><p className="text-sm text-zinc-600">{t.simulator.no_simulation}</p></Panel>
          )}
        </div>
      )}

      {section === 'dashboard' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="mt-2 text-2xl font-bold text-zinc-900">{t.dashboard.heading}</h2>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <label className="flex min-h-11 items-center gap-2 rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-600">
                <span className="font-semibold">{t.dashboard.portfolio_label}</span>
                <select
                  className="max-w-48 bg-transparent font-semibold text-zinc-900 outline-none"
                  value={portfolioFilterId}
                  onChange={(event) => setPortfolioFilterId(event.target.value)}
                  aria-label="Filter portfolio records"
                >
                  <option value="all">{t.dashboard.all_portfolios}</option>
                  <option value="main">{t.dashboard.main_portfolio}</option>
                  {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                </select>
              </label>
              <button
                type="button"
                onClick={() => setConnectWalletOpen(true)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#f97602] bg-orange-50 px-4 text-sm font-semibold text-[#f97602] shadow-xs hover:bg-orange-100 transition-colors"
              >
                <Wallet className="h-4 w-4" aria-hidden="true" />
                {t.dashboard.btn_connect_wallet}
              </button>
              <button type="button" onClick={exportPurchases} disabled={!purchases.length} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-700 shadow-xs hover:bg-zinc-50 disabled:opacity-40">
                <Download className="h-4 w-4" aria-hidden="true" /> {t.dashboard.btn_export_csv}
              </button>
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-700 shadow-xs hover:bg-zinc-50">
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t.dca_updates.import_csv}
                <input type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => void importPurchases(event)} />
              </label>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <MetricPanel label={t.dashboard.metric_recorded_spending} value={formatCurrency(purchaseStats.totalSpent)} detail={t.dashboard.metric_recorded_spending_detail} />
            <MetricPanel label={t.dashboard.metric_manual_btc} value={satsOnly ? `${Math.round(purchaseStats.totalBtc * 100_000_000).toLocaleString()} sats` : formatBtc(purchaseStats.totalBtc)} />
            <MetricPanel label={t.dashboard.metric_current_value} value={market ? formatCurrency(purchaseStats.value) : 'Unavailable'} />
            <MetricPanel label={t.dashboard.metric_avg_cost} value={purchaseStats.averagePrice ? formatCurrency(purchaseStats.averagePrice) : '—'} />
            <MetricPanel label={t.dashboard.metric_difference} value={formatCurrency(purchaseStats.profitLoss)} detail={t.dashboard.metric_difference_detail.replace('{fees}', formatCurrency(purchaseStats.totalFees))} />
          </div>
          {csvPreview.length > 0 && (
            <Panel className="border-orange-200 bg-orange-50/40">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-zinc-900">{t.dca_updates.csv_preview_title}</h3>
                  <p className="mt-1 text-xs text-zinc-500">{t.dca_updates.records_ready.replace('{n}', String(csvPreview.length))}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    className="min-h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-700"
                    value={csvPreviewPlanId}
                    onChange={(event) => setCsvPreviewPlanId(event.target.value)}
                  >
                    <option value="">Main portfolio</option>
                    {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                  </select>
                  <button type="button" onClick={() => void confirmCsvImport()} disabled={saving} className="min-h-9 rounded-lg bg-[#f97602] px-3 text-xs font-bold text-white disabled:opacity-50">
                    {t.dca_updates.import_confirm.replace('{n}', String(csvPreview.length))}
                  </button>
                  <button type="button" onClick={() => setCsvPreview([])} className="min-h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-700">
                    {t.dca_updates.clear_selection}
                  </button>
                </div>
              </div>
              <div className="mt-3 max-h-40 space-y-2 overflow-y-auto">
                {csvPreview.map((purchase) => (
                  <div key={purchase.id} className="grid grid-cols-2 gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs sm:grid-cols-4">
                    <span>{formatDate(purchase.purchaseDate)}</span>
                    <span>{formatCurrency(purchase.amountUsd)}</span>
                    <span className="font-mono">{purchase.btcReceived.toFixed(8)} BTC</span>
                    <span className="text-zinc-500">{formatCurrency(purchase.btcPrice, 0)}</span>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {!market && <MarketError message={marketError || t.common.market_unavailable} onRetry={() => void loadMarket('180')} />}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-1 text-xs">
              <button type="button" onClick={() => setSatsOnly(false)} className={cn("rounded-md px-3 py-1.5 font-semibold", !satsOnly ? "bg-white text-zinc-900 shadow-xs" : "text-zinc-500")}>
                {t.dca_updates.show_btc}
              </button>
              <button type="button" onClick={() => setSatsOnly(true)} className={cn("rounded-md px-3 py-1.5 font-semibold", satsOnly ? "bg-white text-zinc-900 shadow-xs" : "text-zinc-500")}>
                {t.dca_updates.show_sats}
              </button>
            </div>
            {holdingsBySource.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-zinc-600">{t.dca_updates.holdings_by_source}</span>
                {holdingsBySource.map(({ source, btc }) => (
                  <span key={source} className="rounded-full border border-zinc-200 bg-white px-2.5 py-1 font-semibold text-zinc-700">
                    {purchaseSourceLabel(source)}: {satsOnly ? `${Math.round(btc * 100_000_000).toLocaleString()} sats` : formatBtc(btc)}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <Panel>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">{t.dca_updates.unrealized_gain_loss}</p>
              <p className={cn("mt-2 text-2xl font-black", purchaseStats.profitLoss >= 0 ? "text-emerald-600" : "text-red-600")}>
                {purchaseStats.profitLoss >= 0 ? '+' : ''}{formatCurrency(purchaseStats.profitLoss)}
              </p>
            </Panel>
            <Panel>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">{t.dca_updates.cost_basis_lots}</p>
              <div className="mt-2 max-h-28 space-y-1 overflow-y-auto">
                {[...portfolioPurchases]
                  .sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate))
                  .slice(-6)
                  .map((purchase) => (
                    <div key={purchase.id} className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-zinc-500">{formatDate(purchase.purchaseDate)}</span>
                      <span className="font-mono font-semibold text-zinc-800">
                        {satsOnly
                          ? `${Math.round(purchase.btcReceived * 100_000_000).toLocaleString()} sats`
                          : `${purchase.btcReceived.toFixed(8)} BTC`}
                      </span>
                      <span className="font-bold text-zinc-900">{formatCurrency((purchase.amountUsd + purchase.feesUsd) / purchase.btcReceived, 0)}/BTC</span>
                    </div>
                  ))}
              </div>
            </Panel>
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <div ref={purchaseFormRef} className="scroll-mt-6">
              <Panel className={cn("transition-all duration-300", editingPurchaseId && "ring-2 ring-[#f97602] border-[#f97602]/60 shadow-lg shadow-orange-500/10")}>
                <div className="mb-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {editingPurchaseId ? (
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-100 text-[#f97602]">
                          <Pencil className="h-4 w-4" />
                        </span>
                      ) : (
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600">
                          <Plus className="h-4 w-4" />
                        </span>
                      )}
                      <div>
                        <h3 className="font-semibold text-zinc-900">
                          {editingPurchaseId ? t.dashboard.form_edit_heading : t.dashboard.form_add_heading}
                        </h3>
                        {editingPurchaseId && (
                          <p className="text-xs text-[#f97602] font-medium">
                            {t.dashboard.form_updating_entry} {formatDate(purchaseDate)}
                          </p>
                        )}
                      </div>
                    </div>
                    {editingPurchaseId && (
                      <button
                        type="button"
                        onClick={resetPurchaseForm}
                        className="text-xs font-semibold text-zinc-500 hover:text-zinc-800 underline cursor-pointer"
                      >
                        {t.dashboard.form_cancel_edit}
                      </button>
                    )}
                  </div>
                </div>
                <form id="log-purchase-form" onSubmit={handleSavePurchase} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
                <Field
                  label={t.dashboard.form_add_to_portfolio}
                >
                  <select
                    className={inputClass}
                    value={purchasePlanId}
                    onChange={(event) => setPurchasePlanId(event.target.value)}
                  >
                    <option value="">{t.dashboard.main_portfolio}</option>
                    {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                  </select>
                </Field>
                <Field label={t.dashboard.form_purchase_date}>
                  <input className={inputClass} type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} required />
                </Field>
                <Field label={t.dashboard.form_amount_spent}>
                  <input className={inputClass} type="number" min="0.01" step="0.01" value={purchaseAmount} onChange={(event) => handleAmountChange(event.target.value)} placeholder="e.g. 100" required />
                </Field>
                <Field
                  label={t.dashboard.form_btc_price}
                  action={
                    market?.currentPrice ? (
                      <button
                        type="button"
                        onClick={handleUseCurrentSpotPrice}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#f97602] hover:underline cursor-pointer"
                        title={t.dashboard.form_use_spot.replace('{price}', formatCurrency(market.currentPrice, 0))}
                      >
                        <Coins className="h-3 w-3" />
                        {t.dashboard.form_use_spot.replace('{price}', formatCurrency(market.currentPrice, 0))}
                      </button>
                    ) : null
                  }
                >
                  <input className={inputClass} type="number" min="0.01" step="0.01" value={purchasePrice} onChange={(event) => handlePriceChange(event.target.value)} placeholder="e.g. 120000" required />
                </Field>
                <Field
                  label={t.dashboard.form_btc_received}
                  action={
                    calculatedBtcFromInputs ? (
                      <button
                        type="button"
                        onClick={handleApplyCalculatedBtc}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#f97602] hover:underline cursor-pointer"
                        title={t.dashboard.form_recalculate}
                      >
                        <Calculator className="h-3 w-3" />
                        {isBtcManual ? t.dashboard.form_recalculate : t.dashboard.form_auto_calculated}
                      </button>
                    ) : null
                  }
                  hint={
                    calculatedBtcFromInputs ? (
                      <div className="flex flex-col gap-0.5 text-[11px] text-zinc-500 mt-1">
                        <span className="font-mono text-zinc-700">
                          ${Number(purchaseAmount || 0).toLocaleString()} ÷ ${Number(purchasePrice || 0).toLocaleString()} = <strong className="text-[#f97602] font-bold">{calculatedBtcFromInputs} BTC</strong>
                        </span>
                        {isBtcManual && purchaseBtc !== calculatedBtcFromInputs && (
                          <span className="text-amber-600 font-medium">{t.dashboard.form_btc_hint_manual}</span>
                        )}
                      </div>
                    ) : undefined
                  }
                >
                  <input className={inputClass} type="number" min="0.00000001" step="0.00000001" value={purchaseBtc} onChange={(event) => handleBtcChange(event.target.value)} placeholder="e.g. 0.00083333" required />
                </Field>
                <Field label={t.dashboard.form_fees}>
                  <input className={inputClass} type="number" min="0" step="0.01" value={purchaseFees} onChange={(event) => setPurchaseFees(event.target.value)} />
                </Field>
                <Field label={t.dashboard.form_txid}>
                  <input className={inputClass} maxLength={200} value={purchaseTxid} onChange={(event) => setPurchaseTxid(event.target.value)} />
                </Field>
                <Field label={t.dca_updates.source_label}>
                  <select
                    className={inputClass}
                    value={purchaseSource}
                    onChange={(event) => setPurchaseSource(event.target.value as DcaPurchase['source'])}
                  >
                    <option value="manual">{t.dca_updates.source_manual}</option>
                    <option value="exchange">{t.dca_updates.source_exchange}</option>
                    <option value="withdrawal">{t.dca_updates.source_withdrawal}</option>
                    <option value="csv_import">{t.dca_updates.source_csv}</option>
                  </select>
                </Field>
                {wallets.length > 0 && (
                  <Field
                    label={t.dashboard.form_wallet_question}
                  >
                    <select
                      className={inputClass}
                      value={purchaseWalletId}
                      onChange={(event) => setPurchaseWalletId(event.target.value)}
                    >
                      <option value="">{t.dashboard.form_no_wallet}</option>
                      {wallets.map((wallet) => (
                        <option key={wallet.id} value={wallet.id}>{wallet.label}</option>
                      ))}
                    </select>
                  </Field>
                )}
                {purchaseWalletId && (
                  <Field
                    label={t.dashboard.form_wallet_date}
                  >
                    <input
                      className={inputClass}
                      type="date"
                      value={purchaseWalletTransferDate}
                      onChange={(event) => setPurchaseWalletTransferDate(event.target.value)}
                      required
                    />
                  </Field>
                )}
                <Field label={t.dashboard.form_notes}>
                  <textarea className={`${inputClass} min-h-20 resize-y`} maxLength={2000} value={purchaseNotes} onChange={(event) => setPurchaseNotes(event.target.value)} />
                </Field>
                <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-1">
                  <PrimaryButton type="submit" disabled={saving}>
                    {saving ? t.dashboard.form_btn_saving : editingPurchaseId ? t.dashboard.form_btn_update : t.dashboard.form_btn_save}
                  </PrimaryButton>
                  {editingPurchaseId && <button type="button" onClick={resetPurchaseForm} className="min-h-11 rounded-xl border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 shadow-xs">{t.dashboard.form_btn_cancel}</button>}
                </div>
              </form>
            </Panel>

            <div className="mt-5 space-y-5">
              <DcaHealthScoreCard
                plan={plans.find((p) => p.status === 'active') || plans[0]}
                purchases={purchases}
                onOpenAlerts={() => setSmartAlertsOpen(true)}
              />

              <Panel>
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-zinc-900">{t.dashboard.records_title}</h3>
                    <p className="mt-1 text-xs text-zinc-500">{t.dashboard.records_manual.replace('{n}', String(portfolioPurchases.length))}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      className="min-h-9 w-40 rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-900 outline-none focus:border-[#f97602]"
                      value={purchaseSearch}
                      onChange={(event) => setPurchaseSearch(event.target.value)}
                      placeholder={t.dca_updates.search_records}
                    />
                    <select
                      className="min-h-9 rounded-lg border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-700 outline-none"
                      value={purchaseSourceFilter}
                      onChange={(event) => setPurchaseSourceFilter(event.target.value as 'all' | DcaPurchase['source'])}
                      aria-label="Filter purchase source"
                    >
                      <option value="all">{t.dca_updates.all_sources}</option>
                      <option value="manual">{t.dca_updates.source_manual}</option>
                      <option value="exchange">{t.dca_updates.source_exchange}</option>
                      <option value="withdrawal">{t.dca_updates.source_withdrawal}</option>
                      <option value="csv_import">{t.dca_updates.source_csv}</option>
                    </select>
                    <select
                      className="min-h-9 rounded-lg border border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-700 outline-none"
                      value={purchaseWalletFilter}
                      onChange={(event) => setPurchaseWalletFilter(event.target.value)}
                      aria-label="Filter by wallet"
                    >
                      <option value="all">{t.dca_updates.all_wallets}</option>
                      <option value="none">{t.dashboard.form_no_wallet}</option>
                      {wallets.map((wallet) => (
                        <option key={wallet.id} value={wallet.id}>{wallet.label}</option>
                      ))}
                    </select>
                    <input
                      aria-label={t.dca_updates.filter_from}
                      type="date"
                      className="min-h-9 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-700"
                      value={purchaseDateFrom}
                      onChange={(event) => setPurchaseDateFrom(event.target.value)}
                    />
                    <input
                      aria-label={t.dca_updates.filter_to}
                      type="date"
                      min={purchaseDateFrom || undefined}
                      className="min-h-9 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-700"
                      value={purchaseDateTo}
                      onChange={(event) => setPurchaseDateTo(event.target.value)}
                    />
                  </div>
                </div>
                {selectedPurchaseIds.size > 0 && (
                  <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs">
                    <span className="font-bold text-orange-800">
                      {t.dca_updates.selected.replace('{n}', String(selectedPurchaseIds.size))}
                    </span>
                    <select
                      className="min-h-9 rounded-lg border border-orange-200 bg-white px-2 text-xs font-semibold text-zinc-700"
                      value={bulkSource}
                      onChange={(event) => setBulkSource(event.target.value as DcaPurchase['source'])}
                    >
                      <option value="manual">{t.dca_updates.source_manual}</option>
                      <option value="exchange">{t.dca_updates.source_exchange}</option>
                      <option value="withdrawal">{t.dca_updates.source_withdrawal}</option>
                      <option value="csv_import">{t.dca_updates.source_csv}</option>
                    </select>
                    <button type="button" onClick={() => void applyBulkSource()} disabled={saving} className="min-h-9 rounded-lg bg-[#f97602] px-3 font-bold text-white disabled:opacity-50">
                      {t.dca_updates.apply_to_selected}
                    </button>
                    <button type="button" onClick={() => setSelectedPurchaseIds(new Set())} className="min-h-9 rounded-lg border border-zinc-300 bg-white px-3 font-semibold text-zinc-700">
                      {t.dca_updates.clear_selection}
                    </button>
                  </div>
                )}
                {portfolioPurchases.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/50 p-4 text-sm text-zinc-500">
                    {purchases.length === 0 ? t.dashboard.records_empty_all : t.dashboard.records_empty_portfolio}
                  </p>
                ) : (
                  <div className="max-h-96 space-y-3 overflow-y-auto pr-2">
                    {portfolioPurchases.map((purchase) => {
                      const isCurrentEditing = editingPurchaseId === purchase.id;
                      return (
                        <article
                          key={purchase.id}
                          className={cn(
                            "rounded-xl border p-3 transition-all duration-200",
                            isCurrentEditing
                              ? "border-[#f97602] bg-orange-50/60 ring-2 ring-[#f97602]/40 shadow-xs"
                              : "border-zinc-200 bg-zinc-50/70 hover:bg-zinc-50"
                          )}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={selectedPurchaseIds.has(purchase.id)}
                                  onChange={(event) => {
                                    setSelectedPurchaseIds((current) => {
                                      const next = new Set(current);
                                      if (event.target.checked) next.add(purchase.id);
                                      else next.delete(purchase.id);
                                      return next;
                                    });
                                  }}
                                  aria-label={`Select purchase from ${purchase.purchaseDate}`}
                                  className="h-4 w-4 accent-[#f97602]"
                                />
                                <h4 className="font-semibold text-zinc-900">{formatDate(purchase.purchaseDate)}</h4>
                                {isCurrentEditing && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#f97602] px-2 py-0.5 text-[10px] font-bold text-white uppercase tracking-wider animate-pulse">
                                    {t.dashboard.record_editing_badge}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-xs font-medium text-[#f97602]">{portfolioLabel(purchase.planId)}</p>
                              <p className="mt-1 text-sm text-zinc-700">{formatCurrency(purchase.amountUsd)} · {purchase.btcReceived.toFixed(8)} BTC</p>
                              <p className="mt-1 text-[11px] font-semibold text-zinc-500">
                                {t.dca_updates.source_label}: {
                                  purchase.source === 'exchange' ? t.dca_updates.source_exchange :
                                  purchase.source === 'withdrawal' ? t.dca_updates.source_withdrawal :
                                  purchase.source === 'csv_import' ? t.dca_updates.source_csv :
                                  t.dca_updates.source_manual
                                }
                              </p>
                              <p className="mt-1 text-xs text-zinc-500">{t.dashboard.record_price} {formatCurrency(purchase.btcPrice)} · {t.dashboard.record_fees} {formatCurrency(purchase.feesUsd)}</p>
                              {purchase.transactionId && (
                                <p className="mt-1 break-all text-xs text-zinc-400">
                                  {t.dashboard.record_id} {purchase.transactionId}
                                  {' '}
                                  { /^[a-fA-F0-9]{64}$/.test(purchase.transactionId) && (
                                    <a
                                      href={`https://mempool.space/tx/${purchase.transactionId}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-semibold text-[#f97602] hover:underline"
                                    >
                                      {t.dca_updates.tx_explorer}
                                    </a>
                                  )}
                                </p>
                              )}
                            </div>
                            <div className="flex gap-1">
                              <IconButton
                                label={isCurrentEditing ? t.dashboard.record_edit_active_label : t.dashboard.record_edit_label}
                                onClick={() => beginPurchaseEdit(purchase)}
                                className={isCurrentEditing ? "bg-orange-100 text-[#f97602] border-orange-300 ring-1 ring-[#f97602]/30" : ""}
                              >
                                <Pencil />
                              </IconButton>
                              <IconButton label={t.dashboard.record_delete_label} onClick={() => void deletePurchase(purchase)}><Trash2 /></IconButton>
                            </div>
                          </div>
                          {purchase.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-500">{purchase.notes}</p>}
                        </article>
                      );
                    })}
                  </div>
                )}
              </Panel>
            </div>
          </div>

            <div className="space-y-5">
              {purchaseHistory.length > 0 && (
                <>
                  {/* Fintech Card: Portfolio value vs. recorded spending */}
                  <Panel className="border-zinc-200/90 bg-white shadow-xs overflow-hidden">
                    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between border-b border-zinc-100 pb-5">
                      <div>
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="inline-flex h-2 w-2 rounded-full bg-[#f97602]" />
                          <span className="text-[11px] font-bold tracking-wider text-zinc-500 uppercase">
                            {t.dashboard.perf_badge}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-zinc-900 tracking-tight">
                          {t.dashboard.perf_title}
                        </h3>
                      </div>

                      {latestPurchase && (
                        <div className="flex flex-wrap items-baseline sm:flex-col sm:items-end gap-2 sm:gap-1 bg-zinc-50/80 sm:bg-transparent p-3 sm:p-0 rounded-xl border sm:border-0 border-zinc-100">
                          <div className="text-xs text-zinc-500 font-medium">{t.dashboard.current_portfolio_value}</div>
                          <div className="text-2xl sm:text-3xl font-extrabold text-zinc-900 tracking-tight">
                            {formatCurrency(latestPurchase.value)}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold border",
                                isPortfolioGain
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-red-50 text-red-700 border-red-200"
                              )}
                            >
                              {isPortfolioGain ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                              {isPortfolioGain ? '+' : ''}{formatCurrency(portfolioNetPnl)} ({isPortfolioGain ? '+' : ''}{portfolioPnlPercent.toFixed(1)}%)
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* KPI Stat Bar */}
                    <div className="mb-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                      <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-3">
                        <span className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-wide">{t.dashboard.kpi_total_spent}</span>
                        <span className="text-sm sm:text-base font-bold text-zinc-800">{formatCurrency(latestPurchase?.contributions ?? 0)}</span>
                      </div>
                      <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-3">
                        <span className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-wide">{t.dashboard.kpi_accumulated}</span>
                        <span className="text-sm sm:text-base font-bold text-zinc-800 font-mono">{(latestPurchase?.btc ?? 0).toFixed(6)} BTC</span>
                      </div>
                      <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-3">
                        <span className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-wide">{t.dashboard.kpi_current_price}</span>
                        <span className="text-sm sm:text-base font-bold text-[#f97602]">{formatCurrency(market?.currentPrice ?? 0, 0)}</span>
                      </div>
                      <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-3">
                        <span className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-wide">{t.dashboard.kpi_roi}</span>
                        <span className={cn("text-sm sm:text-base font-bold", isPortfolioGain ? "text-emerald-600" : "text-red-600")}>
                          {isPortfolioGain ? '+' : ''}{portfolioPnlPercent.toFixed(1)}%
                        </span>
                      </div>
                    </div>

                    <div className="h-72 sm:h-80 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={purchaseHistory} margin={{ top: 10, right: 65, left: -10, bottom: 0 }}>
                          <defs>
                            <linearGradient id="fintechPortfolioValGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#f97602" stopOpacity={0.28} />
                              <stop offset="95%" stopColor="#f97602" stopOpacity={0.01} />
                            </linearGradient>
                            <linearGradient id="fintechSpentGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#71717a" stopOpacity={0.10} />
                              <stop offset="95%" stopColor="#71717a" stopOpacity={0.01} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke="#f4f4f5" strokeDasharray="3 3" vertical={false} />
                          <Legend verticalAlign="top" height={28} />
                          <XAxis
                            dataKey="date"
                            tick={{ fill: '#71717a', fontSize: 11 }}
                            minTickGap={35}
                            axisLine={{ stroke: '#e4e4e7' }}
                            tickLine={false}
                          />
                          <YAxis
                            tick={{ fill: '#71717a', fontSize: 11 }}
                            tickFormatter={(v: number) => `$${Math.round(v).toLocaleString()}`}
                            axisLine={false}
                            tickLine={false}
                            width={54}
                          />
                          <YAxis
                            yAxisId="btcPrice"
                            orientation="right"
                            tick={{ fill: '#06b6d4', fontSize: 11 }}
                            tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                            axisLine={false}
                            tickLine={false}
                            width={55}
                          />
                          <Tooltip content={<PortfolioValueTooltip currentPrice={market?.currentPrice ?? 0} t={t} />} />
                          <Area
                            type="monotone"
                            dataKey="contributions"
                            name={t.dashboard.chart_bar_spending}
                            stroke="#71717a"
                            strokeWidth={1.75}
                            strokeDasharray="4 4"
                            fill="url(#fintechSpentGrad)"
                          />
                          <Area
                            type="monotone"
                            dataKey="value"
                            name={t.dashboard.current_portfolio_value}
                            stroke="#f97602"
                            strokeWidth={2.5}
                            fill="url(#fintechPortfolioValGrad)"
                          />
                          <Line
                            yAxisId="btcPrice"
                            type="monotone"
                            dataKey="btcPrice"
                            name={t.dashboard.chart_legend_btc_price}
                            stroke="#06b6d4"
                            strokeWidth={1.75}
                            dot={false}
                            strokeDasharray="5 3"
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </Panel>

                  {/* Fintech Card: Bitcoin accumulation and average cost */}
                  <Panel className="border-zinc-200/90 bg-white shadow-xs overflow-hidden">
                    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between border-b border-zinc-100 pb-5">
                      <div>
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="inline-flex h-2 w-2 rounded-full bg-[#0284c7]" />
                          <span className="text-[11px] font-bold tracking-wider text-zinc-500 uppercase">
                            {t.dashboard.cost_basis_badge}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-zinc-900 tracking-tight">
                          {t.dashboard.cost_basis_title}
                        </h3>
                      </div>

                      {latestPurchase && (
                        <div className="flex flex-wrap sm:flex-nowrap gap-3">
                          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 sm:text-right min-w-[130px]">
                            <span className="text-[10px] font-bold text-sky-700 uppercase tracking-wide">{t.dashboard.total_bitcoin}</span>
                            <div className="text-lg sm:text-xl font-extrabold text-sky-900 font-mono">
                              {latestPurchase.btc.toFixed(6)}
                            </div>
                            <span className="text-[11px] text-sky-600 font-medium">
                              {Math.round(latestPurchase.btc * 100_000_000).toLocaleString()} sats
                            </span>
                          </div>

                          <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-3 sm:text-right min-w-[130px]">
                            <span className="text-[10px] font-bold text-[#f97602] uppercase tracking-wide">{t.dashboard.avg_cost}</span>
                            <div className="text-lg sm:text-xl font-extrabold text-zinc-900">
                              {formatCurrency(latestPurchase.averagePrice, 0)}
                            </div>
                            <span className="text-[11px] text-zinc-500">{t.dashboard.per_btc}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Legend & Stats Ribbon */}
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-5">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-[#0284c7]" />
                          <span className="text-zinc-500 font-medium">{t.dashboard.kpi_accumulated} BTC:</span>
                          <span className="font-bold text-zinc-900 font-mono">{latestPurchase?.btc.toFixed(6) ?? '0.000000'} BTC</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-[#f97602]" />
                          <span className="text-zinc-500 font-medium">{t.dashboard.avg_cost}:</span>
                          <span className="font-bold text-zinc-900">{formatCurrency(latestPurchase?.averagePrice ?? 0, 0)}</span>
                        </div>
                      </div>

                      {portfolioCostEfficiency !== null && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-zinc-500">{t.dashboard.metric_avg_cost}:</span>
                          <span className={cn(
                            "font-bold rounded-md px-2 py-0.5 text-[11px]",
                            portfolioCostEfficiency >= 0 ? "bg-emerald-100 text-emerald-800" : "bg-zinc-200 text-zinc-700"
                          )}>
                            {portfolioCostEfficiency >= 0 ? '+' : ''}{portfolioCostEfficiency.toFixed(1)}% vs spot
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="h-72 sm:h-80 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={purchaseHistory} margin={{ top: 10, right: 10, left: -5, bottom: 0 }}>
                          <CartesianGrid stroke="#f4f4f5" strokeDasharray="3 3" vertical={false} />
                          <XAxis
                            dataKey="date"
                            tick={{ fill: '#71717a', fontSize: 11 }}
                            minTickGap={35}
                            axisLine={{ stroke: '#e4e4e7' }}
                            tickLine={false}
                          />
                          <YAxis
                            yAxisId="btc"
                            tick={{ fill: '#0284c7', fontSize: 11 }}
                            tickFormatter={(v: number) => v.toFixed(4)}
                            axisLine={false}
                            tickLine={false}
                            width={54}
                          />
                          <YAxis
                            yAxisId="price"
                            orientation="right"
                            tick={{ fill: '#f97602', fontSize: 11 }}
                            tickFormatter={(v: number) => `$${Math.round(v).toLocaleString()}`}
                            axisLine={false}
                            tickLine={false}
                            width={60}
                          />
                          <Tooltip content={<AccumulationTooltip currentPrice={market?.currentPrice ?? 0} t={t} />} />
                          <Line
                            yAxisId="btc"
                            type="monotone"
                            dataKey="btc"
                            name={`${t.dashboard.kpi_accumulated} (BTC)`}
                            stroke="#0284c7"
                            strokeWidth={2.75}
                            dot={false}
                            activeDot={{ r: 5, fill: '#0284c7', stroke: '#ffffff', strokeWidth: 2 }}
                          />
                          <Line
                            yAxisId="price"
                            type="monotone"
                            dataKey="averagePrice"
                            name={t.dashboard.avg_cost}
                            stroke="#f97602"
                            strokeWidth={2.75}
                            dot={false}
                            activeDot={{ r: 5, fill: '#f97602', stroke: '#ffffff', strokeWidth: 2 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </Panel>
                </>
              )}
              {plans.length > 0 && (
                <Panel>
                  <h3 className="mb-3 font-semibold text-zinc-900">Plan progress</h3>
                  <div className="space-y-3">
                    {plans.filter((plan) => plan.status !== 'archived').map((plan) => {
                      const allDates = getScheduledDates(plan.startDate, plan.endDate, plan.frequency);
                      const completed = allDates.filter((date) => date <= todayInputValue()).length;
                      const progress = allDates.length ? Math.min(100, completed / allDates.length * 100) : 0;
                      return (
                        <div key={plan.id} className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3">
                          <div className="flex items-center justify-between gap-3">
                            <span className="min-w-0 break-words text-sm font-semibold text-zinc-900">{plan.name}</span>
                            <span className="shrink-0 text-xs capitalize text-zinc-500">{plan.status}</span>
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-200">
                            <div className="h-full rounded-full bg-orange-400" style={{ width: `${progress}%` }} />
                          </div>
                          <p className="mt-2 text-xs text-zinc-500">
                            {completed} of {allDates.length} scheduled dates · next {getNextPurchaseDate(plan.startDate, plan.frequency) ?? 'none'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </Panel>
              )}
              {monthlyData.length > 0 && (
                <Panel className="border-zinc-200/90 bg-white shadow-xs overflow-hidden">
                  <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between border-b border-zinc-100 pb-5">
                    <div>
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="inline-flex h-2 w-2 rounded-full bg-[#f97602]" />
                        <span className="text-[11px] font-bold tracking-wider text-zinc-500 uppercase">
                          {t.dashboard.monthly_velocity_badge}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-zinc-900 tracking-tight">
                        {t.dashboard.monthly_velocity_title}
                      </h3>
                    </div>

                    <div className="flex flex-wrap sm:flex-col sm:items-end gap-1 bg-zinc-50/80 sm:bg-transparent p-3 sm:p-0 rounded-xl border sm:border-0 border-zinc-100">
                      <span className="text-xs text-zinc-500 font-medium">{t.dashboard.monthly_avg}</span>
                      <div className="text-xl sm:text-2xl font-extrabold text-zinc-900">
                        {formatCurrency(avgMonthlyContribution)}
                      </div>
                      <span className="text-[11px] text-zinc-500">
                        {t.dashboard.monthly_across
                          .replace('{n}', String(monthlyData.length))
                          .replace('{unit}', monthlyData.length === 1 ? t.dashboard.unit_month : t.dashboard.unit_months)}
                      </span>
                    </div>
                  </div>

                  {/* Summary Metric Ribbon */}
                  <div className="mb-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-3">
                      <span className="block text-[10px] font-semibold text-zinc-400 uppercase tracking-wide">{t.dashboard.stat_total_cumulative}</span>
                      <span className="text-sm font-bold text-zinc-800">{formatCurrency(totalMonthlySpent)}</span>
                    </div>
                    <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-3">
                      <span className="block text-[10px] font-semibold text-zinc-400 uppercase tracking-wide">{t.dashboard.stat_peak_month}</span>
                      <span className="text-sm font-bold text-[#f97602]">{peakMonthlyEntry ? `${peakMonthlyEntry.label} (${formatCurrency(peakMonthlyEntry.contributions, 0)})` : '—'}</span>
                    </div>
                    <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-3 col-span-2 sm:col-span-1">
                      <span className="block text-[10px] font-semibold text-zinc-400 uppercase tracking-wide">{t.dashboard.stat_total_stacked}</span>
                      <span className="text-sm font-bold text-sky-800 font-mono">{totalMonthlyBtc.toFixed(6)} BTC</span>
                    </div>
                  </div>

                  <div className="h-72 sm:h-80 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthlyData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                        <defs>
                          <linearGradient id="fintechBarGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#f97602" stopOpacity={1} />
                            <stop offset="100%" stopColor="#ea580c" stopOpacity={0.85} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="#f4f4f5" strokeDasharray="3 3" vertical={false} />
                        <Legend verticalAlign="top" height={28} />
                        <XAxis
                          dataKey="label"
                          tick={{ fill: '#71717a', fontSize: 11 }}
                          axisLine={{ stroke: '#e4e4e7' }}
                          tickLine={false}
                        />
                        <YAxis
                          yAxisId="spending"
                          tick={{ fill: '#71717a', fontSize: 11 }}
                          tickFormatter={(v: number) => `$${Math.round(v).toLocaleString()}`}
                          axisLine={false}
                          tickLine={false}
                          width={54}
                        />
                        <YAxis
                          yAxisId="btc"
                          orientation="right"
                          tick={{ fill: '#0284c7', fontSize: 11 }}
                          tickFormatter={(v: number) => v.toFixed(6)}
                          axisLine={false}
                          tickLine={false}
                          width={72}
                        />
                        <Tooltip content={<MonthlyContributionsTooltip t={t} />} cursor={{ fill: '#f4f4f5', opacity: 0.6 }} />
                        <Bar
                          yAxisId="spending"
                          dataKey="contributions"
                          name={t.dashboard.chart_bar_spending}
                          fill="url(#fintechBarGrad)"
                          radius={[8, 8, 2, 2]}
                          maxBarSize={56}
                        />
                        <Bar
                          yAxisId="btc"
                          dataKey="btc"
                          name={t.dashboard.chart_bar_btc}
                          fill="#0284c7"
                          radius={[8, 8, 2, 2]}
                          maxBarSize={56}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Panel>
              )}
            </div>
          </div>

          {/* ── Watch-Only Wallet Dashboard (additive; DCA records above remain unchanged) ── */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <span className="inline-flex h-2 w-2 rounded-full bg-[#f97602]" />
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#f97602]">{t.dashboard.wallets_badge}</p>
            </div>
            <WalletDashboard
              wallets={wallets}
              transactions={walletTxs}
              snapshots={walletSnapshots}
              manualRecords={purchases.map((purchase): ManualPortfolioRecord => ({
                purchaseDate: purchase.purchaseDate,
                btcReceived: purchase.btcReceived,
                isInWallet: purchase.isInWallet,
                walletTransferDate: purchase.walletTransferDate,
              }))}
              priceHistory={market?.prices ?? []}
              error={walletError}
              currentPriceBtc={market?.currentPrice ?? null}
              dcaPortfolioBtc={purchaseStats.totalBtc}
              separateManualBtc={purchases.reduce(
                (total, purchase) => total + (purchase.isInWallet ? 0 : purchase.btcReceived),
                0,
              )}
              linkedManualBtc={purchases.reduce(
                (total, purchase) => total + (purchase.isInWallet ? purchase.btcReceived : 0),
                0,
              )}
              onWalletRemoved={handleWalletRemoved}
              onWalletsRefreshed={handleWalletsRefreshed}
              onConnectWallet={() => setConnectWalletOpen(true)}
            />
          </div>
        </div>
      )}

      {section === 'market' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#f97602]">{t.market.badge}</p>
              <h2 className="mt-2 text-2xl font-bold text-zinc-900">{t.market.heading}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-medium text-zinc-600">
                <span>{t.market.currency_label}</span>
                <select
                  aria-label={t.market.currency_label}
                  value={marketCurrency}
                  onChange={(event) => setMarketCurrency(event.target.value)}
                  className="min-h-10 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-800"
                >
                  {[
                    ['usd', 'USD'],
                    ['eur', 'EUR'],
                    ['gbp', 'GBP'],
                  ].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <div
                className="flex flex-wrap items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1"
                role="group"
                aria-label={t.market.range_label}
              >
                {[
                  { value: '1', label: '1D' },
                  { value: '7', label: '7D' },
                  { value: '30', label: '1M' },
                  { value: '90', label: '3M' },
                  { value: '180', label: '6M' },
                  { value: '365', label: '1Y' },
                  { value: 'max', label: 'ALL' },
                  { value: 'custom', label: t.market.custom_range },
                ].map((range) => (
                  <button
                    key={range.value}
                    type="button"
                    aria-pressed={marketDays === range.value}
                    onClick={() => setMarketDays(range.value)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                      marketDays === range.value
                        ? 'bg-[#f97602] text-white shadow-sm'
                        : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'
                    }`}
                  >
                    {range.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {marketDays === 'custom' && (
            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-zinc-200 bg-white p-3">
              <label className="grid gap-1 text-xs font-medium text-zinc-600">
                {t.market.custom_from}
                <input
                  type="date"
                  value={customMarketStart}
                  min={dateOffset(-365)}
                  max={customMarketEnd}
                  onChange={(event) => setCustomMarketStart(event.target.value)}
                  className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-800"
                />
              </label>
              <label className="grid gap-1 text-xs font-medium text-zinc-600">
                {t.market.custom_to}
                <input
                  type="date"
                  value={customMarketEnd}
                  min={customMarketStart}
                  max={todayInputValue()}
                  onChange={(event) => setCustomMarketEnd(event.target.value)}
                  className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-800"
                />
              </label>
              <p className="max-w-xl text-xs text-zinc-500">{t.market.custom_range_note}</p>
            </div>
          )}
          {marketError && <MarketError message={marketError} onRetry={() => void loadMarket(marketDays, marketCurrency)} />}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricPanel
              label={t.market.metric_current_price}
              value={displayMarket ? formatMarketCurrency(displayMarket.currentPrice, marketCurrency) : marketLoading ? 'Loading…' : 'Unavailable'}
              detail={displayMarket ? `${displayMarket.source} · ${t.market.updated_at} ${formatMarketTimestamp(displayMarket.lastUpdated)}` : undefined}
            />
            <MetricPanel
              label={t.market.metric_24h_change}
              value={displayMarket?.change24h == null ? '—' : `${displayMarket.change24h > 0 ? '+' : ''}${displayMarket.change24h.toFixed(2)}%`}
              detail={displayMarket?.absoluteChange24h == null ? t.market.metric_24h_change_detail : `${displayMarket.absoluteChange24h > 0 ? '+' : ''}${formatMarketCurrency(displayMarket.absoluteChange24h, marketCurrency)}`}
              valueClassName={displayMarket?.change24h == null || displayMarket.change24h === 0 ? 'text-zinc-900' : displayMarket.change24h > 0 ? 'text-emerald-600' : 'text-rose-600'}
            />
            <MetricPanel label={t.market.metric_24h_high} value={formatMarketCurrency(displayMarket?.high24h ?? null, marketCurrency)} valueClassName="text-emerald-600" />
            <MetricPanel label={t.market.metric_24h_low} value={formatMarketCurrency(displayMarket?.low24h ?? null, marketCurrency)} valueClassName="text-rose-600" />
          </div>
          <Panel>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold text-zinc-900">{t.market.chart_title}</h3>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
              <iframe
                key={`${marketCurrency}-${marketDays}-${customMarketStart}-${customMarketEnd}`}
                title={`TradingView Bitcoin to ${marketCurrency.toUpperCase()} chart`}
                src={getTradingViewChartUrl(
                  marketCurrency,
                  marketDays,
                  customMarketStart,
                  customMarketEnd,
                )}
                className="block h-[430px] w-full sm:h-[520px]"
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              TradingView · BITSTAMP:BTC{marketCurrency.toUpperCase()} · {getTradingViewInterval(marketDays).label} · UTC. Feed and history may differ from the market summary above.
            </p>
            <details className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-zinc-700">
                Show the CoinGecko chart and candle details
              </summary>
              <div className="mt-4">
                {marketLoading ? <LoadingPanel text={t.market.chart_loading} /> : marketCandles.length ? (
                  <CandleChart
                    key={`coingecko-${marketDays}-${marketCurrency}`}
                    data={marketCandles}
                    currentPrice={displayMarket?.currentPrice ?? null}
                    currentPriceUpdatedAt={displayMarket?.lastUpdated ?? ''}
                    currency={marketCurrency}
                    customRange={marketDays === 'custom'}
                  />
                ) : <p className="py-8 text-center text-sm text-zinc-500">
                  {displayMarket?.candleError ?? t.market.chart_no_data}
                </p>}
              </div>
            </details>
          </Panel>
          {marketDays === 'max' && (
            <Panel>
              <div className="mb-4">
                <h3 className="font-semibold text-zinc-900">{t.market.daily_history_title}</h3>
                <p className="mt-1 text-xs text-zinc-500">
                  {t.market.daily_history_subtitle
                    .replace(
                      '{from}',
                      historicalPrices[0]
                        ? formatDate(new Date(historicalPrices[0].timestamp).toISOString())
                        : '—',
                    )
                    .replace(
                      '{to}',
                      historicalPrices.length
                        ? formatDate(new Date(historicalPrices[historicalPrices.length - 1].timestamp).toISOString())
                        : '—',
                    )
                    .replace('{source}', historicalPriceSource || 'Blockchain.com')}
                </p>
                <p className="mt-1 text-xs text-zinc-500">{t.market.daily_history_note}</p>
              </div>
                {selectedHistoryEventId && (() => {
                  const selectedEvent = historyEvents.find((event) => event.id === selectedHistoryEventId);
                  return selectedEvent ? (
                    <div className="mb-3 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3" role="status">
                      <p className="text-xs font-semibold uppercase tracking-wide text-orange-800">
                        {t.market.history_chart_context} · {formatHistoryEventDate(selectedEvent)}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-zinc-900">{selectedEvent.title}</p>
                      <p className="mt-1 text-sm leading-5 text-zinc-700">{selectedEvent.summary}</p>
                    </div>
                  ) : null;
                })()}
                {historicalPriceError ? (
                  <MarketError
                    message={historicalPriceError}
                    onRetry={() => void loadHistoricalPrices(true)}
                  />
                ) : historicalPriceLoading ? (
                  <LoadingPanel text={t.market.chart_loading} />
                ) : historicalPrices.length ? (
                  <div className="h-80 w-full min-w-0 sm:h-96">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={historicalPrices} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="timestamp"
                        type="number"
                        scale="time"
                        domain={['dataMin', 'dataMax']}
                        minTickGap={32}
                        tickFormatter={(value: number) => formatChartDate(new Date(value).toISOString())}
                        tick={{ fontSize: 11, fill: '#71717a' }}
                      />
                      <YAxis
                        width={64}
                        tickFormatter={formatYAxisCurrency}
                        tick={{ fontSize: 11, fill: '#71717a' }}
                        domain={['auto', 'auto']}
                      />
                      <Tooltip
                        labelFormatter={(value) =>
                          new Intl.DateTimeFormat('en', {
                            dateStyle: 'medium',
                            timeZone: 'UTC',
                          }).format(new Date(Number(value)))
                        }
                        formatter={(value) => [formatMarketCurrency(Number(value), 'usd'), 'BTC/USD']}
                      />
                      {selectedHistoryEventId && (() => {
                        const selectedEvent = historyEvents.find((event) => event.id === selectedHistoryEventId);
                        if (!selectedEvent) return null;
                        const range = getHistoryEventChartRange(selectedEvent);
                        const color = bitcoinHistoryCategoryStyles[selectedEvent.category].marker;
                        return selectedEvent.date_precision === 'day' ? (
                          <ReferenceLine x={range.start} stroke={color} strokeDasharray="4 3" />
                        ) : (
                          <ReferenceArea
                            x1={range.start}
                            x2={range.end}
                            fill={color}
                            fillOpacity={0.1}
                          />
                        );
                      })()}
                      <Line
                        type="linear"
                        dataKey="price"
                        stroke="#f97602"
                        strokeWidth={1.5}
                        dot={false}
                        activeDot={{ r: 4 }}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                  </div>
                ) : <p className="py-12 text-center text-sm text-zinc-500">{t.market.chart_no_data}</p>}
              <BitcoinHistoryTimeline
                events={historyEvents}
                prices={historicalPrices}
                loading={historyEventsLoading}
                error={historyEventsError}
                labels={t.market}
                selectedEventId={selectedHistoryEventId}
                onSelectEvent={(event) => setSelectedHistoryEventId(event?.id ?? null)}
                onRetry={() => void loadHistoryEvents()}
              />
            </Panel>
          )}
          <section aria-labelledby="market-overview-heading" className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-orange-100 bg-orange-50 text-[#f97602]">
                <Coins className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 id="market-overview-heading" className="text-xl font-bold tracking-tight text-zinc-900 sm:text-2xl">
                {t.market.overview_title}
              </h3>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricPanel
                label={t.market.stat_market_cap}
                value={formatMarketCompact(displayMarket?.marketCap ?? null, marketCurrency)}
                className="border-t-2 border-t-orange-400"
              />
              <MetricPanel
                label={t.market.stat_volume}
                value={formatMarketCompact(displayMarket?.tradingVolume24h ?? null, marketCurrency)}
                className="border-t-2 border-t-slate-300"
              />
              <MetricPanel
                label={t.market.stat_circulating_supply}
                value={circulatingSupply == null ? '—' : `${circulatingSupply.toLocaleString('en-US', { maximumFractionDigits: 8 })} BTC`}
                className="border-t-2 border-t-orange-200"
              />
              <MetricPanel
                label={t.market.stat_max_supply}
                value={maxSupply == null ? '—' : `${maxSupply.toLocaleString('en-US', { maximumFractionDigits: 8 })} BTC`}
                className="border-t-2 border-t-zinc-300"
                detail={supplyIssuedPercent != null
                  ? t.market.stat_supply_issued.replace(
                      '{percent}',
                      `${supplyIssuedPercent.toLocaleString('en-US', { maximumFractionDigits: 8 })}%`,
                    )
                  : undefined}
              />
              <MetricPanel
                label={t.market.stat_dominance}
                value={displayMarket?.marketCapDominance == null ? '—' : `${displayMarket.marketCapDominance.toFixed(2)}%`}
                className="border-t-2 border-t-amber-300"
              />
              <MetricPanel
                label={t.market.stat_ath}
                value={formatMarketCurrency(displayMarket?.allTimeHigh ?? null, marketCurrency)}
                detail={displayMarket?.allTimeHighDate ? formatDate(displayMarket.allTimeHighDate) : undefined}
                className="border-t-2 border-t-slate-300"
              />
              <MetricPanel
                label={t.market.stat_from_ath}
                value={displayMarket?.allTimeHigh && displayMarket.currentPrice
                  ? `${(((displayMarket.currentPrice - displayMarket.allTimeHigh) / displayMarket.allTimeHigh) * 100).toFixed(2)}%`
                  : '—'}
                valueClassName={displayMarket?.allTimeHigh && displayMarket.currentPrice
                  ? displayMarket.currentPrice < displayMarket.allTimeHigh
                    ? 'text-rose-600'
                    : displayMarket.currentPrice > displayMarket.allTimeHigh
                      ? 'text-emerald-600'
                      : 'text-zinc-900'
                  : 'text-zinc-900'}
                className={displayMarket?.allTimeHigh && displayMarket.currentPrice
                  ? displayMarket.currentPrice < displayMarket.allTimeHigh
                    ? 'border-t-2 border-t-rose-300'
                    : displayMarket.currentPrice > displayMarket.allTimeHigh
                      ? 'border-t-2 border-t-emerald-300'
                      : 'border-t-2 border-t-zinc-300'
                  : 'border-t-2 border-t-zinc-300'}
              />
            </div>
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              <Panel className="overflow-hidden border-zinc-200/80 border-t-2 border-t-orange-400 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-5 xl:col-span-2">
                <div className="mb-2 flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#f97602]">
                    <Activity className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h4 className="font-semibold tracking-tight text-zinc-900">{t.market.chart_market_cap_title}</h4>
                </div>
                {marketCapHistory.length ? (
                  <div className="mt-3 h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={marketCapHistory} margin={{ top: 12, right: 8, left: 0, bottom: 2 }}>
                        <defs>
                          <linearGradient id="market-cap-area-fill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#f97602" stopOpacity={0.2} />
                            <stop offset="100%" stopColor="#f97602" stopOpacity={0.015} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="#e4e4e7" strokeDasharray="3 4" vertical={false} />
                        <XAxis
                          dataKey="timestamp"
                          type="number"
                          scale="time"
                          domain={['dataMin', 'dataMax']}
                          ticks={marketHistoryTicks}
                          minTickGap={24}
                          tickFormatter={(value: number) => formatMarketHistoryTick(value, marketHistorySpan)}
                          tick={{ fontSize: 10, fill: '#71717a' }}
                          tickLine={false}
                          axisLine={false}
                          tickMargin={10}
                        />
                        <YAxis
                          width={70}
                          tickFormatter={(value: number) => formatMarketCompact(value, marketCurrency)}
                          tick={{ fontSize: 10, fill: '#71717a' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          labelFormatter={(value) => formatDate(new Date(Number(value)).toISOString())}
                          formatter={(value) => [
                            formatMarketCurrency(Number(value), marketCurrency, 0),
                            t.market.stat_market_cap,
                          ]}
                          cursor={{ stroke: '#a1a1aa', strokeDasharray: '4 4' }}
                          contentStyle={{ borderRadius: 12, borderColor: '#e4e4e7', boxShadow: '0 8px 24px rgba(24,24,27,0.08)' }}
                          labelStyle={{ color: '#18181b', fontWeight: 600 }}
                        />
                        <Area
                          type="linear"
                          dataKey="value"
                          stroke="#f97602"
                          strokeWidth={2}
                          fill="url(#market-cap-area-fill)"
                          activeDot={{ r: 4, fill: '#f97602', stroke: '#fff', strokeWidth: 2 }}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : marketLoading ? (
                  <p className="py-12 text-center text-sm text-zinc-500" role="status">{t.market.chart_loading}</p>
                ) : <p className="py-12 text-center text-sm text-zinc-500">{t.market.chart_no_data}</p>}
              </Panel>

              <Panel className="overflow-hidden border-zinc-200/80 border-t-2 border-t-slate-300 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-5">
                <div className="mb-2 flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                    <BarChart3 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h4 className="font-semibold tracking-tight text-zinc-900">{t.market.chart_volume_title}</h4>
                </div>
                {displayMarket?.tradingVolumeHistory.length ? (
                  <div className="mt-2 h-64 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={displayMarket.tradingVolumeHistory} margin={{ top: 12, right: 8, left: 0, bottom: 2 }}>
                        <defs>
                          <linearGradient id="trading-volume-area-fill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#64748b" stopOpacity={0.2} />
                            <stop offset="100%" stopColor="#64748b" stopOpacity={0.015} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="#e4e4e7" strokeDasharray="3 4" vertical={false} />
                        <XAxis
                          dataKey="timestamp"
                          type="number"
                          scale="time"
                          domain={['dataMin', 'dataMax']}
                          ticks={marketHistoryTicks}
                          minTickGap={24}
                          tickFormatter={(value: number) => formatMarketHistoryTick(value, marketHistorySpan)}
                          tick={{ fontSize: 10, fill: '#71717a' }}
                          tickLine={false}
                          axisLine={false}
                          tickMargin={10}
                        />
                        <YAxis
                          width={70}
                          tickFormatter={(value: number) => formatMarketCompact(value, marketCurrency)}
                          tick={{ fontSize: 10, fill: '#71717a' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          labelFormatter={(value) => formatDate(new Date(Number(value)).toISOString())}
                          formatter={(value) => [
                            formatMarketCurrency(Number(value), marketCurrency, 0),
                            t.market.stat_volume,
                          ]}
                          cursor={{ stroke: '#a1a1aa', strokeDasharray: '4 4' }}
                          contentStyle={{ borderRadius: 12, borderColor: '#e4e4e7', boxShadow: '0 8px 24px rgba(24,24,27,0.08)' }}
                          labelStyle={{ color: '#18181b', fontWeight: 600 }}
                        />
                        <Area
                          type="linear"
                          dataKey="value"
                          stroke="#64748b"
                          strokeWidth={2}
                          fill="url(#trading-volume-area-fill)"
                          activeDot={{ r: 4, fill: '#64748b', stroke: '#fff', strokeWidth: 2 }}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : marketLoading ? (
                  <p className="py-12 text-center text-sm text-zinc-500" role="status">{t.market.chart_loading}</p>
                ) : <p className="py-12 text-center text-sm text-zinc-500">{t.market.chart_no_data}</p>}
              </Panel>

              <Panel className="overflow-hidden border-zinc-200/80 border-t-2 border-t-orange-200 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-5">
                <div className="mb-2 flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#f97602]">
                    <Gauge className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h4 className="font-semibold tracking-tight text-zinc-900">{t.market.chart_supply_title}</h4>
                </div>
                {circulatingSupply != null &&
                remainingSupply != null &&
                supplyIssuedPercent != null &&
                maxSupply != null &&
                circulatingSupply >= 0 &&
                maxSupply >= circulatingSupply ? (
                  <div className="mt-4 grid min-h-52 items-center gap-3 sm:grid-cols-[minmax(150px,0.9fr)_1.1fr]">
                    <div className="relative mx-auto h-52 w-full max-w-[220px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={[
                              { name: t.market.supply_circulating, value: circulatingSupply },
                              { name: t.market.supply_remaining, value: remainingSupply },
                            ]}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius="70%"
                            outerRadius="88%"
                            startAngle={90}
                            endAngle={-270}
                            paddingAngle={1}
                            stroke="none"
                            isAnimationActive={false}
                            aria-label={t.market.chart_supply_title}
                          >
                            <Cell fill="#f97602" />
                            <Cell fill="#dbe1e8" />
                          </Pie>
                          <Tooltip
                            formatter={(value, name) => [
                              `${Number(value).toLocaleString('en-US', { maximumFractionDigits: 8 })} BTC`,
                              name,
                            ]}
                            contentStyle={{ borderRadius: 12, borderColor: '#e4e4e7', boxShadow: '0 8px 24px rgba(24,24,27,0.08)' }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-base font-bold tracking-tight text-zinc-900 tabular-nums sm:text-lg">
                          {supplyIssuedPercent.toLocaleString('en-US', { maximumFractionDigits: 8 })}%
                        </span>
                        <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                          {t.market.supply_issued_short}
                        </span>
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <div className="rounded-xl border border-zinc-200/80 bg-white/90 p-3.5 shadow-xs">
                        <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-orange-500" aria-hidden="true" />
                          {t.market.supply_circulating}
                        </div>
                        <p className="mt-2 break-words text-sm font-bold tabular-nums text-zinc-900 sm:text-base">
                          {circulatingSupply.toLocaleString('en-US', { maximumFractionDigits: 8 })} BTC
                        </p>
                      </div>
                      <div className="rounded-xl border border-zinc-200/80 bg-white/90 p-3.5 shadow-xs">
                        <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-slate-300" aria-hidden="true" />
                          {t.market.supply_remaining}
                        </div>
                        <p className="mt-2 break-words text-sm font-bold tabular-nums text-zinc-900 sm:text-base">
                          {remainingSupply.toLocaleString('en-US', { maximumFractionDigits: 8 })} BTC
                        </p>
                      </div>
                    </div>
                  </div>
                ) : marketLoading ? (
                  <p className="py-12 text-center text-sm text-zinc-500" role="status">{t.market.chart_loading}</p>
                ) : <p className="py-12 text-center text-sm text-zinc-500">{t.market.chart_no_data}</p>}
              </Panel>

              <Panel className="overflow-hidden border-zinc-200/80 border-t-2 border-t-slate-300 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-5 xl:col-span-2">
                <div className="mb-2 flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                    <Coins className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h4 className="font-semibold tracking-tight text-zinc-900">{t.market.chart_subsidy_title}</h4>
                </div>
                <div className="mt-2 h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={BITCOIN_SUBSIDY_BY_ERA} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid stroke="#e4e4e7" strokeDasharray="3 4" vertical={false} />
                      <XAxis dataKey="era" tick={{ fontSize: 11, fill: '#71717a' }} tickLine={false} axisLine={false} tickMargin={10} />
                      <YAxis tickFormatter={(value: number) => `${value} BTC`} tick={{ fontSize: 10, fill: '#71717a' }} tickLine={false} axisLine={false} width={48} />
                      <Tooltip
                        formatter={(value) => [`${value} BTC`, t.market.halving_subsidy]}
                        cursor={{ fill: '#f4f4f5', opacity: 0.6 }}
                        contentStyle={{ borderRadius: 12, borderColor: '#e4e4e7', boxShadow: '0 8px 24px rgba(24,24,27,0.08)' }}
                      />
                      <Bar dataKey="subsidy" radius={[5, 5, 0, 0]} maxBarSize={56}>
                        {BITCOIN_SUBSIDY_BY_ERA.map((era) => (
                          <Cell key={era.era} fill={era.era === '2024' ? '#f97602' : '#94a3b8'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
            </div>
            <Panel className="relative overflow-hidden border border-zinc-200/80 border-t-2 border-t-orange-500 bg-white p-5 text-zinc-900 shadow-sm transition-shadow duration-200 hover:shadow-lg sm:p-7">
              <div className="pointer-events-none absolute -right-10 -top-20 h-56 w-56 rounded-full bg-orange-100/70 blur-3xl" aria-hidden="true" />
              <div className="relative">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-orange-200 bg-orange-50 text-orange-600">
                    <Coins className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h4 className="text-lg font-semibold tracking-tight text-zinc-900">{t.market.halving_title}</h4>
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    {
                      label: t.market.halving_previous,
                      value: displayMarket?.networkStats?.previousHalvingDate
                        ? formatDate(displayMarket.networkStats.previousHalvingDate)
                        : '—',
                    },
                    {
                      label: t.market.halving_subsidy,
                      value: displayMarket?.networkStats
                        ? `${displayMarket.networkStats.blockSubsidy} BTC`
                        : '—',
                    },
                    {
                      label: t.market.halving_next,
                      value: displayMarket?.networkStats
                        ? formatDate(displayMarket.networkStats.estimatedNextHalving)
                        : '—',
                    },
                    {
                      label: t.market.halving_blocks,
                      value: displayMarket?.networkStats?.blocksUntilHalving.toLocaleString('en-US') ?? '—',
                    },
                  ].map((item) => (
                    <div key={item.label} className="min-w-0 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
                      <p className="text-xs font-medium text-zinc-500">{item.label}</p>
                      <p className="mt-1.5 break-words text-base font-semibold tabular-nums text-zinc-900">{item.value}</p>
                    </div>
                  ))}
                </div>
                {displayMarket?.networkStats && (
                  <div className="mt-6">
                    <div className="mb-2.5 flex items-center justify-between gap-3 text-xs text-zinc-600">
                      <span>{t.market.halving_cycle_progress}</span>
                      <span className="font-semibold tabular-nums text-orange-600">
                        {(((210_000 - displayMarket.networkStats.blocksUntilHalving) / 210_000) * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div
                      className="h-2.5 overflow-hidden rounded-full bg-zinc-200 ring-1 ring-inset ring-zinc-200"
                      role="progressbar"
                      aria-label={t.market.halving_cycle_progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Number((((210_000 - displayMarket.networkStats.blocksUntilHalving) / 210_000) * 100).toFixed(1))}
                    >
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-orange-600 via-orange-500 to-amber-400 transition-[width]"
                        style={{
                          width: `${((210_000 - displayMarket.networkStats.blocksUntilHalving) / 210_000) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </Panel>
          </section>
        </div>
      )}

      <footer className="mt-8 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-xs leading-5 text-zinc-500 sm:p-5 shadow-xs">
        {t.common.footer}
      </footer>
      <CryptoAuthModal
        isOpen={signInModalOpen}
        onClose={() => setSignInModalOpen(false)}
        onForgotPassword={(email) => {
          setForgotPasswordEmail(email);
          setSignInModalOpen(false);
          setForgotPasswordOpen(true);
        }}
      />
      <SmartAlertsModal
        isOpen={smartAlertsOpen}
        onClose={() => setSmartAlertsOpen(false)}
        currentBtcPrice={market?.currentPrice}
      />
      <LinkCryptoKeyModal
        isOpen={linkKeyModalOpen}
        onClose={() => setLinkKeyModalOpen(false)}
        onSuccess={(accId) => {
          setNotice(`Linked private key ${accId.slice(0, 16)}… successfully.`);
        }}
      />
      <ForgotPasswordModal
        isOpen={forgotPasswordOpen}
        onClose={() => {
          setForgotPasswordOpen(false);
          setForgotPasswordEmail('');
        }}
        initialEmail={forgotPasswordEmail}
      />
      {/* Watch-only Bitcoin wallet connection modal */}
      <ConnectWalletModal
        isOpen={connectWalletOpen}
        onClose={() => setConnectWalletOpen(false)}
        onWalletConnected={handleWalletConnected}
      />
      </div>
    </main>
  );
}

function Metric({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p className="mt-1 break-words text-base font-bold text-zinc-900">{value}</p>
    </div>
  );
}

function MetricPanel({
  label,
  value,
  detail,
  valueClassName,
  className,
}: {
  label: string;
  value: string;
  detail?: string;
  valueClassName?: string;
  className?: string;
}) {
  return (
    <Panel className={cn('p-4 bg-white border-zinc-200 shadow-xs', className)}>
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p className={cn('mt-2 break-words text-xl font-bold', valueClassName ?? 'text-zinc-900')}>{value}</p>
      {detail && <p className="mt-1 text-xs text-zinc-500">{detail}</p>}
    </Panel>
  );
}

function MarketSnapshot({
  market,
  loading,
  error,
  onRetry,
  onOpen,
}: {
  market: MarketData | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onOpen: () => void;
}) {
  const { language } = useLanguage();
  const t = useMemo(() => getDcaCopy(language), [language]);

  return (
    <Panel className="flex min-h-[230px] flex-col border-zinc-200 bg-white">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">{t.market.snapshot_label}</p>
          <p className="mt-0.5 text-xs text-zinc-400">{t.market.snapshot_pair}</p>
        </div>
        <Activity className="h-5 w-5 text-[#f97602]" aria-hidden="true" />
      </div>
      {loading ? (
        <p className="mt-6 animate-pulse text-2xl font-bold text-zinc-400">{t.market.snapshot_loading}</p>
      ) : market ? (
        <>
          <p className={`mt-4 text-3xl font-bold tracking-tight ${(market.change24h ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{formatCurrency(market.currentPrice)}</p>
          <p className="mt-2 flex items-center gap-1 text-sm font-semibold">
            {(market.change24h ?? 0) >= 0 ? <ArrowUpRight className={`h-4 w-4 ${(market.change24h ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`} /> : <ArrowDownRight className={`h-4 w-4 ${(market.change24h ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`} />}
            {market.change24h == null ? (
              <span className="text-zinc-900">{t.market.snapshot_change_unavailable}</span>
            ) : (
              <>
                <span className={(market.change24h ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                  {market.change24h >= 0 ? '+' : ''}{market.change24h.toFixed(2)}%
                </span>
                <span className="text-zinc-900 font-normal"> {t.market.snapshot_over_24h}</span>
              </>
            )}
          </p>
          <p className="mt-auto pt-4 text-xs text-zinc-400">{t.market.snapshot_updated} {new Date(market.lastUpdated).toLocaleTimeString()}</p>
        </>
      ) : (
        <div className="mt-5">
          <p className="text-sm text-amber-800">{error || t.market.snapshot_error}</p>
          <button type="button" onClick={onRetry} className="mt-3 min-h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 shadow-xs">{t.market.snapshot_retry}</button>
        </div>
      )}
      <button type="button" onClick={onOpen} className="mt-4 inline-flex min-h-10 items-center gap-2 self-start text-sm font-semibold text-[#f97602] hover:text-[#d46200]">
        {t.market.snapshot_view_details} <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </Panel>
  );
}

function InfoCard({
  number,
  title,
  description,
  action,
  onClick,
}: {
  number: string;
  title: string;
  description: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <Panel className="flex h-full flex-col border-zinc-200 bg-white shadow-xs transition-colors hover:border-orange-300/60">
      <p className="text-xs font-bold tracking-[0.16em] text-[#f97602]">{number}</p>
      <h3 className="mt-2 text-lg font-bold text-zinc-900">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-zinc-600">{description}</p>
      <button type="button" onClick={onClick} className="mt-auto inline-flex min-h-10 items-center gap-2 pt-4 text-sm font-semibold text-[#f97602] hover:text-[#d46200]">
        {action} <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </Panel>
  );
}

function IconButton({
  children,
  label,
  onClick,
  className = '',
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-orange-300 hover:bg-orange-50 hover:text-[#f97602] shadow-2xs ${className}`}>
      <span className="[&>svg]:h-4 [&>svg]:w-4">{children}</span>
    </button>
  );
}

function LoadingPanel({ text }: { text: string }) {
  return (
    <div className="flex min-h-24 items-center justify-center gap-2 text-sm text-zinc-500">
      <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> {text}
    </div>
  );
}

function MarketError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <span className="flex min-w-0 items-start gap-2"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{message}</span>
      <button type="button" onClick={onRetry} className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 shadow-2xs">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
      </button>
    </div>
  );
}
