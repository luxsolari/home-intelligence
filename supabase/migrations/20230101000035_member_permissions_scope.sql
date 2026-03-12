-- scripts/034-member-permissions-scope.sql
ALTER TABLE member_permissions
  ADD COLUMN IF NOT EXISTS others_member_edit_mode TEXT NOT NULL DEFAULT 'request'
    CHECK (others_member_edit_mode IN ('allow', 'request', 'block')),
  ADD COLUMN IF NOT EXISTS others_admin_edit_mode TEXT NOT NULL DEFAULT 'block'
    CHECK (others_admin_edit_mode IN ('request', 'block'));
