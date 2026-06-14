-- Migration: allow 'category' as resource_type in member_permissions and pending_deletions

-- Extend member_permissions CHECK constraint
ALTER TABLE member_permissions
  DROP CONSTRAINT IF EXISTS member_permissions_resource_type_check;
ALTER TABLE member_permissions
  ADD CONSTRAINT member_permissions_resource_type_check
    CHECK (resource_type IN ('transaction', 'subscription', 'category'));

-- Extend pending_deletions CHECK constraint
ALTER TABLE pending_deletions
  DROP CONSTRAINT IF EXISTS pending_deletions_resource_type_check;
ALTER TABLE pending_deletions
  ADD CONSTRAINT pending_deletions_resource_type_check
    CHECK (resource_type IN ('transaction', 'subscription', 'asset', 'category'));
