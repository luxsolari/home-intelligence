-- ============================================================
-- Fix NULL token columns on auth.users
--
-- 20230101000038_deleted_user_placeholder.sql inserts the system user
-- "Usuario Eliminado" (00000000-0000-0000-0000-000000000001) directly via SQL,
-- listing only 12 columns. Four of GoTrue's token columns have no DEFAULT in
-- the auth schema — confirmation_token, recovery_token, email_change_token_new
-- and email_change — so that row lands with NULL in them.
--
-- GoTrue scans those columns into non-nullable Go strings, so any query that
-- reads the row fails:
--
--   unable to fetch records: sql: Scan error on column index 3,
--   name "confirmation_token": converting NULL to string is unsupported
--
-- It surfaces as HTTP 500 on the admin endpoints (e.g. GET /auth/v1/admin/users).
-- The app currently only calls auth.admin.createUser and auth.admin.deleteUser,
-- so the blast radius is small today — but any future code path that lists or
-- scans users hits it, in every environment where 038 ran, not just local.
--
-- Fix: coerce the token/change columns to '', which is GoTrue's own default.
--
-- Notes:
--   * Applies to every row rather than just the placeholder, so any other raw
--     insert is repaired too.
--   * Idempotent — the where clause makes a re-run a no-op.
--   * `phone` and `email` are deliberately excluded. They are legitimately
--     nullable, and users_phone_key is a NON-partial unique index, so setting
--     several rows to '' would collide. The token indexes are partial
--     (where col !~ '^[0-9 ]*$'), which excludes '', so those are safe.
--   * We deliberately do not ALTER these columns to add DEFAULTs: `auth` is
--     Supabase-managed schema owned by GoTrue's own migrations. Ordering makes
--     it unnecessary anyway — on a fresh `supabase db reset` this migration
--     runs after 038 and repairs the row it just inserted.
-- ============================================================

update auth.users set
  confirmation_token         = coalesce(confirmation_token, ''),
  recovery_token             = coalesce(recovery_token, ''),
  email_change               = coalesce(email_change, ''),
  email_change_token_new     = coalesce(email_change_token_new, ''),
  email_change_token_current = coalesce(email_change_token_current, ''),
  phone_change               = coalesce(phone_change, ''),
  phone_change_token         = coalesce(phone_change_token, ''),
  reauthentication_token     = coalesce(reauthentication_token, '')
where confirmation_token is null
   or recovery_token is null
   or email_change is null
   or email_change_token_new is null
   or email_change_token_current is null
   or phone_change is null
   or phone_change_token is null
   or reauthentication_token is null;
