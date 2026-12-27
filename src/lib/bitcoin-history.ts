export const BITCOIN_HISTORY_CATEGORIES = [
  'protocol-network',
  'payments-adoption',
  'markets-institutions',
  'security-custody',
  'regulation-policy',
  'market-shocks',
] as const;

export type BitcoinHistoryCategory = (typeof BITCOIN_HISTORY_CATEGORIES)[number];
export type BitcoinHistoryDatePrecision = 'day' | 'month' | 'year';
export type BitcoinHistoryStatus = 'draft' | 'published' | 'archived';

export interface BitcoinHistorySource {
  label: string;
  url: string;
}

export interface BitcoinHistoryEvent {
  id: string;
  slug: string;
  title: string;
  event_date: string;
  date_precision: BitcoinHistoryDatePrecision;
  category: BitcoinHistoryCategory;
  summary: string;
  historical_context: string;
  source_links: BitcoinHistorySource[];
  status: BitcoinHistoryStatus;
}

export interface BitcoinHistoryEventInput extends Omit<BitcoinHistoryEvent, 'id' | 'slug'> {
  slug?: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CATEGORY_SET = new Set<string>(BITCOIN_HISTORY_CATEGORIES);

function isBitcoinHistoryCategory(value: unknown): value is BitcoinHistoryCategory {
  return typeof value === 'string' && CATEGORY_SET.has(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isValidPrecisionDate(value: string, precision: BitcoinHistoryDatePrecision) {
  if (precision === 'year') return value.endsWith('-01-01');
  if (precision === 'month') return value.endsWith('-01');
  return true;
}

function createSlug(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
}

export function parseBitcoinHistoryEventInput(
  input: unknown,
):
  | { success: true; value: BitcoinHistoryEventInput }
  | { success: false; error: string } {
  if (!isRecord(input)) {
    return { success: false, error: 'Provide a valid event object.' };
  }

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const summary = typeof input.summary === 'string' ? input.summary.trim() : '';
  const historicalContext =
    typeof input.historical_context === 'string' ? input.historical_context.trim() : '';
  const precision = input.date_precision;
  const date = input.event_date;
  const category = input.category;
  const status = input.status ?? 'draft';

  if (!title || title.length > 160) {
    return { success: false, error: 'Title is required and must be 160 characters or fewer.' };
  }
  if (!isValidDate(date)) {
    return { success: false, error: 'Enter a valid event date.' };
  }
  if (precision !== 'day' && precision !== 'month' && precision !== 'year') {
    return { success: false, error: 'Choose day, month, or year date precision.' };
  }
  if (!isValidPrecisionDate(date, precision)) {
    return {
      success: false,
      error: precision === 'year'
        ? 'Year-precision dates must use January 1 as their stored date.'
        : 'Month-precision dates must use the first day of the month as their stored date.',
    };
  }
  if (!isBitcoinHistoryCategory(category)) {
    return { success: false, error: 'Choose one of the available historical categories.' };
  }
  if (!summary || summary.length > 1200) {
    return { success: false, error: 'A factual summary is required (maximum 1,200 characters).' };
  }
  if (historicalContext.length > 1200) {
    return { success: false, error: 'Historical context must be 1,200 characters or fewer.' };
  }
  if (status !== 'draft' && status !== 'published' && status !== 'archived') {
    return { success: false, error: 'Choose draft, published, or archived status.' };
  }
  if (!Array.isArray(input.source_links) || input.source_links.length < 1 || input.source_links.length > 5) {
    return { success: false, error: 'Add between one and five source links.' };
  }

  const sourceLinks: BitcoinHistorySource[] = [];
  for (const [index, rawSource] of input.source_links.entries()) {
    if (!isRecord(rawSource)) {
      return { success: false, error: `Source ${index + 1} must include a label and URL.` };
    }

    const label = typeof rawSource.label === 'string' ? rawSource.label.trim() : '';
    const url = typeof rawSource.url === 'string' ? rawSource.url.trim() : '';
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return { success: false, error: `Source ${index + 1} must be a valid HTTPS URL.` };
    }

    if (!label || label.length > 160 || parsedUrl.protocol !== 'https:') {
      return { success: false, error: `Source ${index + 1} needs a label and a valid HTTPS URL.` };
    }
    sourceLinks.push({ label, url: parsedUrl.toString() });
  }

  const slugInput = typeof input.slug === 'string' ? input.slug.trim() : '';
  const slug = createSlug(slugInput || title);
  if (!slug) {
    return { success: false, error: 'Event title must contain letters or numbers.' };
  }

  return {
    success: true,
    value: {
      slug,
      title,
      event_date: date,
      date_precision: precision,
      category,
      summary,
      historical_context: historicalContext,
      source_links: sourceLinks,
      status,
    },
  };
}
