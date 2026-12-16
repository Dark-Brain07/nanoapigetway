-- ==============================================================================
-- NANOAPI GATEWAY — PHASE B MARKETPLACE POSTGRES MIGRATION (0002)
-- Idempotent migration extending 0001_init.sql for full Marketplace + Calls support.
-- Preserves all existing tables and unique indexes on payments(payment_id) & payments(nonce).
-- ==============================================================================

-- 1. Extend listings with marketplace operational fields
alter table public.listings add column if not exists health_check_url text;
alter table public.listings add column if not exists tags jsonb not null default '[]'::jsonb;
alter table public.listings add column if not exists params_description text not null default '';
alter table public.listings add column if not exists example_request text not null default '';
alter table public.listings add column if not exists example_response text not null default '';
alter table public.listings add column if not exists secret_header_name text default 'Authorization';
alter table public.listings add column if not exists rate_limit_per_min integer not null default 60;
alter table public.listings add column if not exists timeout_ms integer not null default 8000;
alter table public.listings add column if not exists reports_count integer not null default 0;
alter table public.listings add column if not exists calls_sold integer not null default 0;
alter table public.listings add column if not exists success_count integer not null default 0;
alter table public.listings add column if not exists fail_count integer not null default 0;
alter table public.listings add column if not exists total_latency_ms bigint not null default 0;
alter table public.listings add column if not exists revenue_gross_atomic text not null default '0';
alter table public.listings add column if not exists provider_earned_atomic text not null default '0';
alter table public.listings add column if not exists platform_fee_atomic text not null default '0';
alter table public.listings add column if not exists last_health_latency_ms integer;

-- Allow 'flagged' status in listings alongside draft/pending_test/live/paused/rejected
alter table public.listings drop constraint if exists listings_status_check;
alter table public.listings add constraint listings_status_check
  check (status in ('draft', 'pending_test', 'live', 'paused', 'flagged', 'rejected'));

-- Unique slug per provider
create unique index if not exists ux_listings_provider_path
  on public.listings(provider_id, path);

-- 2. Extend payouts with listing_id and consumer_wallet for provider dashboard history
alter table public.payouts add column if not exists listing_id uuid references public.listings(id) on delete set null;
alter table public.payouts add column if not exists consumer_wallet text;

create index if not exists idx_payouts_listing_id on public.payouts(listing_id);
create index if not exists idx_payouts_wallet on public.payouts(payout_wallet);

-- 3. Ensure calls indexes exist for analytics
create index if not exists idx_calls_endpoint on public.calls(endpoint);
create index if not exists idx_calls_created_at on public.calls(created_at desc);
