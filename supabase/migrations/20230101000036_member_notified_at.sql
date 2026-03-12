-- scripts/035-member-notified-at.sql
ALTER TABLE pending_deletions ADD COLUMN IF NOT EXISTS member_notified_at TIMESTAMPTZ;
ALTER TABLE pending_edits     ADD COLUMN IF NOT EXISTS member_notified_at TIMESTAMPTZ;

-- Backfill: existing resolved rows are already "seen" — mark them notified
-- so only future resolutions generate new notifications
UPDATE pending_deletions
  SET member_notified_at = resolved_at
  WHERE status IN ('approved', 'rejected') AND resolved_at IS NOT NULL;

UPDATE pending_edits
  SET member_notified_at = resolved_at
  WHERE status IN ('approved', 'rejected') AND resolved_at IS NOT NULL;
