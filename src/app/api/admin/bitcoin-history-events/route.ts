import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { requireAdmin } from '@/lib/adminSession';
import { parseBitcoinHistoryEventInput } from '@/lib/bitcoin-history';

export async function GET(request: NextRequest) {
  const session = requireAdmin(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: events, error } = await supabaseAdmin
    .from('bitcoin_history_events')
    .select('*')
    .order('event_date', { ascending: false })
    .order('title', { ascending: true });

  if (error) {
    console.error('[Admin Bitcoin History API] Failed to load events:', error);
    return NextResponse.json({ error: 'Failed to load historical events.' }, { status: 500 });
  }

  return NextResponse.json({ events: events ?? [] });
}

export async function POST(request: NextRequest) {
  const session = requireAdmin(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const parsed = parseBitcoinHistoryEventInput(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const publishedAt = parsed.value.status === 'published' ? new Date().toISOString() : null;
  const { data: event, error } = await supabaseAdmin
    .from('bitcoin_history_events')
    .insert({ ...parsed.value, published_at: publishedAt })
    .select()
    .single();

  if (error) {
    console.error('[Admin Bitcoin History API] Failed to create event:', error);
    return NextResponse.json(
      { error: error.code === '23505' ? 'An event with this slug already exists.' : 'Failed to create event.' },
      { status: error.code === '23505' ? 409 : 500 },
    );
  }

  return NextResponse.json({ event }, { status: 201 });
}
