CREATE TABLE IF NOT EXISTS public.youtube_videos (
  video_id text PRIMARY KEY CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  youtube_url text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  thumbnail_url text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  is_featured boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS youtube_videos_published_created_at_idx
  ON public.youtube_videos (created_at DESC, display_order ASC)
  WHERE status = 'published';

ALTER TABLE public.youtube_videos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_videos FROM anon, authenticated;
GRANT SELECT ON public.youtube_videos TO anon, authenticated;
GRANT ALL ON public.youtube_videos TO service_role;

DROP POLICY IF EXISTS youtube_videos_public_read ON public.youtube_videos;
CREATE POLICY youtube_videos_public_read
  ON public.youtube_videos
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'youtube_videos'
    )
  THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.youtube_videos';
  END IF;
END
$$;
