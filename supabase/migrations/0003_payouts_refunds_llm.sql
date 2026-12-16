-- ==============================================================================
-- NANOAPI GATEWAY — PHASE C PAYOUTS, REFUNDS & LLM TOKEN CAPS (0003)
-- Idempotent migration. Present to owner before applying to live Supabase.
-- ==============================================================================

-- 1. LLM token cap on listings
alter table public.listings add column if not exists max_tokens integer;

-- 2. Token usage & estimated cost tracking on calls (never secrets)
alter table public.calls add column if not exists input_tokens integer;
alter table public.calls add column if not exists output_tokens integer;
alter table public.calls add column if not exists estimated_cost_usd text;

-- 3. Payout retry, error tracking, manual_review status, and idempotency
alter table public.payouts add column if not exists attempts integer not null default 0;
alter table public.payouts add column if not exists last_error text;
alter table public.payouts add column if not exists next_retry_at timestamptz;

alter table public.payouts drop constraint if exists payouts_status_check;
alter table public.payouts add constraint payouts_status_check
  check (status in ('pending', 'paid', 'failed', 'manual_review'));

create unique index if not exists ux_payouts_payment_id
  on public.payouts(payment_id);

-- 4. Consumer refunds ledger (idempotent per payment_id)
create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id text not null unique,
  payer_wallet text not null,
  amount_atomic text not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'refunded', 'failed', 'manual_review')),
  transaction_hash text,
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_refunds_payer on public.refunds(payer_wallet);
create index if not exists idx_refunds_status on public.refunds(status);
