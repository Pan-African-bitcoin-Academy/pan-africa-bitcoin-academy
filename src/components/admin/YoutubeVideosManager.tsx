'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Play, Star, Trash2, Youtube } from 'lucide-react';
import Image from 'next/image';
import type { YouTubeVideo, YouTubeVideoStatus } from '@/lib/youtube-videos';

type VideoPreview = Pick<
  YouTubeVideo,
  'video_id' | 'youtube_url' | 'title' | 'description' | 'thumbnail_url'
>;

export function YoutubeVideosManager() {
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState<VideoPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyVideoId, setBusyVideoId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadVideos = useCallback(async () => {
    const response = await fetch('/api/admin/youtube-videos', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Failed to load videos.');
    setVideos(data.videos);
  }, []);

  useEffect(() => {
    loadVideos().catch((loadError: unknown) => {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load videos.');
    });
  }, [loadVideos]);

  async function importVideo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setNotice('');
    setPreview(null);
    try {
      const response = await fetch('/api/admin/youtube-videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import', url }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to import video.');
      setPreview(data.video);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Failed to import video.');
    } finally {
      setLoading(false);
    }
  }

  async function saveVideo(status: YouTubeVideoStatus) {
    if (!preview) return;
    setBusyVideoId(preview.video_id);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/youtube-videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save', ...preview, status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to save video.');
      setVideos((current) => [data.video, ...current]);
      setPreview(null);
      setUrl('');
      setNotice(status === 'published' ? 'Video published.' : 'Video saved as a draft.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save video.');
    } finally {
      setBusyVideoId(null);
    }
  }

  async function updateVideo(video: YouTubeVideo, changes: { status?: YouTubeVideoStatus; is_featured?: boolean }) {
    setBusyVideoId(video.video_id);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/youtube-videos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_id: video.video_id, ...changes }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to update video.');
      setVideos((current) => current.map((item) => item.video_id === video.video_id ? data.video : item));
      setNotice('Video updated.');
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Failed to update video.');
    } finally {
      setBusyVideoId(null);
    }
  }

  async function removeVideo(video: YouTubeVideo) {
    if (!window.confirm(`Remove "${video.title}" from the video library?`)) return;
    setBusyVideoId(video.video_id);
    setError('');
    setNotice('');
    try {
      const response = await fetch(
        `/api/admin/youtube-videos?video_id=${encodeURIComponent(video.video_id)}`,
        { method: 'DELETE' },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to remove video.');
      setVideos((current) => current.filter((item) => item.video_id !== video.video_id));
      setNotice('Video removed.');
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'Failed to remove video.');
    } finally {
      setBusyVideoId(null);
    }
  }

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7">
        <div className="mb-5 flex items-center gap-3">
          <Youtube className="h-6 w-6 text-red-400" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Import a YouTube video</h2>
            <p className="text-sm text-zinc-400">Paste a public or unlisted YouTube video URL to preview its details.</p>
          </div>
        </div>
        <form onSubmit={importVideo} className="flex flex-col gap-3 sm:flex-row">
          <label htmlFor="youtube-video-url" className="sr-only">YouTube video URL</label>
          <input
            id="youtube-video-url"
            type="url"
            required
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-black/50 px-4 py-3 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-500 focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={loading || !url.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-orange-400 to-cyan-400 px-5 py-3 font-semibold text-black transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {loading ? 'Importing...' : 'Import'}
          </button>
        </form>

        {preview && (
          <div className="mt-6 overflow-hidden rounded-xl border border-cyan-400/30 bg-black/40">
            <div className="grid sm:grid-cols-[minmax(0,320px)_1fr]">
              <Image
                src={preview.thumbnail_url}
                alt=""
                width={640}
                height={360}
                unoptimized
                className="aspect-video h-full w-full object-cover"
              />
              <div className="flex flex-col p-5">
                <h3 className="text-lg font-semibold text-zinc-100">{preview.title}</h3>
                <p className="mt-2 line-clamp-4 whitespace-pre-line text-sm text-zinc-400">
                  {preview.description || 'No description was provided by YouTube.'}
                </p>
                <div className="mt-auto flex flex-wrap gap-3 pt-5">
                  <button
                    type="button"
                    disabled={busyVideoId === preview.video_id}
                    onClick={() => saveVideo('published')}
                    className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-black transition hover:bg-orange-400 disabled:opacity-50"
                  >
                    Publish
                  </button>
                  <button
                    type="button"
                    disabled={busyVideoId === preview.video_id}
                    onClick={() => saveVideo('draft')}
                    className="rounded-lg border border-zinc-600 px-4 py-2 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50"
                  >
                    Save as Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="rounded-lg px-4 py-2 text-sm text-zinc-400 transition hover:text-zinc-200"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-200">{notice}</p>}

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-zinc-100">Videos</h2>
          <span className="text-sm text-zinc-500">{videos.length} total</span>
        </div>
        {videos.length === 0 ? (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 px-5 py-10 text-center text-zinc-400">
            No YouTube videos have been added yet.
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {videos.map((video) => {
              const isBusy = busyVideoId === video.video_id;
              return (
                <article key={video.video_id} className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/50 sm:flex">
                  <Image
                    src={video.thumbnail_url}
                    alt=""
                    width={640}
                    height={360}
                    unoptimized
                    className="aspect-video w-full object-cover sm:h-40 sm:w-64 sm:shrink-0"
                  />
                  <div className="flex min-w-0 flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="line-clamp-2 font-semibold text-zinc-100">{video.title}</h3>
                        <p className="mt-1 text-xs text-zinc-500">
                          {new Date(video.created_at).toLocaleDateString()} · {video.status === 'published' ? 'Published' : 'Draft'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateVideo(video, { is_featured: !video.is_featured })}
                        aria-label={video.is_featured ? 'Remove featured status' : 'Feature this video'}
                        title={video.is_featured ? 'Featured' : 'Not featured'}
                        className={`shrink-0 rounded-lg p-2 transition disabled:opacity-50 ${video.is_featured ? 'text-orange-300 hover:bg-orange-400/10' : 'text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200'}`}
                      >
                        <Star className={`h-4 w-4 ${video.is_featured ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateVideo(video, { status: video.status === 'published' ? 'draft' : 'published' })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-cyan-400/50 hover:text-cyan-200 disabled:opacity-50"
                      >
                        {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                        {video.status === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => removeVideo(video)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-red-300 transition hover:bg-red-500/10 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
