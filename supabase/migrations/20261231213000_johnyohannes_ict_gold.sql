-- Johnyohannes Live ICT Gold (XAUUSD) Intelligence System Tables

CREATE TABLE IF NOT EXISTS public.johnyohannes_candles (
  id BIGSERIAL PRIMARY KEY,
  provider TEXT NOT NULL,
  instrument TEXT NOT NULL DEFAULT 'XAU_USD',
  timeframe TEXT NOT NULL,
  candle_time TIMESTAMPTZ NOT NULL,
  open NUMERIC(14, 5) NOT NULL,
  high NUMERIC(14, 5) NOT NULL,
  low NUMERIC(14, 5) NOT NULL,
  close NUMERIC(14, 5) NOT NULL,
  volume BIGINT NOT NULL DEFAULT 0,
  complete BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, instrument, timeframe, candle_time)
);

CREATE INDEX IF NOT EXISTS idx_johnyohannes_candles_lookup
  ON public.johnyohannes_candles (instrument, timeframe, candle_time DESC);

CREATE TABLE IF NOT EXISTS public.johnyohannes_bias_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  data_timestamp TIMESTAMPTZ NOT NULL,
  current_price NUMERIC(14, 5) NOT NULL,
  bias TEXT NOT NULL CHECK (bias IN ('BULLISH', 'BEARISH', 'NEUTRAL')),
  confidence TEXT NOT NULL CHECK (confidence IN ('LOW', 'MEDIUM', 'HIGH')),
  draw_on_liquidity_direction TEXT NOT NULL CHECK (draw_on_liquidity_direction IN ('ABOVE', 'BELOW', 'BALANCED')),
  target_price NUMERIC(14, 5),
  invalidation_price NUMERIC(14, 5),
  range_high NUMERIC(14, 5),
  range_low NUMERIC(14, 5),
  equilibrium NUMERIC(14, 5),
  htf_alignment TEXT NOT NULL,
  summary_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  report_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  evaluation_horizon_hours INTEGER NOT NULL DEFAULT 24,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_johnyohannes_bias_reports_created
  ON public.johnyohannes_bias_reports (created_at DESC);

CREATE TABLE IF NOT EXISTS public.johnyohannes_bias_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  previous_bias TEXT NOT NULL CHECK (previous_bias IN ('BULLISH', 'BEARISH', 'NEUTRAL')),
  new_bias TEXT NOT NULL CHECK (new_bias IN ('BULLISH', 'BEARISH', 'NEUTRAL')),
  price_at_change NUMERIC(14, 5) NOT NULL,
  reason TEXT NOT NULL,
  previous_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  new_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_johnyohannes_bias_changes_at
  ON public.johnyohannes_bias_changes (changed_at DESC);

CREATE TABLE IF NOT EXISTS public.johnyohannes_bias_validations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.johnyohannes_bias_reports(id) ON DELETE CASCADE,
  horizon_hours INTEGER NOT NULL DEFAULT 24,
  start_price NUMERIC(14, 5) NOT NULL,
  end_price NUMERIC(14, 5) NOT NULL,
  highest_price NUMERIC(14, 5) NOT NULL,
  lowest_price NUMERIC(14, 5) NOT NULL,
  target_reached BOOLEAN NOT NULL DEFAULT FALSE,
  invalidation_hit BOOLEAN NOT NULL DEFAULT FALSE,
  direction_correct BOOLEAN,
  mfe NUMERIC(14, 5) NOT NULL DEFAULT 0,
  mae NUMERIC(14, 5) NOT NULL DEFAULT 0,
  hours_to_target NUMERIC(10, 2),
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (report_id, horizon_hours)
);

CREATE INDEX IF NOT EXISTS idx_johnyohannes_validations_eval
  ON public.johnyohannes_bias_validations (evaluated_at DESC);
