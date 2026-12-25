import { NextRequest, NextResponse } from 'next/server';
import { attachRefresh, requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';
import { ensureValidAccessToken, SocialAccountRow } from '@/lib/social/oauth';
import { PLATFORM_SPECS, SocialPlatform } from '@/lib/social/platforms';

export async function POST(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await req.json()) as { mentionId: string };
  if (!body.mentionId) {
    return NextResponse.json({ error: 'Mention ID is required.' }, { status: 400 });
  }

  const { data: mention, error: mentionErr } = await supabaseAdmin
    .from('social_mentions')
    .select('*')
    .eq('id', body.mentionId)
    .maybeSingle();

  if (mentionErr || !mention) {
    return NextResponse.json({ error: 'Saved mention not found.' }, { status: 404 });
  }

  const platform = mention.platform as SocialPlatform;
  const spec = PLATFORM_SPECS[platform];

  if (!spec.supportsMentionLookup) {
    return NextResponse.json(
      {
        supported: false,
        message: spec.mentionNotes,
      },
      { status: 200 },
    );
  }

  // Official X API v2 username lookup using a connected X account
  const { data: xAccount } = await supabaseAdmin
    .from('social_accounts')
    .select('*')
    .eq('platform', 'x')
    .eq('connection_status', 'connected')
    .limit(1)
    .maybeSingle();

  if (!xAccount) {
    return NextResponse.json(
      {
        supported: true,
        resolved: false,
        message: 'Connect an X account first to look up X usernames via the official X API.',
      },
      { status: 200 },
    );
  }

  try {
    const token = await ensureValidAccessToken(xAccount as SocialAccountRow);
    const cleanUsername = String(mention.username).replace(/^@+/, '');
    const lookupRes = await fetch(
      `https://api.twitter.com/2/users/by/username/${encodeURIComponent(cleanUsername)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    const lookupJson = (await lookupRes.json()) as {
      data?: { id: string; name: string; username: string };
      errors?: Array<{ detail?: string }>;
    };

    if (!lookupRes.ok || !lookupJson.data?.id) {
      const detail =
        lookupJson.errors?.[0]?.detail || `Could not find @${cleanUsername} on X.`;
      return NextResponse.json({
        supported: true,
        resolved: false,
        message: detail,
      });
    }

    const { data: updated } = await supabaseAdmin
      .from('social_mentions')
      .update({
        platform_account_id: lookupJson.data.id,
        display_name: lookupJson.data.name || mention.display_name,
        username: `@${lookupJson.data.username}`,
      })
      .eq('id', mention.id)
      .select('*')
      .single();

    const res = NextResponse.json({
      supported: true,
      resolved: true,
      mention: updated,
      message: `Verified @${lookupJson.data.username} (ID: ${lookupJson.data.id}).`,
    });
    attachRefresh(res, session);
    return res;
  } catch (error) {
    return NextResponse.json({
      supported: true,
      resolved: false,
      message: error instanceof Error ? error.message : 'X username lookup failed.',
    });
  }
}
