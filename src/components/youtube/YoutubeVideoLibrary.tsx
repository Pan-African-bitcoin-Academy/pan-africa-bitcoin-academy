'use client';

import type { YouTubeVideo } from '@/lib/youtube-videos';
import { useYoutubeVideos } from '@/hooks/useYoutubeVideos';
import { YoutubeVideoCard } from './YoutubeVideoCard';

export function YoutubeVideoLibrary({ initialVideos }: { initialVideos: YouTubeVideo[] }) {
  const videos = useYoutubeVideos(initialVideos);

  if (videos.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 px-6 py-14 text-center text-zinc-400">
        New educational videos are coming soon. Please check back later.
      </div>
    );
  }

  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {videos.map((video) => (
        <YoutubeVideoCard key={video.video_id} video={video} />
      ))}
    </div>
  );
}
