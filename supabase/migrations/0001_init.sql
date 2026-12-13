-- ==============================================================================
-- NANOAPI GATEWAY — PHASE 5 SUPABASE POSTGRES SCHEMA (B4.3)
-- Run this SQL in Supabase SQL Editor when DATABASE_URL is configured.
-- Tables: providers, listings, provider_secrets, payments, calls, payouts
-- ==============================================================================

create extension if not exists pgcrypto;

-- 1. providers
create table if not exists public.providers (
  id uuid primary key default gen_random_uuid(),
  wallet_address text not null unique check (wallet_address = lower(wallet_address)),
  display_name text,
  created_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'paused', 'banned'))
);

-- 2. listings
create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers(id) on delete cascade,
  name text not null,
  description text not null default '',
  category text not null default 'general',
  upstream_url text not null, -- private, never returned to consumers
  method text not null default 'GET',
  path text not null,
  price_atomic text not null, -- USDC atomic units (6 decimals), e.g. '1000' for $0.001
  price_usd text not null,
  status text not null default 'draft' check (status in ('draft', 'pending_test', 'live', 'paused', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_listings_provider_id on public.listings(provider_id);
create index if not exists idx_listings_status on public.listings(status);

-- 3. provider_secrets (SERVER-SIDE ONLY — NEVER return encrypted_key, iv, or plaintext)
create table if not exists public.provider_secrets (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null unique references public.listings(id) on delete cascade,
  encrypted_key text not null, -- AES-256-GCM ciphertext
  key_hint text not null,      -- last 4 characters only, e.g. '...ab12'
  iv text not null,
  auth_tag text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. payments (replaces JSON transactions array; DB-level replay protection)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  request_id text,
  payment_id text not null,
  nonce text not null,
  payer text not null,
  seller text not null,
  endpoint text not null,
  amount text not null,
  amount_usd text not null,
  asset text not null,
  network text not null,
  scheme text not null,
  status text not null,
  settlement_id text,
  transaction_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  error text,
  metadata jsonb not null default '{}'::jsonb
);

create unique index if not exists ux_payments_payment_id on public.payments(payment_id);
create unique index if not exists ux_payments_nonce on public.payments(nonce);
create index if not exists idx_payments_payer on public.payments(payer);
create index if not exists idx_payments_endpoint on public.payments(endpoint);

-- 5. calls (never store request headers, secrets, or full upstream responses)
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  payment_id text not null references public.payments(payment_id) on delete restrict,
  listing_id uuid references public.listings(id) on delete set null,
  endpoint text not null,
  status text not null,
  latency_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_calls_payment_id on public.calls(payment_id);
create index if not exists idx_calls_listing_id on public.calls(listing_id);

-- 6. payouts
create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers(id) on delete restrict,
  payment_id text not null,
  amount_atomic text not null,
  fee_atomic text not null,
  net_atomic text not null,
  payout_wallet text not null,
  settlement_id text,
  transaction_hash text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_payouts_provider_id on public.payouts(provider_id);
create index if not exists idx_payouts_status on public.payouts(status);
