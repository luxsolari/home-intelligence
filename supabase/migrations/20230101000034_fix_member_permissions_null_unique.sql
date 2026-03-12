-- Migration 033: Fix member_permissions NULL uniqueness bug
--
-- PostgreSQL's UNIQUE (user_id, resource_type) treats every NULL as distinct,
-- so INSERT ... ON CONFLICT never triggers for global rows (user_id IS NULL).
-- This caused every global permission save to INSERT a new row instead of
-- updating the existing one. resolveEditMode() would always use the oldest row.
--
-- Fix: replace the single UNIQUE constraint with two partial unique indexes —
-- one for per-user rows and one for global rows.

-- Step 1: Keep only the most recently updated global row per resource_type
DELETE FROM member_permissions
WHERE user_id IS NULL
  AND id NOT IN (
    SELECT DISTINCT ON (resource_type) id
    FROM member_permissions
    WHERE user_id IS NULL
    ORDER BY resource_type, updated_at DESC
  );

-- Step 2: Drop the broken unique constraint
ALTER TABLE member_permissions
  DROP CONSTRAINT IF EXISTS member_permissions_user_id_resource_type_key;

-- Step 3: Unique index for per-user rows (user_id NOT NULL)
CREATE UNIQUE INDEX IF NOT EXISTS member_permissions_user_resource_unique
  ON member_permissions (user_id, resource_type)
  WHERE user_id IS NOT NULL;

-- Step 4: Unique index for global rows (user_id IS NULL) — one row per resource_type
CREATE UNIQUE INDEX IF NOT EXISTS member_permissions_global_resource_unique
  ON member_permissions (resource_type)
  WHERE user_id IS NULL;
