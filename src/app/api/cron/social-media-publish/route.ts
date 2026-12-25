import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { executePostPublishing } from '@/lib/social/publishingService';

export const runtime = 'nodejs';
export const maxDuration = 60;

function isAuthorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = req.headers.get('authorization') || '';
  const expected = `Bearer ${secret || ''}`;
  if (!secret || authorization.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(authorization), Buffer.from(expected));
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const nowIso = new Date().toISOString();
  const { data: duePosts, error } = await supabaseAdmin
    .from('social_posts')
    .select('id, scheduled_at')
    .eq('status', 'scheduled')
    .lte('scheduled_at', nowIso)
    .order('scheduled_at', { ascending: true })
    .limit(5);

  if (error) {
    console.error('[cron/social-media-publish] Failed to query due posts:', error);
    return NextResponse.json({ error: 'Failed to load scheduled posts.' }, { status: 500 });
  }

  const processed: Array<{ postId: string; status: string }> = [];

  for (const post of duePosts || []) {
    try {
      const outcome = await executePostPublishing(post.id);
      processed.push({ postId: post.id, status: outcome.postStatus });
    } catch (err) {
      console.error(`[cron/social-media-publish] Error processing post ${post.id}:`, err);
      processed.push({ postId: post.id, status: 'failed' });
    }
  }

  return NextResponse.json({
    ok: true,
    processedCount: processed.length,
    processed,
  });
}
