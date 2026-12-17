-- ==============================================================================
-- NANOAPI GATEWAY — PHASE 4 FREE NEWCOMER CALLS (0006)
-- Idempotent migration. RLS enabled on all new tables with 0 anon/public policies.
-- ==============================================================================

-- 1. Single-use wallet ownership nonces (5-minute expiry)
create table if not exists public.wallet_free_nonces (
  nonce text primary key,
  wallet_address text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_wallet_free_nonces_expires on public.wallet_free_nonces(expires_at);

-- 2. Lifetime per-wallet free call credits
create table if not exists public.wallet_free_credits (
  wallet_address text primary key,
  remaining_calls integer not null,
  granted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Global daily free call cap (UTC day)
create table if not exists public.free_call_daily_usage (
  usage_date date primary key default ((now() at time zone 'utc')::date),
  used_calls integer not null default 0,
  daily_cap integer not null,
  updated_at timestamptz not null default now()
);

-- Allow calls.payment_id to record 'free:<wallet>:<nonce>' markers without polluting payments revenue table
alter table public.calls drop constraint if exists calls_payment_id_fkey;

-- Enable RLS with no anon/public policies (server access via direct Postgres only)
alter table public.wallet_free_nonces enable row level security;
alter table public.wallet_free_credits enable row level security;
alter table public.free_call_daily_usage enable row level security;
