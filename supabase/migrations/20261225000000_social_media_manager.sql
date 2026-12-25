-- Social Media Manager tables for Pan-African Bitcoin Academy
-- Note: Media binaries are NEVER stored in Supabase Storage or database tables.
-- `social_post_media` stores only external URLs or local upload metadata references.

CREATE TABLE IF NOT EXISTS public.social_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL CHECK (platform IN ('facebook', 'instagram', 'x', 'linkedin', 'tiktok', 'youtube')),
  account_name text NOT NULL,
  platform_account_id text NOT NULL,
  account_username text,
  avatar_url text,
  encrypted_access_token text NOT NULL,
  encrypted_refresh_token text,
  token_expires_at timestamptz,
  scopes text[] NOT NULL DEFAULT '{}',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  connection_status text NOT NULL DEFAULT 'connected'
    CHECK (connection_status IN ('connected', 'expired', 'revoked', 'disconnected', 'error')),
  last_error text,
  connected_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, platform_account_id)
);

CREATE INDEX IF NOT EXISTS social_accounts_platform_status_idx
  ON public.social_accounts (platform, connection_status);

CREATE TABLE IF NOT EXISTS public.social_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  main_caption text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'publishing', 'published', 'partially_published', 'failed', 'cancelled')),
  scheduled_at timestamptz,
  timezone text NOT NULL DEFAULT 'UTC',
  idempotency_key text UNIQUE,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS social_posts_status_scheduled_idx
  ON public.social_posts (status, scheduled_at ASC);

CREATE INDEX IF NOT EXISTS social_posts_created_at_idx
  ON public.social_posts (created_at DESC);

CREATE TABLE IF NOT EXISTS public.social_post_platforms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  social_account_id uuid NOT NULL REFERENCES public.social_accounts(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('facebook', 'instagram', 'x', 'linkedin', 'tiktok', 'youtube')),
  platform_caption text NOT NULL DEFAULT '',
  platform_title text,
  publishing_status text NOT NULL DEFAULT 'pending'
    CHECK (publishing_status IN ('pending', 'publishing', 'published', 'failed', 'cancelled')),
  platform_post_id text,
  published_url text,
  error_message text,
  retry_count integer NOT NULL DEFAULT 0,
  idempotency_key text UNIQUE,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, social_account_id)
);

CREATE INDEX IF NOT EXISTS social_post_platforms_post_id_idx
  ON public.social_post_platforms (post_id);

CREATE INDEX IF NOT EXISTS social_post_platforms_status_idx
  ON public.social_post_platforms (publishing_status, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.social_post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  media_reference text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  mime_type text,
  file_size_bytes bigint,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS social_post_media_post_id_idx
  ON public.social_post_media (post_id, display_order ASC);

CREATE TABLE IF NOT EXISTS public.social_oauth_states (
  state text PRIMARY KEY,
  platform text NOT NULL CHECK (platform IN ('facebook', 'instagram', 'x', 'linkedin', 'tiktok', 'youtube')),
  code_verifier text,
  admin_email text NOT NULL,
  redirect_after text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS social_oauth_states_expires_at_idx
  ON public.social_oauth_states (expires_at);

CREATE TABLE IF NOT EXISTS public.social_publishing_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid REFERENCES public.social_posts(id) ON DELETE SET NULL,
  post_platform_id uuid REFERENCES public.social_post_platforms(id) ON DELETE SET NULL,
  platform text NOT NULL,
  action text NOT NULL,
  status text NOT NULL,
  message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS social_publishing_logs_post_id_idx
  ON public.social_publishing_logs (post_id, created_at DESC);

-- Auto-update updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_social_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS social_accounts_updated_at ON public.social_accounts;
CREATE TRIGGER social_accounts_updated_at
  BEFORE UPDATE ON public.social_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_social_updated_at();

DROP TRIGGER IF EXISTS social_posts_updated_at ON public.social_posts;
CREATE TRIGGER social_posts_updated_at
  BEFORE UPDATE ON public.social_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_social_updated_at();

DROP TRIGGER IF EXISTS social_post_platforms_updated_at ON public.social_post_platforms;
CREATE TRIGGER social_post_platforms_updated_at
  BEFORE UPDATE ON public.social_post_platforms
  FOR EACH ROW EXECUTE FUNCTION public.set_social_updated_at();

-- Row Level Security: only server-side service_role (after requireAdmin check) can access
ALTER TABLE public.social_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_post_platforms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_post_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_oauth_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_publishing_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.social_accounts FROM anon, authenticated;
REVOKE ALL ON public.social_posts FROM anon, authenticated;
REVOKE ALL ON public.social_post_platforms FROM anon, authenticated;
REVOKE ALL ON public.social_post_media FROM anon, authenticated;
REVOKE ALL ON public.social_oauth_states FROM anon, authenticated;
REVOKE ALL ON public.social_publishing_logs FROM anon, authenticated;

GRANT ALL ON public.social_accounts TO service_role;
GRANT ALL ON public.social_posts TO service_role;
GRANT ALL ON public.social_post_platforms TO service_role;
GRANT ALL ON public.social_post_media TO service_role;
GRANT ALL ON public.social_oauth_states TO service_role;
GRANT ALL ON public.social_publishing_logs TO service_role;
