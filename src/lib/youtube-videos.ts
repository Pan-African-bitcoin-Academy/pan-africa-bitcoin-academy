export type YouTubeVideoStatus = 'draft' | 'published';

export interface YouTubeVideo {
  video_id: string;
  youtube_url: string;
  title: string;
  description: string;
  thumbnail_url: string;
  status: YouTubeVideoStatus;
  is_featured: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export function extractYouTubeVideoId(url: string): string | null {
  try {
    const parsedUrl = new URL(url);
    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
    let videoId: string | null = null;

    if (host === 'youtu.be') {
      videoId = parsedUrl.pathname.split('/').filter(Boolean)[0] ?? null;
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsedUrl.pathname === '/watch') {
        videoId = parsedUrl.searchParams.get('v');
      } else {
        const match = parsedUrl.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/);
        videoId = match?.[1] ?? null;
      }
    }

    return videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : null;
  } catch {
    return null;
  }
}
