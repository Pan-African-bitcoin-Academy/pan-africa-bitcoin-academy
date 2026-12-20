'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { getHomeCopy } from '@/lib/translations/home';
import type { YouTubeVideo } from '@/lib/youtube-videos';
import { useYoutubeVideos } from '@/hooks/useYoutubeVideos';
import { YoutubeVideoCard } from './YoutubeVideoCard';

export function YoutubeVideoCarousel({ initialVideos }: { initialVideos: YouTubeVideo[] }) {
  const videos = useYoutubeVideos(initialVideos);
  const { language } = useLanguage();
  const copy = getHomeCopy(language).youtube_videos;
  const carouselRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isManuallyPaused, setIsManuallyPaused] = useState(false);
  const shouldPause = isPaused || isManuallyPaused;

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const intervalId = window.setInterval(() => {
      if (shouldPause) return;
      const carousel = carouselRef.current;
      if (!carousel || document.hidden || carousel.scrollWidth <= carousel.clientWidth) return;

      const maxScroll = carousel.scrollWidth - carousel.clientWidth;
      if (carousel.scrollLeft >= maxScroll - 8) {
        carousel.scrollTo({ left: 0, behavior: 'smooth' });
        return;
      }

      const card = carousel.firstElementChild;
      const gap = Number.parseFloat(window.getComputedStyle(carousel).columnGap) || 0;
      const step = card instanceof HTMLElement ? card.offsetWidth + gap : 360;
      carousel.scrollTo({ left: Math.min(carousel.scrollLeft + step, maxScroll), behavior: 'smooth' });
    }, 4500);

    return () => window.clearInterval(intervalId);
  }, [shouldPause]);

  if (videos.length === 0) return null;

  return (
    <section
      className="mb-32 space-y-8"
      aria-labelledby="youtube-videos-heading"
      aria-roledescription="carousel"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsPaused(false);
      }}
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-orange-300">
            {copy.from_channel}
          </p>
          <h2 id="youtube-videos-heading" className="mt-2 text-3xl font-semibold text-zinc-50 sm:text-4xl">
            {copy.heading}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => carouselRef.current?.scrollBy({ left: -360, behavior: 'smooth' })}
            aria-label={copy.scroll_left}
            className="hidden rounded-full border border-cyan-400/30 p-2 text-cyan-200 transition hover:bg-cyan-400/10 sm:inline-flex"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => carouselRef.current?.scrollBy({ left: 360, behavior: 'smooth' })}
            aria-label={copy.scroll_right}
            className="hidden rounded-full border border-cyan-400/30 p-2 text-cyan-200 transition hover:bg-cyan-400/10 sm:inline-flex"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setIsManuallyPaused((paused) => !paused)}
            aria-label={isManuallyPaused ? copy.resume_auto : copy.pause_auto}
            className="rounded-full border border-cyan-400/30 p-2 text-cyan-200 transition hover:bg-cyan-400/10"
          >
            {isManuallyPaused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
          </button>
        </div>
      </div>
      <div
        ref={carouselRef}
        id="youtube-video-carousel"
        role="region"
        aria-label={copy.carousel_label}
        aria-live="off"
        onTouchStart={() => setIsPaused(true)}
        onTouchEnd={() => setIsPaused(false)}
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
          {copy.view_all}
        </Link>
      </div>
    </section>
  );
}
