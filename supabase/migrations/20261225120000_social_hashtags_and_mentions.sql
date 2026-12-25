-- Hashtag Library, Hashtag Groups, Saved Mentions, and Mention Lists
-- for Pan-African Bitcoin Academy Social Media Manager

CREATE TABLE IF NOT EXISTS public.social_hashtag_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.social_hashtag_categories (name, is_default)
VALUES
  ('Bitcoin', true),
  ('Bitcoin Education', true),
  ('Financial Literacy', true),
  ('Technology', true),
  ('Digital Skills', true),
  ('Pan-African Bitcoin Academy', true),
  ('Campaigns and Events', true)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.social_hashtags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.social_hashtag_categories(id) ON DELETE SET NULL,
  tag text NOT NULL UNIQUE,
  platforms text[] NOT NULL DEFAULT '{}',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS social_hashtags_category_idx
  ON public.social_hashtags (category_id);

CREATE TABLE IF NOT EXISTS public.social_hashtag_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  hashtags text[] NOT NULL DEFAULT '{}',
  platform text CHECK (platform IS NULL OR platform IN ('facebook', 'instagram', 'x', 'linkedin', 'tiktok', 'youtube')),
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.social_mentions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('facebook', 'instagram', 'x', 'linkedin', 'tiktok', 'youtube')),
  username text NOT NULL,
  platform_account_id text,
  notes text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, username)
);

CREATE INDEX IF NOT EXISTS social_mentions_platform_idx
  ON public.social_mentions (platform);

CREATE TABLE IF NOT EXISTS public.social_mention_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  platform text NOT NULL CHECK (platform IN ('facebook', 'instagram', 'x', 'linkedin', 'tiktok', 'youtube')),
  mention_ids uuid[] NOT NULL DEFAULT '{}',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS social_hashtags_updated_at ON public.social_hashtags;
CREATE TRIGGER social_hashtags_updated_at
  BEFORE UPDATE ON public.social_hashtags
  FOR EACH ROW EXECUTE FUNCTION public.set_social_updated_at();

DROP TRIGGER IF EXISTS social_mentions_updated_at ON public.social_mentions;
CREATE TRIGGER social_mentions_updated_at
  BEFORE UPDATE ON public.social_mentions
  FOR EACH ROW EXECUTE FUNCTION public.set_social_updated_at();

-- Row Level Security: only server-side service_role (after requireAdmin) can access
ALTER TABLE public.social_hashtag_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_hashtags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_hashtag_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_mention_lists ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.social_hashtag_categories FROM anon, authenticated;
REVOKE ALL ON public.social_hashtags FROM anon, authenticated;
REVOKE ALL ON public.social_hashtag_groups FROM anon, authenticated;
REVOKE ALL ON public.social_mentions FROM anon, authenticated;
REVOKE ALL ON public.social_mention_lists FROM anon, authenticated;

GRANT ALL ON public.social_hashtag_categories TO service_role;
GRANT ALL ON public.social_hashtags TO service_role;
GRANT ALL ON public.social_hashtag_groups TO service_role;
GRANT ALL ON public.social_mentions TO service_role;
GRANT ALL ON public.social_mention_lists TO service_role;
