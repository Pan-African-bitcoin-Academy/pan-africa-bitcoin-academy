'use client';

import { useState } from 'react';
import { Play } from 'lucide-react';
import Image from 'next/image';
import { useLanguage } from '@/contexts/LanguageContext';
import { getHomeCopy } from '@/lib/translations/home';
import type { YouTubeVideo } from '@/lib/youtube-videos';

export function YoutubeVideoCard({ video }: { video: YouTubeVideo }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [embedFailed, setEmbedFailed] = useState(false);
  const { language } = useLanguage();
  const copy = getHomeCopy(language).youtube_videos;

  return (
    <article className="overflow-hidden rounded-xl border border-cyan-400/20 bg-zinc-900/80 shadow-[0_0_24px_rgba(34,211,238,0.06)]">
      <div className="relative aspect-video bg-zinc-950">
        {isPlaying && !embedFailed ? (
          <iframe
            className="absolute inset-0 h-full w-full"
            src={`https://www.youtube-nocookie.com/embed/${video.video_id}?autoplay=1&rel=0`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            onError={() => setEmbedFailed(true)}
          />
        ) : isPlaying ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center">
            <p className="text-sm text-zinc-300">{copy.embed_blocked}</p>
            <a
              href={video.youtube_url}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-black transition hover:bg-orange-400"
            >
              {copy.watch_youtube}
            </a>
          </div>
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
              onClick={() => {
                setEmbedFailed(false);
                setIsPlaying(true);
              }}
              className="absolute inset-0 flex items-center justify-center bg-black/25 transition hover:bg-black/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-orange-400"
              aria-label={`${copy.play_video} ${video.title}`}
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
        {isPlaying && !embedFailed && (
          <a
            href={video.youtube_url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block text-sm font-medium text-cyan-300 underline underline-offset-4 hover:text-cyan-200"
          >
            {copy.watch_youtube_help}
          </a>
        )}
      </div>
    </article>
  );
}
