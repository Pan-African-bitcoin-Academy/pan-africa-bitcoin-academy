import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { attachRefresh, requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';
import { SocialPlatform, validatePlatformPost } from '@/lib/social/platforms';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await req.json()) as {
    action?: 'cancel' | 'update';
    mainCaption?: string;
    scheduledAt?: string | null;
    timezone?: string;
    status?: 'draft' | 'scheduled';
    targets?: Array<{
      socialAccountId: string;
      platformCaption?: string;
      platformTitle?: string;
    }>;
  };

  const { data: existing, error: fetchError } = await supabaseAdmin
    .from('social_posts')
    .select('id, status')
    .eq('id', id)
    .maybeSingle();

  if (fetchError || !existing) {
    return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
  }

  if (body.action === 'cancel') {
    if (existing.status !== 'scheduled') {
      return NextResponse.json(
        { error: 'Only scheduled posts can be cancelled.' },
        { status: 400 },
      );
    }
    await supabaseAdmin
      .from('social_posts')
      .update({ status: 'cancelled' })
      .eq('id', id);

    await supabaseAdmin
      .from('social_post_platforms')
      .update({ publishing_status: 'cancelled' })
      .eq('post_id', id)
      .eq('publishing_status', 'pending');

    await supabaseAdmin.from('social_publishing_logs').insert({
      post_id: id,
      platform: 'multi',
      action: 'cancelled',
      status: 'cancelled',
      message: `Scheduled post cancelled by ${session.email}`,
    });

    const res = NextResponse.json({ success: true, status: 'cancelled' });
    attachRefresh(res, session);
    return res;
  }

  if (!['draft', 'scheduled'].includes(existing.status)) {
    return NextResponse.json(
      { error: 'Only drafts and scheduled posts can be edited.' },
      { status: 400 },
    );
  }

  const nextStatus = body.status || (existing.status as 'draft' | 'scheduled');
  const nextCaption = body.mainCaption ?? '';

  if (nextStatus === 'scheduled') {
    if (!body.scheduledAt || Number.isNaN(new Date(body.scheduledAt).getTime())) {
      return NextResponse.json({ error: 'Valid scheduled date/time is required.' }, { status: 400 });
    }
    if (new Date(body.scheduledAt).getTime() <= Date.now()) {
      return NextResponse.json({ error: 'Scheduled time must be in the future.' }, { status: 400 });
    }
  }

  if (body.targets) {
    const accountIds = body.targets.map((t) => t.socialAccountId);
    const { data: accounts } = accountIds.length
      ? await supabaseAdmin
          .from('social_accounts')
          .select('id, platform, account_name, connection_status')
          .in('id', accountIds)
      : { data: [] };

    const accountMap = new Map((accounts || []).map((a) => [a.id, a]));

    if (nextStatus === 'scheduled') {
      const errs: string[] = [];
      for (const t of body.targets) {
        const acc = accountMap.get(t.socialAccountId);
        if (!acc || acc.connection_status !== 'connected') {
          errs.push('All selected accounts must be connected.');
          continue;
        }
        errs.push(
          ...validatePlatformPost({
            platform: acc.platform as SocialPlatform,
            caption: t.platformCaption ?? nextCaption,
            title: t.platformTitle,
            media: [],
          }),
        );
      }
      if (errs.length > 0) {
        return NextResponse.json({ error: errs[0], validationErrors: errs }, { status: 400 });
      }
    }

    await supabaseAdmin.from('social_post_platforms').delete().eq('post_id', id);

    if (body.targets.length > 0) {
      const rows = body.targets
        .filter((t) => accountMap.has(t.socialAccountId))
        .map((t) => ({
          post_id: id,
          social_account_id: t.socialAccountId,
          platform: accountMap.get(t.socialAccountId)!.platform,
          platform_caption: t.platformCaption ?? nextCaption,
          platform_title: t.platformTitle || null,
          publishing_status: 'pending',
          idempotency_key: crypto.randomUUID(),
        }));
      if (rows.length > 0) {
        await supabaseAdmin.from('social_post_platforms').insert(rows);
      }
    }
  }

  await supabaseAdmin
    .from('social_posts')
    .update({
      main_caption: nextCaption,
      status: nextStatus,
      scheduled_at:
        nextStatus === 'scheduled' && body.scheduledAt
          ? new Date(body.scheduledAt).toISOString()
          : null,
      timezone: body.timezone || 'UTC',
    })
    .eq('id', id);

  const res = NextResponse.json({ success: true, status: nextStatus });
  attachRefresh(res, session);
  return res;
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const { data: existing } = await supabaseAdmin
    .from('social_posts')
    .select('id, status')
    .eq('id', id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
  }

  if (!['draft', 'cancelled'].includes(existing.status)) {
    return NextResponse.json(
      { error: 'Only drafts and cancelled posts can be deleted.' },
      { status: 400 },
    );
  }

  const { error } = await supabaseAdmin.from('social_posts').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: 'Failed to delete post.' }, { status: 500 });
  }

  const res = NextResponse.json({ success: true });
  attachRefresh(res, session);
  return res;
}
