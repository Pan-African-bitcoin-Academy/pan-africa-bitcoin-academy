import type { Metadata } from 'next';
import { YoutubeVideoLibrary } from '@/components/youtube/YoutubeVideoLibrary';
import { supabase } from '@/lib/supabase';
import type { YouTubeVideo } from '@/lib/youtube-videos';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Educational Videos',
  description: 'Watch Pan-African Bitcoin Academy educational videos about Bitcoin, self-custody, and open-source development.',
  alternates: { canonical: '/videos' },
};

async function getPublishedVideos(): Promise<YouTubeVideo[]> {
  const { data, error } = await supabase
    .from('youtube_videos')
    .select('video_id, youtube_url, title, description, thumbnail_url, status, is_featured, display_order, created_at, updated_at')
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .order('display_order', { ascending: true });

  if (error) {
    console.error('Failed to load published educational videos:', error);
    return [];
  }
  return (data ?? []) as YouTubeVideo[];
}

export default async function VideosPage() {
  const videos = await getPublishedVideos();

  return (
    <div className="relative min-h-screen overflow-hidden bg-black px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
      <div className="pointer-events-none absolute -left-40 top-0 h-96 w-96 rounded-full bg-orange-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-40 top-40 h-96 w-96 rounded-full bg-cyan-500/10 blur-3xl" />
      <main className="relative mx-auto max-w-7xl">
        <header className="mb-10 text-center sm:mb-14">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-orange-300">Pan-African Bitcoin Academy</p>
          <h1 className="mt-3 text-3xl font-bold text-zinc-50 sm:text-5xl">Educational Videos</h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            Explore practical lessons on Bitcoin, self-custody, and open-source development.
          </p>
        </header>
        <YoutubeVideoLibrary initialVideos={videos} />
      </main>
    </div>
  );
}
