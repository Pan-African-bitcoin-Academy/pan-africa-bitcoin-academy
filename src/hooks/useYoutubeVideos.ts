'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/youtube-videos-client';
import type { YouTubeVideo } from '@/lib/youtube-videos';

export function useYoutubeVideos(initialVideos: YouTubeVideo[]) {
  const [videos, setVideos] = useState(initialVideos);

  useEffect(() => {
    setVideos(initialVideos);
  }, [initialVideos]);

  useEffect(() => {
    const channel = supabaseBrowser
      .channel('published-youtube-videos')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'youtube_videos' },
        async () => {
          try {
            const response = await fetch('/api/youtube-videos', { cache: 'no-store' });
            if (!response.ok) {
              console.error('Failed to refresh published YouTube videos:', response.status);
              return;
            }
            const data = (await response.json()) as { videos: YouTubeVideo[] };
            setVideos(data.videos);
          } catch (error) {
            console.error('Failed to refresh published YouTube videos:', error);
          }
        },
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('YouTube video live updates are unavailable:', status);
        }
      });

    return () => {
      void supabaseBrowser.removeChannel(channel);
    };
  }, []);

  return videos;
}
