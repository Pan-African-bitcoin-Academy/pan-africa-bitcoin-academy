'use client';

import { useMemo, useState } from 'react';
import type { BitcoinHistoryCategory, BitcoinHistoryEvent } from '@/lib/bitcoin-history';
import type { PricePoint } from '@/app/dca/dca-calculations';

interface TimelineLabels {
  history_timeline_title: string;
  history_timeline_subtitle: string;
  history_search_label: string;
  history_search_placeholder: string;
  history_category_label: string;
  history_category_all: string;
  history_date_from: string;
  history_date_to: string;
  history_sort_label: string;
  history_sort_oldest: string;
  history_sort_newest: string;
  history_event_count: string;
  history_loading: string;
  history_no_events: string;
  history_load_error: string;
  history_retry: string;
  history_fact_label: string;
  history_context_label: string;
  history_sources_label: string;
  history_category_protocol: string;
  history_category_adoption: string;
  history_category_markets: string;
  history_category_security: string;
  history_category_policy: string;
  history_category_shocks: string;
  history_coverage_note: string;
}

interface BitcoinHistoryTimelineProps {
  events: BitcoinHistoryEvent[];
  prices: PricePoint[];
  loading: boolean;
  error: string;
  labels: TimelineLabels;
  selectedEventId: string | null;
  onSelectEvent: (event: BitcoinHistoryEvent | null) => void;
  onRetry: () => void;
}

const categoryLabels: Record<BitcoinHistoryCategory, keyof TimelineLabels> = {
  'protocol-network': 'history_category_protocol',
  'payments-adoption': 'history_category_adoption',
  'markets-institutions': 'history_category_markets',
  'security-custody': 'history_category_security',
  'regulation-policy': 'history_category_policy',
  'market-shocks': 'history_category_shocks',
};

const categoryStyles: Record<BitcoinHistoryCategory, { badge: string; dot: string; marker: string }> = {
  'protocol-network': {
    badge: 'border-slate-200 bg-slate-50 text-slate-700',
    dot: 'bg-slate-500',
    marker: '#64748b',
  },
  'payments-adoption': {
    badge: 'border-teal-200 bg-teal-50 text-teal-800',
    dot: 'bg-teal-600',
    marker: '#0d9488',
  },
  'markets-institutions': {
    badge: 'border-blue-200 bg-blue-50 text-blue-800',
    dot: 'bg-blue-600',
    marker: '#2563eb',
  },
  'security-custody': {
    badge: 'border-violet-200 bg-violet-50 text-violet-800',
    dot: 'bg-violet-600',
    marker: '#7c3aed',
  },
  'regulation-policy': {
    badge: 'border-amber-200 bg-amber-50 text-amber-900',
    dot: 'bg-amber-600',
    marker: '#d97706',
  },
  'market-shocks': {
    badge: 'border-rose-200 bg-rose-50 text-rose-800',
    dot: 'bg-rose-600',
    marker: '#e11d48',
  },
};

function getEventRange(event: BitcoinHistoryEvent) {
  const start = event.event_date;
  if (event.date_precision === 'day') return { start, end: start };
  const [yearText, monthText] = start.split('-');
  const year = Number(yearText);
  if (event.date_precision === 'year') return { start, end: `${year}-12-31` };
  const month = Number(monthText);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { start, end: `${yearText}-${monthText}-${String(lastDay).padStart(2, '0')}` };
}

function formatEventDate(event: BitcoinHistoryEvent) {
  const [year] = event.event_date.split('-');
  if (event.date_precision === 'year') return year;
  const date = new Date(`${event.event_date}T00:00:00.000Z`);
  if (event.date_precision === 'month') {
    return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
  }
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${value}T00:00:00.000Z`),
  );
}

export function BitcoinHistoryTimeline({
  events,
  prices,
  loading,
  error,
  labels,
  selectedEventId,
  onSelectEvent,
  onRetry,
}: BitcoinHistoryTimelineProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<BitcoinHistoryCategory | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [order, setOrder] = useState<'oldest' | 'newest'>('oldest');

  const filteredEvents = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return events
      .filter((event) => {
        const range = getEventRange(event);
        const matchesQuery =
          !normalizedQuery ||
          `${event.title} ${event.summary} ${event.historical_context}`
            .toLocaleLowerCase()
            .includes(normalizedQuery);
        const matchesCategory = category === 'all' || event.category === category;
        const matchesFrom = !from || range.end >= from;
        const matchesTo = !to || range.start <= to;
        return matchesQuery && matchesCategory && matchesFrom && matchesTo;
      })
      .sort((left, right) => {
        const comparison = left.event_date.localeCompare(right.event_date);
        return order === 'oldest' ? comparison : -comparison;
      });
  }, [category, events, from, order, query, to]);

  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? null;
  const earliestPriceDate = prices[0]
    ? new Date(prices[0].timestamp).toISOString().slice(0, 10)
    : null;

  return (
    <section aria-labelledby="bitcoin-history-timeline-heading" className="mt-7 border-t border-zinc-200 pt-6">
      <header className="max-w-3xl">
        <h4 id="bitcoin-history-timeline-heading" className="text-lg font-semibold text-zinc-900">
          {labels.history_timeline_title}
        </h4>
        <p className="mt-1 text-sm leading-6 text-zinc-600">{labels.history_timeline_subtitle}</p>
        {earliestPriceDate && (
          <p className="mt-2 text-xs text-zinc-500">
            {labels.history_coverage_note.replace('{from}', formatDate(earliestPriceDate))}
          </p>
        )}
      </header>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        <label className="grid gap-1 text-xs font-medium text-zinc-600 sm:col-span-2 xl:col-span-2">
          {labels.history_search_label}
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={labels.history_search_placeholder}
            className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm font-normal text-zinc-900 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
          />
        </label>
        <label className="grid gap-1 text-xs font-medium text-zinc-600">
          {labels.history_category_label}
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as BitcoinHistoryCategory | 'all')}
            className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm font-normal text-zinc-900"
          >
            <option value="all">{labels.history_category_all}</option>
            {(Object.keys(categoryLabels) as BitcoinHistoryCategory[]).map((value) => (
              <option key={value} value={value}>{labels[categoryLabels[value]]}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-zinc-600">
          {labels.history_date_from}
          <input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="min-h-10 rounded-lg border border-zinc-200 bg-white px-2 text-sm font-normal text-zinc-900" />
        </label>
        <label className="grid gap-1 text-xs font-medium text-zinc-600">
          {labels.history_date_to}
          <input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="min-h-10 rounded-lg border border-zinc-200 bg-white px-2 text-sm font-normal text-zinc-900" />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-3">
        <p className="text-xs font-medium text-zinc-500">
          {labels.history_event_count.replace('{count}', String(filteredEvents.length))}
        </p>
        <label className="flex items-center gap-2 text-xs font-medium text-zinc-600">
          {labels.history_sort_label}
          <select value={order} onChange={(event) => setOrder(event.target.value as 'oldest' | 'newest')} className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-800">
            <option value="oldest">{labels.history_sort_oldest}</option>
            <option value="newest">{labels.history_sort_newest}</option>
          </select>
        </label>
      </div>

      {error ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{error || labels.history_load_error}</span>
          <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">{labels.history_retry}</button>
        </div>
      ) : loading ? (
        <p role="status" className="mt-4 rounded-lg bg-zinc-50 px-4 py-8 text-center text-sm text-zinc-500">{labels.history_loading}</p>
      ) : !filteredEvents.length ? (
        <p className="mt-4 rounded-lg bg-zinc-50 px-4 py-8 text-center text-sm text-zinc-500">{labels.history_no_events}</p>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
          <ol className="relative space-y-2 before:absolute before:bottom-4 before:left-[9px] before:top-4 before:w-px before:bg-zinc-200">
            {filteredEvents.map((event) => {
              const active = event.id === selectedEventId;
              const style = categoryStyles[event.category];
              return (
                <li key={event.id} className="relative pl-7">
                  <span className={`absolute left-1 top-4 h-3 w-3 rounded-full border-2 border-white ring-1 ring-zinc-200 ${style.dot}`} aria-hidden="true" />
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectEvent(active ? null : event)}
                    className={`w-full rounded-lg border px-3 py-3 text-left transition ${
                      active ? 'border-orange-300 bg-orange-50/60' : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50'
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <time className="text-xs font-semibold text-zinc-500">{formatEventDate(event)}</time>
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${style.badge}`}>
                        {labels[categoryLabels[event.category]]}
                      </span>
                    </span>
                    <span className="mt-1 block text-sm font-semibold text-zinc-900">{event.title}</span>
                    <span className="mt-1 block text-sm leading-5 text-zinc-600">{event.summary}</span>
                  </button>
                </li>
              );
            })}
          </ol>

          <aside aria-live="polite" className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
            {selectedEvent ? (
              <>
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  {formatEventDate(selectedEvent)}
                </p>
                <h5 className="mt-1 text-base font-semibold text-zinc-900">{selectedEvent.title}</h5>
                <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  {labels.history_fact_label}
                </p>
                <p className="mt-1 text-sm leading-6 text-zinc-700">{selectedEvent.summary}</p>
                <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  {labels.history_context_label}
                </p>
                <p className="mt-1 text-sm leading-6 text-zinc-700">{selectedEvent.historical_context}</p>
                <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  {labels.history_sources_label}
                </p>
                <ul className="mt-2 space-y-2">
                  {selectedEvent.source_links.map((source) => (
                    <li key={source.url}>
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-words text-sm font-medium text-orange-800 underline decoration-orange-300 underline-offset-2 hover:text-orange-950"
                      >
                        {source.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm leading-6 text-zinc-600">
                Select an event to read its documented facts, context, and references.
              </p>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}

export const bitcoinHistoryCategoryStyles = categoryStyles;
