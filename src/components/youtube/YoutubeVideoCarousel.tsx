'use client';

import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { YouTubeVideo } from '@/lib/youtube-videos';
import { useYoutubeVideos } from '@/hooks/useYoutubeVideos';
import { YoutubeVideoCard } from './YoutubeVideoCard';

export function YoutubeVideoCarousel({ initialVideos }: { initialVideos: YouTubeVideo[] }) {
  const videos = useYoutubeVideos(initialVideos);

  if (videos.length === 0) return null;

  return (
    <section className="mb-32 space-y-8" aria-labelledby="educational-videos-heading">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-orange-300">
            Learn at your pace
          </p>
          <h2 id="educational-videos-heading" className="mt-2 text-3xl font-semibold text-zinc-50 sm:text-4xl">
            Educational Videos
          </h2>
        </div>
        <div className="hidden gap-2 sm:flex">
          <button
            type="button"
            onClick={() => document.getElementById('youtube-video-carousel')?.scrollBy({ left: -360, behavior: 'smooth' })}
            aria-label="Scroll videos left"
            className="rounded-full border border-cyan-400/30 p-2 text-cyan-200 transition hover:bg-cyan-400/10"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('youtube-video-carousel')?.scrollBy({ left: 360, behavior: 'smooth' })}
            aria-label="Scroll videos right"
            className="rounded-full border border-cyan-400/30 p-2 text-cyan-200 transition hover:bg-cyan-400/10"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div
        id="youtube-video-carousel"
        className="flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-smooth pb-3 [scrollbar-width:thin] [scrollbar-color:#52525b_transparent]"
      >
        {videos.slice(0, 8).map((video) => (
          <div key={video.video_id} className="w-[min(84vw,360px)] shrink-0 snap-start">
            <YoutubeVideoCard video={video} />
          </div>
        ))}
      </div>
      <div className="text-center">
        <Link
          href="/videos"
          className="inline-flex items-center rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-6 py-3 font-semibold text-cyan-200 transition hover:bg-cyan-400/20"
        >
          View All Videos
        </Link>
      </div>
    </section>
  );
}
