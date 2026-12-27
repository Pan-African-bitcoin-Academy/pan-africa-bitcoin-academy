import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { requireAdmin } from '@/lib/adminSession';
import { parseBitcoinHistoryEventInput } from '@/lib/bitcoin-history';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const session = requireAdmin(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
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

  const { data: existingEvent, error: existingError } = await supabaseAdmin
    .from('bitcoin_history_events')
    .select('published_at')
    .eq('id', id)
    .maybeSingle();

  if (existingError) {
    console.error('[Admin Bitcoin History API] Failed to read event before update:', existingError);
    return NextResponse.json({ error: 'Failed to update historical event.' }, { status: 500 });
  }
  if (!existingEvent) {
    return NextResponse.json({ error: 'Historical event not found.' }, { status: 404 });
  }

  const publishedAt =
    parsed.value.status === 'published'
      ? existingEvent.published_at ?? new Date().toISOString()
      : null;
  const { data: event, error } = await supabaseAdmin
    .from('bitcoin_history_events')
    .update({ ...parsed.value, published_at: publishedAt, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();

  if (error) {
    console.error('[Admin Bitcoin History API] Failed to update event:', error);
    return NextResponse.json(
      { error: error.code === '23505' ? 'An event with this slug already exists.' : 'Failed to update event.' },
      { status: error.code === '23505' ? 409 : 500 },
    );
  }

  return NextResponse.json({ event });
}
