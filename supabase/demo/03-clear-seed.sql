-- Clears a demo project's seeded household so `pnpm seed:demo --demo --remote`
-- can run again. Needed because `--remote` refuses a target that already holds
-- accounts and refuses `--reset` alongside it — deliberately, so that no flag
-- combination can wipe a household database. Re-seeding therefore means
-- emptying the demo project first, explicitly, with a script that says what it
-- deletes.
--
-- Run against the DEMO project only. On a co-located project (the demo sharing
-- a Supabase project with something else) this touches only the finance tables
-- and the four @ejemplo.com accounts; every other schema, table and user is
-- left alone.
--
--   psql "$DEMO_DATABASE_URL" -v ON_ERROR_STOP=1 -f 03-clear-seed.sql

BEGIN;

-- Refuse to run anywhere that holds an account this script did not create.
-- `is_system` marks the placeholder profile the migrations insert, which has no
-- auth.users row; everything else must be one of the seeded demo accounts.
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

-- `accounts` goes before `transactions` on purpose. An account's "Conciliación
-- inicial" row belongs to the account: protect_account_opening_balance_transaction()
-- rejects a direct delete and only permits the mutation at pg_trigger_depth() >= 2,
-- that is, as a cascade from the accounts trigger. Dropping the account sweeps it.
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

-- profiles.id references auth.users ON DELETE CASCADE, so removing the accounts
-- removes their profiles. The system placeholder has no auth.users row and so is
-- not reachable from here; `settings` is left as it is because the seed upserts
-- every key it owns, and `categories` / `subscription_categories` come from the
-- migrations and are what the seed reads rather than writes.
DELETE FROM auth.users
WHERE email IN (
  'ana@ejemplo.com', 'bruno@ejemplo.com', 'clara@ejemplo.com', 'demo@ejemplo.com'
);

COMMIT;
