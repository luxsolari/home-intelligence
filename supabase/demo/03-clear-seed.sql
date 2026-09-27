-- Demo only; not a migration. Clear seeded finance rows before reseeding.
-- Refuses projects with profiles outside the demo accounts.
-- psql "$DEMO_DATABASE_URL" -v ON_ERROR_STOP=1 -f 03-clear-seed.sql

BEGIN;

-- Ignore system profiles; refuse any other non-demo identity.
DO $$
DECLARE
  stranger text;
BEGIN
  SELECT string_agg(p.id::text, ', ') INTO stranger
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  WHERE NOT p.is_system
    AND (u.email IS NULL OR u.email NOT IN (
      'ana@ejemplo.com', 'bruno@ejemplo.com', 'clara@ejemplo.com', 'demo@ejemplo.com'
    ));

  IF stranger IS NOT NULL THEN
    RAISE EXCEPTION
      'Refusing: this database holds profile(s) the demo seed did not create (%). This is not a demo project.',
      stranger;
  END IF;
END $$;

-- Delete accounts first; opening-balance rows require cascade cleanup.
DELETE FROM public.investment_valuation_snapshots;
DELETE FROM public.investment_movements;
DELETE FROM public.assets;
DELETE FROM public.accounts;
DELETE FROM public.transactions;
DELETE FROM public.subscriptions;
DELETE FROM public.exchange_rates;
DELETE FROM public.invites;
DELETE FROM public.pending_deletions;
DELETE FROM public.pending_edits;
DELETE FROM public.member_permissions;

-- Auth deletion cascades profiles. Keep settings and seed taxonomy intact.
DELETE FROM auth.users
WHERE email IN (
  'ana@ejemplo.com', 'bruno@ejemplo.com', 'clara@ejemplo.com', 'demo@ejemplo.com'
);

COMMIT;
