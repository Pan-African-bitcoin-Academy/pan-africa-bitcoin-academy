import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { attachRefresh, requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';
import {
  MediaValidationInput,
  SocialPlatform,
  validatePlatformPost,
} from '@/lib/social/platforms';
import { executePostPublishing } from '@/lib/social/publishingService';
import { UploadedMediaPayload } from '@/lib/social/publishers';

interface TargetInput {
  socialAccountId: string;
  platformCaption?: string;
  platformTitle?: string;
}

export async function GET(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const filter = searchParams.get('filter');

  let query = supabaseAdmin
    .from('social_posts')
    .select(
      `
      id,
      main_caption,
      status,
      scheduled_at,
      timezone,
      created_by,
      created_at,
      updated_at,
      social_post_platforms (
        id,
        social_account_id,
        platform,
        platform_caption,
        platform_title,
        publishing_status,
        platform_post_id,
        published_url,
        error_message,
        retry_count,
        published_at,
        updated_at,
        social_accounts (
          id,
          account_name,
          account_username,
          connection_status
        )
      ),
      social_post_media (
        id,
        media_reference,
        media_type,
        mime_type,
        file_size_bytes,
        display_order
      )
    `,
    )
    .order('created_at', { ascending: false })
    .limit(50);

  if (filter === 'scheduled') {
    query = query.eq('status', 'scheduled').order('scheduled_at', { ascending: true });
  } else if (filter === 'published') {
    query = query.in('status', ['published', 'partially_published']);
  } else if (filter === 'draft') {
    query = query.eq('status', 'draft');
  } else if (filter === 'failed') {
    query = query.in('status', ['failed', 'partially_published']);
  }

  const { data: posts, error } = await query;

  if (error) {
    console.error('[social-media/posts] Failed to load posts:', error);
    return NextResponse.json({ error: 'Failed to load posts.' }, { status: 500 });
  }

  const res = NextResponse.json({ posts: posts || [] });
  attachRefresh(res, session);
  return res;
}

export async function POST(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const contentType = req.headers.get('content-type') || '';
    let mode: 'publish_now' | 'schedule' | 'draft' = 'draft';
    let mainCaption = '';
    let scheduledAt: string | null = null;
    let timezone = 'UTC';
    let idempotencyKey: string = crypto.randomUUID();
    let draftId: string | undefined;
    let targets: TargetInput[] = [];
    let publicMediaUrls: Array<{ url: string; type: 'image' | 'video' }> = [];
    const uploadedPayloads: UploadedMediaPayload[] = [];
    const mediaValidationList: MediaValidationInput[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const rawPayload = formData.get('payload');
      if (typeof rawPayload !== 'string') {
        return NextResponse.json({ error: 'Missing post payload.' }, { status: 400 });
      }
      const parsed = JSON.parse(rawPayload) as {
        mode: 'publish_now' | 'schedule' | 'draft';
        mainCaption: string;
        scheduledAt?: string | null;
        timezone?: string;
        idempotencyKey?: string;
        draftId?: string;
        targets: TargetInput[];
        publicMediaUrls?: Array<{ url: string; type: 'image' | 'video' }>;
      };
      mode = parsed.mode;
      mainCaption = parsed.mainCaption || '';
      scheduledAt = parsed.scheduledAt || null;
      timezone = parsed.timezone || 'UTC';
      idempotencyKey = parsed.idempotencyKey || idempotencyKey;
      draftId = parsed.draftId;
      targets = Array.isArray(parsed.targets) ? parsed.targets : [];
      publicMediaUrls = Array.isArray(parsed.publicMediaUrls) ? parsed.publicMediaUrls : [];

      const files = formData.getAll('files');
      for (const entry of files) {
        if (entry instanceof File && entry.size > 0) {
          const arrayBuffer = await entry.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          const isVideo = entry.type.startsWith('video/');
          const mediaType: 'image' | 'video' = isVideo ? 'video' : 'image';
          uploadedPayloads.push({
            name: entry.name,
            mimeType: entry.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
            sizeBytes: entry.size,
            type: mediaType,
            buffer,
          });
          mediaValidationList.push({
            name: entry.name,
            mimeType: entry.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
            sizeBytes: entry.size,
            type: mediaType,
          });
        }
      }
    } else {
      const body = (await req.json()) as {
        mode: 'publish_now' | 'schedule' | 'draft';
        mainCaption: string;
        scheduledAt?: string | null;
        timezone?: string;
        idempotencyKey?: string;
        draftId?: string;
        targets: TargetInput[];
        publicMediaUrls?: Array<{ url: string; type: 'image' | 'video' }>;
      };
      mode = body.mode;
      mainCaption = body.mainCaption || '';
      scheduledAt = body.scheduledAt || null;
      timezone = body.timezone || 'UTC';
      idempotencyKey = body.idempotencyKey || idempotencyKey;
      draftId = body.draftId;
      targets = Array.isArray(body.targets) ? body.targets : [];
      publicMediaUrls = Array.isArray(body.publicMediaUrls) ? body.publicMediaUrls : [];
    }

    for (const pm of publicMediaUrls) {
      if (pm.url?.trim()) {
        uploadedPayloads.push({
          name: pm.url.trim(),
          mimeType: pm.type === 'video' ? 'video/mp4' : 'image/jpeg',
          sizeBytes: 1,
          type: pm.type,
          publicUrl: pm.url.trim(),
        });
        mediaValidationList.push({
          name: pm.url.trim(),
          mimeType: pm.type === 'video' ? 'video/mp4' : 'image/jpeg',
          sizeBytes: 1,
          type: pm.type,
          publicUrl: pm.url.trim(),
        });
      }
    }

    // Prevent duplicate submission using idempotency key
    const { data: existingPost } = await supabaseAdmin
      .from('social_posts')
      .select('id, status')
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingPost) {
      return NextResponse.json(
        { error: 'Duplicate submission detected.', postId: existingPost.id },
        { status: 409 },
      );
    }

    if (mode !== 'draft' && targets.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one connected social media account.' },
        { status: 400 },
      );
    }

    if (mode === 'schedule') {
      if (!scheduledAt || Number.isNaN(new Date(scheduledAt).getTime())) {
        return NextResponse.json({ error: 'Valid scheduled date and time are required.' }, { status: 400 });
      }
      if (new Date(scheduledAt).getTime() <= Date.now()) {
        return NextResponse.json(
          { error: 'Scheduled time must be in the future.' },
          { status: 400 },
        );
      }
    }

    // Load selected accounts and verify they are active
    const accountIds = targets.map((t) => t.socialAccountId);
    const { data: accounts } = accountIds.length
      ? await supabaseAdmin
          .from('social_accounts')
          .select('id, platform, account_name, connection_status')
          .in('id', accountIds)
      : { data: [] };

    const accountMap = new Map((accounts || []).map((a) => [a.id, a]));
    const validationErrors: string[] = [];

    for (const target of targets) {
      const account = accountMap.get(target.socialAccountId);
      if (!account) {
        validationErrors.push('One of the selected accounts was not found.');
        continue;
      }
      if (mode !== 'draft' && account.connection_status !== 'connected') {
        validationErrors.push(
          `${account.account_name} (${account.platform}) is ${account.connection_status}. Reconnect before publishing.`,
        );
      }
      if (mode !== 'draft') {
        const caption = (target.platformCaption ?? mainCaption).trim();
        const errs = validatePlatformPost({
          platform: account.platform as SocialPlatform,
          caption,
          title: target.platformTitle,
          media: mediaValidationList,
          hasPublicMediaUrl: publicMediaUrls.some((u) => Boolean(u.url?.trim())),
        });
        validationErrors.push(...errs);
      }
    }

    if (validationErrors.length > 0) {
      return NextResponse.json(
        { error: validationErrors[0], validationErrors },
        { status: 400 },
      );
    }

    const initialStatus =
      mode === 'draft' ? 'draft' : mode === 'schedule' ? 'scheduled' : 'publishing';

    const { data: createdPost, error: postError } = await supabaseAdmin
      .from('social_posts')
      .insert({
        main_caption: mainCaption,
        status: initialStatus,
        scheduled_at: mode === 'schedule' ? new Date(scheduledAt!).toISOString() : null,
        timezone,
        idempotency_key: idempotencyKey,
        created_by: session.email,
      })
      .select('*')
      .single();

    if (postError || !createdPost) {
      throw new Error(postError?.message || 'Failed to create post.');
    }

    if (targets.length > 0) {
      const platformRows = targets.map((t) => {
        const account = accountMap.get(t.socialAccountId)!;
        return {
          post_id: createdPost.id,
          social_account_id: t.socialAccountId,
          platform: account.platform,
          platform_caption: t.platformCaption ?? mainCaption,
          platform_title: t.platformTitle || null,
          publishing_status: 'pending',
          idempotency_key: crypto.randomUUID(),
        };
      });

      const { error: targetInsertErr } = await supabaseAdmin
        .from('social_post_platforms')
        .insert(platformRows);

      if (targetInsertErr) {
        throw new Error(targetInsertErr.message);
      }
    }

    // Store media metadata/references ONLY (never binaries in Supabase)
    if (uploadedPayloads.length > 0) {
      const mediaRows = uploadedPayloads.map((m, index) => ({
        post_id: createdPost.id,
        media_reference: m.publicUrl ? m.publicUrl : `local:${m.name}`,
        media_type: m.type,
        mime_type: m.mimeType,
        file_size_bytes: m.sizeBytes,
        display_order: index,
      }));
      await supabaseAdmin.from('social_post_media').insert(mediaRows);
    }

    if (mode === 'publish_now') {
      if (draftId) {
        await supabaseAdmin
          .from('social_posts')
          .delete()
          .eq('id', draftId)
          .eq('status', 'draft');
      }
      const publishOutcome = await executePostPublishing(createdPost.id, uploadedPayloads);
      const res = NextResponse.json({
        postId: createdPost.id,
        status: publishOutcome.postStatus,
        results: publishOutcome.results,
      });
      attachRefresh(res, session);
      return res;
    }

    await supabaseAdmin.from('social_publishing_logs').insert({
      post_id: createdPost.id,
      platform: 'multi',
      action: mode === 'schedule' ? 'scheduled' : 'draft_saved',
      status: 'success',
      message:
        mode === 'schedule'
          ? `Scheduled for ${createdPost.scheduled_at} (${timezone}) by ${session.email}`
          : `Saved draft by ${session.email}`,
    });

    const res = NextResponse.json({
      postId: createdPost.id,
      status: createdPost.status,
    });
    attachRefresh(res, session);
    return res;
  } catch (error) {
    console.error('[social-media/posts] Error creating post:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to process post.' },
      { status: 500 },
    );
  }
}
