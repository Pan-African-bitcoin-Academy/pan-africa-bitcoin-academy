import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';
import { extractYouTubeVideoId, type YouTubeVideoStatus } from '@/lib/youtube-videos';

export const dynamic = 'force-dynamic';

interface ImportedVideo {
  video_id: string;
  youtube_url: string;
  title: string;
  description: string;
  thumbnail_url: string;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([a-f\d]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)));
}

function getMetaContent(html: string, name: string): string {
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = new Map<string, string>();
    for (const attribute of tag[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      attributes.set(attribute[1].toLowerCase(), attribute[2] ?? attribute[3] ?? attribute[4] ?? '');
    }

    if (
      attributes.get('property')?.toLowerCase() === name.toLowerCase() ||
      attributes.get('name')?.toLowerCase() === name.toLowerCase()
    ) {
      return decodeHtml(attributes.get('content') ?? '');
    }
  }
  return '';
}

async function getYouTubeMetadata(url: string): Promise<ImportedVideo> {
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) {
    throw new Error('Enter a valid YouTube video URL.');
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const oembedResponse = await fetch(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
    { signal: AbortSignal.timeout(10000), cache: 'no-store' },
  );
  if (!oembedResponse.ok) {
    throw new Error('YouTube could not provide metadata for this video. Check that the video is public or unlisted.');
  }

  const oembed = (await oembedResponse.json()) as { title?: string; thumbnail_url?: string };
  if (!oembed.title || !oembed.thumbnail_url) {
    throw new Error('YouTube returned incomplete video metadata.');
  }

  let description = '';
  const pageResponse = await fetch(canonicalUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PBAEducationVideos/1.0)' },
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });
  if (pageResponse.ok) {
    const html = await pageResponse.text();
    description = getMetaContent(html, 'og:description') || getMetaContent(html, 'description');
    if (!description) {
      const shortDescription = html.match(/"shortDescription"\s*:\s*("(?:\\.|[^"\\])*")/);
      if (shortDescription) {
        try {
          description = JSON.parse(shortDescription[1]) as string;
        } catch (error) {
          console.warn('Unable to decode YouTube video description:', error);
          description = '';
        }
      }
    }
  }

  return {
    video_id: videoId,
    youtube_url: canonicalUrl,
    title: oembed.title.slice(0, 500),
    description: description.slice(0, 5000),
    thumbnail_url: oembed.thumbnail_url,
  };
}

export async function GET(request: NextRequest) {
  if (!requireAdmin(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin
    .from('youtube_videos')
    .select('*')
    .order('created_at', { ascending: false })
    .order('display_order', { ascending: true });

  if (error) {
    console.error('Failed to fetch YouTube videos:', error);
    return NextResponse.json({ error: 'Failed to load YouTube videos.' }, { status: 500 });
  }

  return NextResponse.json({ videos: data ?? [] });
}

export async function POST(request: NextRequest) {
  if (!requireAdmin(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  if (body.action === 'import') {
    if (typeof body.url !== 'string' || body.url.length > 2048) {
      return NextResponse.json({ error: 'Enter a valid YouTube video URL.' }, { status: 400 });
    }
    try {
      const video = await getYouTubeMetadata(body.url);
      const { data: existing, error } = await supabaseAdmin
        .from('youtube_videos')
        .select('video_id')
        .eq('video_id', video.video_id)
        .maybeSingle();

      if (error) {
        console.error('Failed to check for duplicate YouTube video:', error);
        return NextResponse.json({ error: 'Could not verify whether this video was imported already.' }, { status: 500 });
      }
      if (existing) {
        return NextResponse.json({ error: 'This YouTube video has already been imported.' }, { status: 409 });
      }
      return NextResponse.json({ video });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to import video metadata.';
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  if (body.action !== 'save') {
    return NextResponse.json({ error: 'Unsupported video action.' }, { status: 400 });
  }

  const { video_id, youtube_url, title, description, thumbnail_url, status } = body;
  if (
    typeof video_id !== 'string' ||
    typeof youtube_url !== 'string' ||
    extractYouTubeVideoId(youtube_url) !== video_id ||
    typeof title !== 'string' ||
    !title.trim() ||
    title.length > 500 ||
    typeof description !== 'string' ||
    description.length > 5000 ||
    typeof thumbnail_url !== 'string' ||
    !/^https:\/\/(i\.ytimg\.com|img\.youtube\.com)\//.test(thumbnail_url) ||
    (status !== 'draft' && status !== 'published')
  ) {
    return NextResponse.json({ error: 'Invalid video details.' }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from('youtube_videos')
    .insert({
      video_id,
      youtube_url,
      title: title.trim(),
      description,
      thumbnail_url,
      status: status as YouTubeVideoStatus,
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'This YouTube video has already been imported.' }, { status: 409 });
    }
    console.error('Failed to save YouTube video:', error);
    return NextResponse.json({ error: 'Failed to save YouTube video.' }, { status: 500 });
  }

  return NextResponse.json({ video: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  if (!requireAdmin(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  if (typeof body.video_id !== 'string') {
    return NextResponse.json({ error: 'A video ID is required.' }, { status: 400 });
  }

  const updates: Record<string, string | boolean | number> = {
    updated_at: new Date().toISOString(),
  };
  if (body.status === 'draft' || body.status === 'published') updates.status = body.status;
  if (typeof body.is_featured === 'boolean') updates.is_featured = body.is_featured;
  if (typeof body.display_order === 'number' && Number.isInteger(body.display_order)) {
    updates.display_order = body.display_order;
  }
  if (Object.keys(updates).length === 1) {
    return NextResponse.json({ error: 'No valid video changes were provided.' }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from('youtube_videos')
    .update(updates)
    .eq('video_id', body.video_id)
    .select()
    .maybeSingle();

  if (error) {
    console.error('Failed to update YouTube video:', error);
    return NextResponse.json({ error: 'Failed to update YouTube video.' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'Video not found.' }, { status: 404 });

  return NextResponse.json({ video: data });
}

export async function DELETE(request: NextRequest) {
  if (!requireAdmin(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const videoId = request.nextUrl.searchParams.get('video_id');
  if (!videoId) return NextResponse.json({ error: 'A video ID is required.' }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from('youtube_videos')
    .delete()
    .eq('video_id', videoId)
    .select('video_id')
    .maybeSingle();

  if (error) {
    console.error('Failed to remove YouTube video:', error);
    return NextResponse.json({ error: 'Failed to remove YouTube video.' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'Video not found.' }, { status: 404 });

  return NextResponse.json({ success: true });
}
