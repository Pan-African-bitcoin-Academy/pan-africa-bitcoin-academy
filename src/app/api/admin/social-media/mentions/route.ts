import { NextRequest, NextResponse } from 'next/server';
import { attachRefresh, requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';
import { ALL_PLATFORMS, SocialPlatform } from '@/lib/social/platforms';

function normalizeUsername(raw: string): string {
  const cleaned = raw.trim().replace(/^@+/, '').replace(/\s+/g, '');
  return cleaned ? `@${cleaned}` : '';
}

export async function GET(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [{ data: mentions }, { data: lists }] = await Promise.all([
    supabaseAdmin
      .from('social_mentions')
      .select('*')
      .order('platform', { ascending: true })
      .order('display_name', { ascending: true }),
    supabaseAdmin
      .from('social_mention_lists')
      .select('*')
      .order('name', { ascending: true }),
  ]);

  const res = NextResponse.json({
    mentions: mentions || [],
    lists: lists || [],
  });
  attachRefresh(res, session);
  return res;
}

export async function POST(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await req.json()) as {
    entity?: 'mention' | 'list';
    displayName?: string;
    platform?: SocialPlatform;
    username?: string;
    platformAccountId?: string | null;
    notes?: string | null;
    name?: string;
    mentionIds?: string[];
  };

  if (body.entity === 'list') {
    const name = (body.name || '').trim();
    const platform = body.platform;
    const mentionIds = Array.isArray(body.mentionIds) ? body.mentionIds : [];
    if (!name || !platform || !ALL_PLATFORMS.includes(platform) || mentionIds.length === 0) {
      return NextResponse.json(
        { error: 'List name, platform, and at least one saved mention are required.' },
        { status: 400 },
      );
    }

    const { data, error } = await supabaseAdmin
      .from('social_mention_lists')
      .insert({
        name,
        platform,
        mention_ids: mentionIds,
        created_by: session.email,
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const res = NextResponse.json({ list: data });
    attachRefresh(res, session);
    return res;
  }

  const platform = body.platform;
  const displayName = (body.displayName || '').trim();
  const username = normalizeUsername(body.username || '');

  if (!platform || !ALL_PLATFORMS.includes(platform)) {
    return NextResponse.json({ error: 'Valid platform is required.' }, { status: 400 });
  }
  if (!displayName || !username) {
    return NextResponse.json(
      { error: 'Display name and username are required.' },
      { status: 400 },
    );
  }

  const { data, error } = await supabaseAdmin
    .from('social_mentions')
    .insert({
      display_name: displayName,
      platform,
      username,
      platform_account_id: body.platformAccountId?.trim() || null,
      notes: body.notes?.trim() || null,
      created_by: session.email,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const res = NextResponse.json({ mention: data });
  attachRefresh(res, session);
  return res;
}

export async function PATCH(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await req.json()) as {
    id: string;
    displayName?: string;
    username?: string;
    platformAccountId?: string | null;
    notes?: string | null;
  };

  if (!body.id) {
    return NextResponse.json({ error: 'Mention ID is required.' }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};
  if (body.displayName !== undefined) updates.display_name = body.displayName.trim();
  if (body.username !== undefined) {
    const username = normalizeUsername(body.username);
    if (!username) {
      return NextResponse.json({ error: 'Invalid username.' }, { status: 400 });
    }
    updates.username = username;
  }
  if (body.platformAccountId !== undefined) {
    updates.platform_account_id = body.platformAccountId?.trim() || null;
  }
  if (body.notes !== undefined) {
    updates.notes = body.notes?.trim() || null;
  }

  const { data, error } = await supabaseAdmin
    .from('social_mentions')
    .update(updates)
    .eq('id', body.id)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const res = NextResponse.json({ mention: data });
  attachRefresh(res, session);
  return res;
}

export async function DELETE(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const entity = searchParams.get('entity') || 'mention';
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'ID is required.' }, { status: 400 });
  }

  const table = entity === 'list' ? 'social_mention_lists' : 'social_mentions';
  const { error } = await supabaseAdmin.from(table).delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const res = NextResponse.json({ success: true });
  attachRefresh(res, session);
  return res;
}
