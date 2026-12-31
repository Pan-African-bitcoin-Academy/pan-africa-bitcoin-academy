ALTER TABLE public.dca_plans
  ADD COLUMN IF NOT EXISTS target_btc numeric(28, 12),
  ADD COLUMN IF NOT EXISTS target_date date;

ALTER TABLE public.dca_plans
  DROP CONSTRAINT IF EXISTS dca_plans_target_btc_check,
  ADD CONSTRAINT dca_plans_target_btc_check
    CHECK (target_btc IS NULL OR target_btc > 0);

ALTER TABLE public.dca_plans
  DROP CONSTRAINT IF EXISTS dca_plans_target_date_check,
  ADD CONSTRAINT dca_plans_target_date_check
    CHECK (target_date IS NULL OR target_date >= start_date);

ALTER TABLE public.dca_purchases
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';

ALTER TABLE public.dca_purchases
  DROP CONSTRAINT IF EXISTS dca_purchases_source_check,
  ADD CONSTRAINT dca_purchases_source_check
    CHECK (source IN ('manual', 'exchange', 'withdrawal', 'csv_import'));

CREATE TABLE IF NOT EXISTS public.dca_health_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.dca_plans(id) ON DELETE SET NULL,
  window_days integer NOT NULL CHECK (window_days IN (30, 90, 180)),
  overall_score integer NOT NULL CHECK (overall_score BETWEEN 0 AND 100),
  schedule_score integer NOT NULL CHECK (schedule_score BETWEEN 0 AND 100),
  contribution_score integer NOT NULL CHECK (contribution_score BETWEEN 0 AND 100),
  goal_score integer NOT NULL CHECK (goal_score BETWEEN 0 AND 100),
  tracking_score integer NOT NULL CHECK (tracking_score BETWEEN 0 AND 100),
  recorded_at date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (user_id, plan_id, window_days, recorded_at)
);

CREATE INDEX IF NOT EXISTS idx_dca_health_history_user_recorded
  ON public.dca_health_history (user_id, recorded_at DESC);

ALTER TABLE public.dca_health_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.dca_health_history FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.dca_health_history TO service_role;
