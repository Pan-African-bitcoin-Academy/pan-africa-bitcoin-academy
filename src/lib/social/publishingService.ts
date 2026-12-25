import 'server-only';
import crypto from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase';
import { ensureValidAccessToken, SocialAccountRow } from './oauth';
import { publishToPlatform, UploadedMediaPayload } from './publishers';
import { PostStatus } from './platforms';

export interface PlatformAttemptResult {
  postPlatformId: string;
  socialAccountId: string;
  platform: string;
  accountName: string;
  status: 'published' | 'failed';
  platformPostId: string | null;
  publishedUrl: string | null;
  errorMessage: string | null;
}

/**
 * Publishes all pending (or failed, when retrying) platform targets for a post.
 * Prevents duplicate publishing by atomically claiming each target row.
 */
export async function executePostPublishing(
  postId: string,
  mediaPayloads: UploadedMediaPayload[] = [],
  options: { onlyFailed?: boolean } = {},
): Promise<{
  postStatus: PostStatus;
  results: PlatformAttemptResult[];
}> {
  const allowedStatuses = options.onlyFailed ? ['failed'] : ['pending', 'failed'];

  const { data: targets, error: targetsError } = await supabaseAdmin
    .from('social_post_platforms')
    .select('*')
    .eq('post_id', postId)
    .in('publishing_status', allowedStatuses);

  if (targetsError) {
    throw new Error(`Failed to load post platform targets: ${targetsError.message}`);
  }

  if (!targets || targets.length === 0) {
    const postStatus = await recomputePostStatus(postId);
    return { postStatus, results: [] };
  }

  await supabaseAdmin
    .from('social_posts')
    .update({ status: 'publishing' })
    .eq('id', postId);

  const accountIds = Array.from(new Set(targets.map((t) => t.social_account_id)));
  const { data: accounts, error: accError } = await supabaseAdmin
    .from('social_accounts')
    .select('*')
    .in('id', accountIds);

  if (accError) {
    throw new Error(`Failed to load target accounts: ${accError.message}`);
  }

  const accountMap = new Map<string, SocialAccountRow>(
    ((accounts || []) as SocialAccountRow[]).map((a) => [a.id, a]),
  );

  // If no in-memory buffers were provided (e.g., scheduled cron), load public URL media references
  let resolvedMedia = mediaPayloads;
  if (resolvedMedia.length === 0) {
    const { data: mediaRefs } = await supabaseAdmin
      .from('social_post_media')
      .select('media_reference, media_type, mime_type, file_size_bytes')
      .eq('post_id', postId)
      .order('display_order', { ascending: true });

    resolvedMedia = (mediaRefs || [])
      .filter((m) => m.media_reference.startsWith('http://') || m.media_reference.startsWith('https://'))
      .map((m) => ({
        name: 'media',
        mimeType: m.mime_type || (m.media_type === 'video' ? 'video/mp4' : 'image/jpeg'),
        sizeBytes: Number(m.file_size_bytes || 0),
        type: m.media_type as 'image' | 'video',
        publicUrl: m.media_reference,
      }));
  }

  const results: PlatformAttemptResult[] = [];

  for (const target of targets) {
    // Atomic claim to prevent duplicate publishing from concurrent workers/clicks
    const { data: claimed } = await supabaseAdmin
      .from('social_post_platforms')
      .update({
        publishing_status: 'publishing',
        idempotency_key: target.idempotency_key || crypto.randomUUID(),
      })
      .eq('id', target.id)
      .in('publishing_status', allowedStatuses)
      .select('*')
      .maybeSingle();

    if (!claimed) {
      continue;
    }

    const account = accountMap.get(claimed.social_account_id);
    if (!account) {
      const msg = 'Connected social account no longer exists.';
      await markTargetFailed(claimed.id, postId, claimed.platform, msg, claimed.retry_count);
      results.push({
        postPlatformId: claimed.id,
        socialAccountId: claimed.social_account_id,
        platform: claimed.platform,
        accountName: 'Unknown Account',
        status: 'failed',
        platformPostId: null,
        publishedUrl: null,
        errorMessage: msg,
      });
      continue;
    }

    try {
      const accessToken = await ensureValidAccessToken(account);
      const published = await publishToPlatform({
        account,
        accessToken,
        caption: claimed.platform_caption,
        title: claimed.platform_title,
        media: resolvedMedia,
        idempotencyKey: claimed.idempotency_key,
      });

      const publishedAt = new Date().toISOString();
      await supabaseAdmin
        .from('social_post_platforms')
        .update({
          publishing_status: 'published',
          platform_post_id: published.platformPostId,
          published_url: published.publishedUrl,
          error_message: null,
          published_at: publishedAt,
        })
        .eq('id', claimed.id);

      await supabaseAdmin.from('social_publishing_logs').insert({
        post_id: postId,
        post_platform_id: claimed.id,
        platform: claimed.platform,
        action: 'publish',
        status: 'published',
        message: `Published to ${account.account_name} (ID: ${published.platformPostId})`,
      });

      results.push({
        postPlatformId: claimed.id,
        socialAccountId: account.id,
        platform: claimed.platform,
        accountName: account.account_name,
        status: 'published',
        platformPostId: published.platformPostId,
        publishedUrl: published.publishedUrl,
        errorMessage: null,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Publishing failed.';
      await markTargetFailed(claimed.id, postId, claimed.platform, msg, claimed.retry_count);
      results.push({
        postPlatformId: claimed.id,
        socialAccountId: account.id,
        platform: claimed.platform,
        accountName: account.account_name,
        status: 'failed',
        platformPostId: null,
        publishedUrl: null,
        errorMessage: msg,
      });
    }
  }

  const postStatus = await recomputePostStatus(postId);
  return { postStatus, results };
}

async function markTargetFailed(
  postPlatformId: string,
  postId: string,
  platform: string,
  errorMessage: string,
  currentRetries: number,
) {
  await supabaseAdmin
    .from('social_post_platforms')
    .update({
      publishing_status: 'failed',
      error_message: errorMessage,
      retry_count: (currentRetries || 0) + 1,
    })
    .eq('id', postPlatformId);

  await supabaseAdmin.from('social_publishing_logs').insert({
    post_id: postId,
    post_platform_id: postPlatformId,
    platform,
    action: 'publish',
    status: 'failed',
    message: errorMessage,
  });
}

export async function recomputePostStatus(postId: string): Promise<PostStatus> {
  const { data: allTargets } = await supabaseAdmin
    .from('social_post_platforms')
    .select('publishing_status')
    .eq('post_id', postId);

  const statuses = (allTargets || []).map((t) => t.publishing_status);
  let nextStatus: PostStatus = 'failed';

  if (statuses.length === 0) {
    nextStatus = 'failed';
  } else if (statuses.every((s) => s === 'published')) {
    nextStatus = 'published';
  } else if (statuses.every((s) => s === 'cancelled')) {
    nextStatus = 'cancelled';
  } else if (statuses.some((s) => s === 'published') && statuses.some((s) => s === 'failed')) {
    nextStatus = 'partially_published';
  } else if (statuses.some((s) => s === 'publishing')) {
    nextStatus = 'publishing';
  } else if (statuses.every((s) => s === 'pending')) {
    nextStatus = 'scheduled';
  } else if (statuses.some((s) => s === 'published')) {
    nextStatus = 'partially_published';
  } else {
    nextStatus = 'failed';
  }

  await supabaseAdmin.from('social_posts').update({ status: nextStatus }).eq('id', postId);
  return nextStatus;
}
