'use client';

import { useState } from 'react';
import { Play } from 'lucide-react';
import Image from 'next/image';
import type { YouTubeVideo } from '@/lib/youtube-videos';

export function YoutubeVideoCard({ video }: { video: YouTubeVideo }) {
  const [isPlaying, setIsPlaying] = useState(false);

  return (
    <article className="overflow-hidden rounded-xl border border-cyan-400/20 bg-zinc-900/80 shadow-[0_0_24px_rgba(34,211,238,0.06)]">
      <div className="relative aspect-video bg-zinc-950">
        {isPlaying ? (
          <iframe
            className="absolute inset-0 h-full w-full"
            src={`https://www.youtube-nocookie.com/embed/${video.video_id}?autoplay=1&rel=0`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <>
            <Image
              src={video.thumbnail_url}
              alt=""
              width={1280}
              height={720}
              unoptimized
              className="h-full w-full object-cover"
              loading="lazy"
            />
            <button
              type="button"
              onClick={() => setIsPlaying(true)}
              className="absolute inset-0 flex items-center justify-center bg-black/25 transition hover:bg-black/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-orange-400"
              aria-label={`Play ${video.title}`}
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-orange-500 text-white shadow-lg transition hover:scale-105">
                <Play className="ml-1 h-6 w-6 fill-current" aria-hidden="true" />
              </span>
            </button>
          </>
        )}
      </div>
      <div className="p-4 sm:p-5">
        <h3 className="line-clamp-2 text-base font-semibold text-zinc-100 sm:text-lg">
          {video.title}
        </h3>
        {video.description && (
          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-400">
            {video.description}
          </p>
        )}
      </div>
    </article>
  );
}
