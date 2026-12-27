import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

export async function GET() {
  const { data: events, error } = await supabaseAdmin
    .from('bitcoin_history_events')
    .select(
      'id, slug, title, event_date, date_precision, category, summary, historical_context, source_links, status',
    )
    .eq('status', 'published')
    .order('event_date', { ascending: true })
    .order('title', { ascending: true });

  if (error) {
    console.error('[Bitcoin History API] Failed to load published timeline events:', error);
    return NextResponse.json(
      { error: 'Bitcoin historical events are temporarily unavailable.' },
      { status: 502 },
    );
  }

  return NextResponse.json(
    { events: events ?? [] },
    { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' } },
  );
}
