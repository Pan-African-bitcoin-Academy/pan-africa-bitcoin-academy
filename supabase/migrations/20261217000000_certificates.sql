CREATE TABLE IF NOT EXISTS public.certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  cohort_id uuid REFERENCES public.cohorts(id) ON DELETE RESTRICT,
  cohort_name text,
  certificate_number text NOT NULL UNIQUE,
  student_name text NOT NULL,
  programme_name text NOT NULL,
  issued_at timestamptz NOT NULL,
  pdf_path text NOT NULL,
  certificate_hash text NOT NULL CHECK (certificate_hash ~ '^[0-9a-f]{64}$'),
  hash_algorithm text NOT NULL DEFAULT 'SHA-256' CHECK (hash_algorithm = 'SHA-256'),
  ots_proof_path text,
  nostr_event_id text,
  blockchain_timestamp timestamptz,
  verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'failed')),
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'revoked')),
  revoked_at timestamptz,
  revocation_reason text,
  revoked_by uuid REFERENCES public.admins(id) ON DELETE RESTRICT,
  timestamp_attempts integer NOT NULL DEFAULT 0 CHECK (timestamp_attempts >= 0),
  timestamp_last_attempt_at timestamptz,
  timestamp_last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT certificates_revocation_fields_consistent CHECK (
    (status = 'revoked' AND revoked_at IS NOT NULL AND revocation_reason IS NOT NULL AND revoked_by IS NOT NULL)
    OR (status = 'valid' AND revoked_at IS NULL AND revocation_reason IS NULL AND revoked_by IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS certificates_one_valid_per_student_programme_cohort
  ON public.certificates (user_id, programme_name, COALESCE(cohort_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status = 'valid';

CREATE INDEX IF NOT EXISTS certificates_user_id_issued_at_idx
  ON public.certificates (user_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS certificates_timestamp_queue_idx
  ON public.certificates (timestamp_last_attempt_at)
  WHERE status = 'valid' AND verification_status = 'pending';

ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.certificates FROM anon, authenticated;
GRANT ALL ON public.certificates TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'certificates',
  'certificates',
  false,
  10485760,
  ARRAY['application/pdf', 'application/octet-stream']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
