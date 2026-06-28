SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Investments module rework — Phase 1, migration 4/5
-- Allow 'asset' in the permission/pending-edit resource_type constraints.
-- (pending_deletions already permits 'asset' since migration 20260617000001.)
-- See docs/16-investments-module-design.md §9.
-- ═══════════════════════════════════════════════════════════════════

ALTER TABLE public.member_permissions
  DROP CONSTRAINT IF EXISTS member_permissions_resource_type_check;
ALTER TABLE public.member_permissions
  ADD CONSTRAINT member_permissions_resource_type_check
  CHECK (resource_type IN ('transaction', 'subscription', 'category', 'account', 'asset'));

ALTER TABLE public.pending_edits
  DROP CONSTRAINT IF EXISTS pending_edits_resource_type_check;
ALTER TABLE public.pending_edits
  ADD CONSTRAINT pending_edits_resource_type_check
  CHECK (resource_type IN ('transaction', 'subscription', 'account', 'asset'));
