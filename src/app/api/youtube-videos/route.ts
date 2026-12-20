import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { data, error } = await supabase
    .from('youtube_videos')
    .select('video_id, youtube_url, title, description, thumbnail_url, status, is_featured, display_order, created_at, updated_at')
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .order('display_order', { ascending: true });

  if (error) {
    console.error('Failed to fetch published YouTube videos:', error);
    return NextResponse.json({ error: 'Failed to load videos.' }, { status: 500 });
  }

  return NextResponse.json({ videos: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
}
