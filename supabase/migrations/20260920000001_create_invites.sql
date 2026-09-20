-- Migration 096: invites — real, secret-bearing invitations
--
-- Replaces the previous "invite link", which was only
-- /auth/sign-up?initial_role=<role> and carried no secret: anyone could reach
-- the sign-up form directly and pick their own role from the form body.
--
-- An invite now stores the SHA-256 of a code that exists in plaintext exactly
-- once, in the response to the admin who created it. The role travels on the
-- invite rather than the sign-up form, so the applicant no longer chooses it.
-- 'admin' is deliberately not grantable this way; the first-run setup flow
-- remains the only path to an admin account.

CREATE TABLE IF NOT EXISTS public.invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash   text NOT NULL UNIQUE,
  email       text,
  role        text NOT NULL CHECK (role IN ('member','viewer')),
  created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  redeemed_at timestamptz,
  redeemed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  revoked_at  timestamptz
);

COMMENT ON COLUMN public.invites.code_hash IS
  'SHA-256 (hex) of the invite code. The plaintext code is never stored.';
COMMENT ON COLUMN public.invites.email IS
  'Optional binding. When set, only this address may redeem the invite.';
COMMENT ON COLUMN public.invites.revoked_at IS
  'Revoked invites are kept rather than deleted, so the audit trail survives.';

-- Listing pending invites is the common read; redemption looks up by hash,
-- which the UNIQUE constraint already indexes.
CREATE INDEX IF NOT EXISTS invites_pending_idx
  ON public.invites (created_at DESC)
  WHERE redeemed_at IS NULL AND revoked_at IS NULL;

ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;

-- Admin-only for every command. Redemption runs server-side through the
-- service-role client, which bypasses RLS, so anonymous applicants never need
-- read access to this table — and cannot enumerate it.
DROP POLICY IF EXISTS "invites_select_admin" ON public.invites;
CREATE POLICY "invites_select_admin" ON public.invites
  FOR SELECT TO authenticated USING (is_admin());

DROP POLICY IF EXISTS "invites_insert_admin" ON public.invites;
CREATE POLICY "invites_insert_admin" ON public.invites
  FOR INSERT TO authenticated WITH CHECK (is_admin());

DROP POLICY IF EXISTS "invites_update_admin" ON public.invites;
CREATE POLICY "invites_update_admin" ON public.invites
  FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "invites_delete_admin" ON public.invites;
CREATE POLICY "invites_delete_admin" ON public.invites
  FOR DELETE TO authenticated USING (is_admin());
