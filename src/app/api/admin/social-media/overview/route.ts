import { NextRequest, NextResponse } from 'next/server';
import { attachRefresh, requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';

export async function GET(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [
    { count: connectedAccounts },
    { count: publishedPosts },
    { count: scheduledPosts },
    { count: draftPosts },
    { count: failedAttempts },
    { data: upcomingScheduled },
    { data: recentActivity },
  ] = await Promise.all([
    supabaseAdmin
      .from('social_accounts')
      .select('*', { count: 'exact', head: true })
      .eq('connection_status', 'connected'),
    supabaseAdmin
      .from('social_posts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'published'),
    supabaseAdmin
      .from('social_posts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'scheduled'),
    supabaseAdmin
      .from('social_posts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'draft'),
    supabaseAdmin
      .from('social_post_platforms')
      .select('*', { count: 'exact', head: true })
      .eq('publishing_status', 'failed'),
    supabaseAdmin
      .from('social_posts')
      .select(
        'id, main_caption, status, scheduled_at, timezone, created_at, social_post_platforms(id, platform, publishing_status, social_accounts(account_name))',
      )
      .eq('status', 'scheduled')
      .order('scheduled_at', { ascending: true })
      .limit(5),
    supabaseAdmin
      .from('social_publishing_logs')
      .select('id, post_id, platform, action, status, message, created_at')
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  const res = NextResponse.json({
    stats: {
      connectedAccounts: connectedAccounts || 0,
      publishedPosts: publishedPosts || 0,
      scheduledPosts: scheduledPosts || 0,
      draftPosts: draftPosts || 0,
      failedAttempts: failedAttempts || 0,
    },
    upcomingScheduled: upcomingScheduled || [],
    recentActivity: recentActivity || [],
  });
  attachRefresh(res, session);
  return res;
}
