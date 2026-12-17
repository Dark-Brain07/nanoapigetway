-- ==============================================================================
-- NANOAPI GATEWAY — PHASE D RATE LIMITS & QUOTA TRACKING (0004)
-- Idempotent migration. Daily quota resets automatically at 00:00 UTC via usage_date.
-- ==============================================================================

-- 1. Sliding/fixed-window rate-limit counters
create table if not exists public.rate_limits (
  rate_key text primary key,
  count integer not null default 1,
  reset_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_rate_limits_reset_at on public.rate_limits(reset_at);

-- 2. Daily upstream API quota usage (UTC day key)
create table if not exists public.provider_quotas (
  provider text not null,
  usage_date date not null default ((now() at time zone 'utc')::date),
  used_units integer not null default 0,
  daily_limit integer not null,
  updated_at timestamptz not null default now(),
  primary key (provider, usage_date)
);
