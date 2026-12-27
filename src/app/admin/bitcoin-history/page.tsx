'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Archive, Check, Edit3, Plus, RefreshCw, Save, X } from 'lucide-react';
import { useSession } from '@/hooks/useSession';
import {
  BITCOIN_HISTORY_CATEGORIES,
  BitcoinHistoryCategory,
  BitcoinHistoryDatePrecision,
  BitcoinHistoryEvent,
  BitcoinHistoryEventInput,
  BitcoinHistoryStatus,
} from '@/lib/bitcoin-history';

const CATEGORY_LABELS: Record<BitcoinHistoryCategory, string> = {
  'protocol-network': 'Protocol & network',
  'payments-adoption': 'Payments & adoption',
  'markets-institutions': 'Markets & institutions',
  'security-custody': 'Security & custody',
  'regulation-policy': 'Regulation & policy',
  'market-shocks': 'Market shocks & failures',
};

interface EventFormState {
  id: string | null;
  title: string;
  date: string;
  datePrecision: BitcoinHistoryDatePrecision;
  category: BitcoinHistoryCategory;
  summary: string;
  historicalContext: string;
  sourceLinks: string;
  status: BitcoinHistoryStatus;
}

const emptyForm = (): EventFormState => ({
  id: null,
  title: '',
  date: '',
  datePrecision: 'day',
  category: 'protocol-network',
  summary: '',
  historicalContext: '',
  sourceLinks: '',
  status: 'draft',
});

function formFromEvent(event: BitcoinHistoryEvent): EventFormState {
  const date = event.event_date.slice(
    0,
    event.date_precision === 'year' ? 4 : event.date_precision === 'month' ? 7 : 10,
  );
  return {
    id: event.id,
    title: event.title,
    date,
    datePrecision: event.date_precision,
    category: event.category,
    summary: event.summary,
    historicalContext: event.historical_context,
    sourceLinks: event.source_links.map((source) => `${source.label} | ${source.url}`).join('\n'),
    status: event.status,
  };
}

function parseSourceLinks(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separator = line.indexOf('|');
      if (separator < 1) return null;
      return {
        label: line.slice(0, separator).trim(),
        url: line.slice(separator + 1).trim(),
      };
    });
}

function toInput(
  form: EventFormState,
  sourceLinks: Array<{ label: string; url: string }>,
): BitcoinHistoryEventInput {
  const eventDate =
    form.datePrecision === 'year'
      ? `${form.date}-01-01`
      : form.datePrecision === 'month'
        ? `${form.date}-01`
        : form.date;
  return {
    title: form.title,
    event_date: eventDate,
    date_precision: form.datePrecision,
    category: form.category,
    summary: form.summary,
    historical_context: form.historicalContext,
    source_links: sourceLinks,
    status: form.status,
  };
}

function formatEventDate(event: BitcoinHistoryEvent) {
  const year = event.event_date.slice(0, 4);
  if (event.date_precision === 'year') return year;
  const date = new Date(`${event.event_date}T00:00:00.000Z`);
  if (event.date_precision === 'month') {
    return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
  }
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

export default function BitcoinHistoryAdminPage() {
  const { isAuthenticated, loading: sessionLoading } = useSession('admin');
  const [events, setEvents] = useState<BitcoinHistoryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState<EventFormState>(emptyForm);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/bitcoin-history-events', { cache: 'no-store' });
      const result = (await response.json()) as {
        events?: BitcoinHistoryEvent[];
        error?: string;
      };
      if (!response.ok) throw new Error(result.error ?? 'Unable to load historical events.');
      setEvents(result.events ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load historical events.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) void loadEvents();
  }, [isAuthenticated, loadEvents]);

  async function saveEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const parsedSources = parseSourceLinks(form.sourceLinks);
    if (parsedSources.some((source) => source === null)) {
      setError('Format each source as “source title | https://…” before saving.');
      return;
    }
    const sourceLinks = parsedSources.filter(
      (source): source is { label: string; url: string } => source !== null,
    );
    setSaving(true);
    try {
      const response = await fetch(
        form.id
          ? `/api/admin/bitcoin-history-events/${encodeURIComponent(form.id)}`
          : '/api/admin/bitcoin-history-events',
        {
          method: form.id ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(toInput(form, sourceLinks)),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Unable to save historical event.');
      setForm(emptyForm());
      setNotice(form.id ? 'Historical event updated.' : 'Historical event created.');
      await loadEvents();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save historical event.');
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(event: BitcoinHistoryEvent, status: BitcoinHistoryStatus) {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`/api/admin/bitcoin-history-events/${encodeURIComponent(event.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...event, status }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Unable to update event status.');
      setNotice(`Event ${status}.`);
      await loadEvents();
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : 'Unable to update event status.');
    } finally {
      setSaving(false);
    }
  }

  if (sessionLoading) {
    return <main className="mx-auto max-w-6xl p-6 text-sm text-zinc-500">Checking administrator access…</main>;
  }
  if (!isAuthenticated) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="text-xl font-semibold text-zinc-900">Administrator access required</h1>
        <p className="mt-2 text-sm text-zinc-600">Sign in to manage Bitcoin history events.</p>
        <Link href="/admin" className="mt-4 inline-flex text-sm font-semibold text-orange-700 hover:underline">
          Go to admin sign in
        </Link>
      </main>
    );
  }

  const dateType =
    form.datePrecision === 'day' ? 'date' : form.datePrecision === 'month' ? 'month' : 'text';

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-8 text-zinc-900 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/admin" className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-zinc-900">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Admin dashboard
            </Link>
            <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">Bitcoin history events</h1>
            <p className="mt-2 max-w-2xl text-sm text-zinc-600">
              Keep event dates precise, separate documented facts from historical interpretation, and attach source links before publishing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setForm(emptyForm())}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add event
          </button>
        </header>

        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)]">
          <section aria-labelledby="event-list-heading" className="rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
              <h2 id="event-list-heading" className="font-semibold">Events ({events.length})</h2>
              <button
                type="button"
                onClick={() => void loadEvents()}
                disabled={loading}
                aria-label="Refresh events"
                className="rounded-md p-2 text-zinc-500 hover:bg-zinc-100 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
            </div>
            {loading ? (
              <p className="p-5 text-sm text-zinc-500">Loading events…</p>
            ) : events.length ? (
              <ul className="divide-y divide-zinc-100">
                {events.map((event) => (
                  <li key={event.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-zinc-500">
                        {formatEventDate(event)} · {CATEGORY_LABELS[event.category]}
                      </p>
                      <h3 className="mt-1 font-semibold">{event.title}</h3>
                      <p className="mt-1 line-clamp-2 text-sm text-zinc-600">{event.summary}</p>
                      <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                        event.status === 'published'
                          ? 'bg-emerald-50 text-emerald-700'
                          : event.status === 'archived'
                            ? 'bg-zinc-100 text-zinc-500'
                            : 'bg-amber-50 text-amber-700'
                      }`}>
                        {event.status}
                      </span>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setForm(formFromEvent(event))}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium hover:bg-zinc-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                      </button>
                      {event.status !== 'published' && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void updateStatus(event, 'published')}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" /> Publish
                        </button>
                      )}
                      {event.status !== 'archived' && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void updateStatus(event, 'archived')}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" /> Archive
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="p-5 text-sm text-zinc-500">No historical events found.</p>
            )}
          </section>

          <form onSubmit={saveEvent} className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">{form.id ? 'Edit event' : 'Add historical event'}</h2>
              {form.id && (
                <button
                  type="button"
                  onClick={() => setForm(emptyForm())}
                  className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear
                </button>
              )}
            </div>

            <label className="grid gap-1.5 text-sm font-medium">
              Event title
              <input required maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="min-h-10 rounded-lg border border-zinc-300 px-3 font-normal" />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-medium">
                Date precision
                <select
                  value={form.datePrecision}
                  onChange={(e) => setForm({
                    ...form,
                    datePrecision: e.target.value as BitcoinHistoryDatePrecision,
                    date: '',
                  })}
                  className="min-h-10 rounded-lg border border-zinc-300 bg-white px-3 font-normal"
                >
                  <option value="day">Exact day</option>
                  <option value="month">Month only</option>
                  <option value="year">Year only</option>
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Event date
                <input
                  required
                  type={dateType}
                  inputMode={form.datePrecision === 'year' ? 'numeric' : undefined}
                  maxLength={form.datePrecision === 'year' ? 4 : undefined}
                  pattern={form.datePrecision === 'year' ? '[0-9]{4}' : undefined}
                  placeholder={form.datePrecision === 'year' ? 'YYYY' : undefined}
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="min-h-10 rounded-lg border border-zinc-300 px-3 font-normal"
                />
              </label>
            </div>

            <label className="grid gap-1.5 text-sm font-medium">
              Category
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as BitcoinHistoryCategory })} className="min-h-10 rounded-lg border border-zinc-300 bg-white px-3 font-normal">
                {BITCOIN_HISTORY_CATEGORIES.map((category) => <option key={category} value={category}>{CATEGORY_LABELS[category]}</option>)}
              </select>
            </label>

            <label className="grid gap-1.5 text-sm font-medium">
              Documented facts
              <textarea required maxLength={1200} rows={3} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} className="rounded-lg border border-zinc-300 p-3 font-normal" />
            </label>

            <label className="grid gap-1.5 text-sm font-medium">
              Historical significance / interpretation
              <textarea maxLength={1200} rows={3} value={form.historicalContext} onChange={(e) => setForm({ ...form, historicalContext: e.target.value })} className="rounded-lg border border-zinc-300 p-3 font-normal" />
            </label>

            <label className="grid gap-1.5 text-sm font-medium">
              Source links
              <span className="text-xs font-normal text-zinc-500">One per line: source title | https://… (1–5 links)</span>
              <textarea required rows={3} value={form.sourceLinks} onChange={(e) => setForm({ ...form, sourceLinks: e.target.value })} className="rounded-lg border border-zinc-300 p-3 font-mono text-xs font-normal" />
            </label>

            <label className="grid gap-1.5 text-sm font-medium">
              Publication status
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as BitcoinHistoryStatus })} className="min-h-10 rounded-lg border border-zinc-300 bg-white px-3 font-normal">
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
            </label>

            <button type="submit" disabled={saving} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50">
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Saving…' : form.id ? 'Save changes' : 'Create event'}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
