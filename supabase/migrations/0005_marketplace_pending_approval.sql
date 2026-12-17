-- ==============================================================================
-- NANOAPI GATEWAY — PHASE 2 MARKETPLACE PENDING_APPROVAL STATUS (0005)
-- Additive constraint update allowing 'pending_approval' in public.listings.
-- ==============================================================================

alter table public.listings drop constraint if exists listings_status_check;
alter table public.listings add constraint listings_status_check
  check (status in ('draft', 'pending_test', 'pending_approval', 'live', 'paused', 'flagged', 'rejected'));
