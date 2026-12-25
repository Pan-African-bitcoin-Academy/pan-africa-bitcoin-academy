import { NextRequest, NextResponse } from 'next/server';
import { attachRefresh, requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';

function normalizeHashtag(raw: string): string {
  const cleaned = raw.trim().replace(/^#+/, '').replace(/\s+/g, '');
  return cleaned ? `#${cleaned}` : '';
}

export async function GET(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [{ data: categories }, { data: hashtags }, { data: groups }] = await Promise.all([
    supabaseAdmin
      .from('social_hashtag_categories')
      .select('id, name, is_default, created_at')
      .order('is_default', { ascending: false })
      .order('name', { ascending: true }),
    supabaseAdmin
      .from('social_hashtags')
      .select('id, category_id, tag, platforms, created_at, updated_at')
      .order('tag', { ascending: true }),
    supabaseAdmin
      .from('social_hashtag_groups')
      .select('id, name, hashtags, platform, created_at')
      .order('name', { ascending: true }),
  ]);

  const res = NextResponse.json({
    categories: categories || [],
    hashtags: hashtags || [],
    groups: groups || [],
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
    entity: 'category' | 'hashtag' | 'group';
    name?: string;
    tag?: string;
    categoryId?: string | null;
    platforms?: string[];
    hashtags?: string[];
    platform?: string | null;
  };

  if (body.entity === 'category') {
    const name = (body.name || '').trim();
    if (!name) {
      return NextResponse.json({ error: 'Category name is required.' }, { status: 400 });
    }
    const { data, error } = await supabaseAdmin
      .from('social_hashtag_categories')
      .insert({ name, is_default: false })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const res = NextResponse.json({ category: data });
    attachRefresh(res, session);
    return res;
  }

  if (body.entity === 'group') {
    const name = (body.name || '').trim();
    const tags = Array.isArray(body.hashtags)
      ? Array.from(new Set(body.hashtags.map(normalizeHashtag).filter(Boolean)))
      : [];
    if (!name || tags.length === 0) {
      return NextResponse.json(
        { error: 'Group name and at least one hashtag are required.' },
        { status: 400 },
      );
    }
    const { data, error } = await supabaseAdmin
      .from('social_hashtag_groups')
      .insert({
        name,
        hashtags: tags,
        platform: body.platform || null,
        created_by: session.email,
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const res = NextResponse.json({ group: data });
    attachRefresh(res, session);
    return res;
  }

  const tag = normalizeHashtag(body.tag || '');
  if (!tag || !/^#[A-Za-z0-9_]+$/.test(tag)) {
    return NextResponse.json(
      { error: 'Valid hashtag is required (letters, numbers, underscores only).' },
      { status: 400 },
    );
  }

  const { data, error } = await supabaseAdmin
    .from('social_hashtags')
    .insert({
      tag,
      category_id: body.categoryId || null,
      platforms: Array.isArray(body.platforms) ? body.platforms : [],
      created_by: session.email,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const res = NextResponse.json({ hashtag: data });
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
    tag?: string;
    categoryId?: string | null;
    platforms?: string[];
  };

  if (!body.id) {
    return NextResponse.json({ error: 'Hashtag ID is required.' }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};
  if (body.tag !== undefined) {
    const tag = normalizeHashtag(body.tag);
    if (!tag || !/^#[A-Za-z0-9_]+$/.test(tag)) {
      return NextResponse.json({ error: 'Invalid hashtag format.' }, { status: 400 });
    }
    updates.tag = tag;
  }
  if (body.categoryId !== undefined) {
    updates.category_id = body.categoryId || null;
  }
  if (body.platforms !== undefined) {
    updates.platforms = body.platforms;
  }

  const { data, error } = await supabaseAdmin
    .from('social_hashtags')
    .update(updates)
    .eq('id', body.id)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const res = NextResponse.json({ hashtag: data });
  attachRefresh(res, session);
  return res;
}

export async function DELETE(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const entity = searchParams.get('entity') || 'hashtag';
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'ID is required.' }, { status: 400 });
  }

  const table =
    entity === 'group'
      ? 'social_hashtag_groups'
      : entity === 'category'
        ? 'social_hashtag_categories'
        : 'social_hashtags';

  const { error } = await supabaseAdmin.from(table).delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const res = NextResponse.json({ success: true });
  attachRefresh(res, session);
  return res;
}
