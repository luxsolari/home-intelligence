-- ═══════════════════════════════════════════════════════════════════════════
-- Demo-only. NOT a migration. See 01-restrict-demo-account.sql.
--
-- Restores the demo household to a captured baseline, hourly. SUPERSEDES the
-- delete-what-the-visitor-created reset in 02-reset-job.sql.
--
-- WHY THE OLD APPROACH HAD TO GO
--
-- It deleted rows by creator, which is exact only while the published account
-- owns nothing at baseline -- true of a read-only `viewer`, false the moment a
-- seeded persona becomes the visitor account. `bruno@ejemplo.com` authors 128 of
-- the 287 seeded transactions, so "delete everything Bruno created" would empty
-- the demo within the hour. And once a visitor can delete their own records, no
-- creator-based rule can restore what they removed: deletion leaves nothing to
-- match on.
--
-- Restoring a baseline handles additions, edits and deletions under one rule, and
-- stops depending on who owns what.
--
-- IT ALSO HAD NOT RUN SINCE 2026-09-21. Supabase installs
-- storage.protect_delete(), which rejects any direct DELETE on storage.objects.
-- The old function's avatar cleanup did exactly that, so cron.job_run_details
-- recorded 28 failures out of 29 runs -- one statement taking the whole reset
-- down every hour, silently, because nobody reads a cron log. See WHAT IT DOES
-- NOT DO below.
--
-- HOW IT WORKS, AND THE FOUR THINGS THAT MAKE IT NON-OBVIOUS
--
-- 1. USER TRIGGERS ARE DISABLED FOR THE RESTORE. Three of them make a naive
--    delete-all/insert-all impossible. protect_account_opening_balance_transaction()
--    refuses a direct delete of an account's "Conciliación inicial" row, only
--    permitting it at pg_trigger_depth() >= 2 as a cascade from the accounts
--    trigger. sync_account_opening_balance_transaction() CREATES such a row when
--    an account is inserted, which then collides with the one being restored.
--    protect_system_category() is the third. profiles is in the disable list for
--    a different reason: its profiles_updated_at trigger calls handle_updated_at,
--    which would stamp now() over the restored updated_at and leave every profile
--    permanently different from the baseline it was just restored from.
--
--    `session_replication_role = replica` is the usual tool and Supabase denies it
--    ("permission denied to set parameter"), so this disables triggers per table
--    instead. That needs table ownership, which is why these functions are
--    SECURITY DEFINER and owned by `postgres`.
--
--    DISABLE TRIGGER USER leaves foreign-key enforcement in place -- FK triggers
--    are system triggers, not user ones. So the ordering below is real, not
--    decorative.
--
-- 2. ORDER MATTERS, BECAUSE NOTHING IS DEFERRABLE. All 51 foreign keys in this
--    schema are NOT DEFERRABLE, so SET CONSTRAINTS cannot rescue a bad order.
--    demo.managed_tables() is in parents-first order for the insert pass and is
--    walked in reverse to delete. The RESTRICT edges force it:
--    dual_investments.source_asset_id and .settled_asset_id reference assets, so
--    dual_investments must be emptied first.
--
-- 3. dual_investments.rolled_from_id REFERENCES ITS OWN TABLE under RESTRICT, so
--    a plain DELETE of every row can trip over itself. It is nulled first.
--
-- 4. investment_valuation_snapshots.id IS A BIGINT IDENTITY, unlike every other
--    managed table's uuid. Restoring explicit ids leaves its sequence behind the
--    data, so the next insert would collide. Sequences are reset after the insert
--    pass -- generically, by asking pg_get_serial_sequence about every column
--    rather than hardcoding the one we happen to know about.
--
-- WHAT IT REFUSES TO DO
--
-- An empty baseline raises instead of proceeding. The failure mode being avoided
-- is the old function's: it returned early with a RAISE NOTICE when its account
-- was missing, so renaming or removing that account would silently turn the
-- anti-vandalism mechanism off while pg_cron kept firing into a no-op. A reset
-- that cannot restore must not delete.
--
-- A schema change since capture also raises. jsonb_populate_recordset fills a
-- column added after capture with NULL, which either violates NOT NULL loudly or
-- writes a wrong value quietly. Comparing the column list turns that into a clear
-- instruction: recapture after migrating.
--
-- Triggers are re-enabled by the transaction, not by a handler: ALTER TABLE is
-- transactional in PostgreSQL, so a raise anywhere in the function rolls the
-- disable back along with everything else.
--
-- WHAT IT DOES NOT DO
--
-- It does not delete avatar objects. storage.protect_delete() forbids it from
-- SQL, and pg_cron cannot call the Storage API. Prevention is therefore the
-- control: the three avatar policies already require can_write(), and
-- 01-restrict-demo-account.sql excludes the published account by address. The
-- profile restore returns avatar_url to its baseline, so a lingering object is
-- unreferenced by the UI even when it cannot be removed. Their presence is
-- reported as a WARNING rather than ignored.
--
-- It does not remove a profile the baseline does not know about -- that means
-- deleting an auth user, which is 03-clear-seed.sql's job and not something an
-- unattended hourly job should do. Reported as a WARNING.
--
-- ORDER OF OPERATIONS
--
--   psql "$DEMO_DATABASE_URL" -v ON_ERROR_STOP=1 -f 04-baseline-reset.sql
--   -- then, against a freshly seeded demo and only then:
--   SELECT demo.capture_baseline();
--
-- Capturing from a demo a visitor has already altered bakes their changes in as
-- the new baseline. Re-seed first (03-clear-seed.sql, then
-- `pnpm seed:demo --demo --remote`) if there is any doubt.
--
-- demo.baseline_drift() answers "does the demo currently match its baseline"
-- without running a reset. It is the check this file was verified with:
-- additions, edits, deletions, a cascading delete of an entire investment
-- account, a profile rename and a role escalation, all reverted to zero drift
-- across 13 tables.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE SCHEMA IF NOT EXISTS demo;

-- Surrogate key on purpose: the managed tables do not share a key shape.
-- user_settings is (user_id, key) and investment_valuation_snapshots is a bigint.
-- Nothing here addresses an individual baseline row -- the restore is wholesale --
-- so the snapshot needs no natural key.
CREATE TABLE IF NOT EXISTS demo.baseline (
  id         bigserial PRIMARY KEY,
  table_name text  NOT NULL,
  row_data   jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS baseline_table_name_idx ON demo.baseline (table_name);

CREATE TABLE IF NOT EXISTS demo.baseline_meta (
  table_name  text PRIMARY KEY,
  columns     text[] NOT NULL,
  row_count   integer NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now()
);

-- Parents first. Walked in reverse to delete.
--
-- Scoped to what a visitor can write: every table here has an INSERT policy a
-- `member` satisfies via can_write(), except investment_valuation_snapshots
-- (service-role only, but ON DELETE CASCADE from accounts, so deleting a cartera
-- takes its snapshots with it) and invites (admin-only, included anyway --
-- defence that only holds while someone remembers a precondition is not defence).
--
-- Deliberately absent: exchange_rates, crypto_prices and market_prices are synced
-- price history, not household data, and resetting them would discard real syncs.
-- settings and subscription_categories are admin-only and the seed upserts them.
-- profiles is handled separately below: auth.users and every created_by column
-- reference it, so delete-and-reinsert is not available.
CREATE OR REPLACE FUNCTION demo.managed_tables()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT ARRAY[
    'categories',
    'accounts',
    'transactions',
    'subscriptions',
    'assets',
    'dual_investments',
    'investment_movements',
    'investment_valuation_snapshots',
    'invites',
    'pending_deletions',
    'pending_edits',
    'investment_history_corrections',
    'user_settings'
  ]
$$;

CREATE OR REPLACE FUNCTION demo.capture_baseline()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, demo
AS $fn$
DECLARE
  t     text;
  n     integer;
  cols  text[];
  total integer := 0;
BEGIN
  DELETE FROM demo.baseline;
  DELETE FROM demo.baseline_meta;

  FOREACH t IN ARRAY demo.managed_tables() LOOP
    EXECUTE format(
      'INSERT INTO demo.baseline (table_name, row_data) SELECT %L, to_jsonb(x) FROM public.%I x',
      t, t);
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;

    SELECT array_agg(attname ORDER BY attnum) INTO cols
      FROM pg_attribute
     WHERE attrelid = format('public.%I', t)::regclass AND attnum > 0 AND NOT attisdropped;

    INSERT INTO demo.baseline_meta (table_name, columns, row_count) VALUES (t, cols, n);
    total := total + n;
  END LOOP;

  EXECUTE 'INSERT INTO demo.baseline (table_name, row_data)
           SELECT ''profiles'', to_jsonb(x) FROM public.profiles x';
  SELECT array_agg(attname ORDER BY attnum) INTO cols
    FROM pg_attribute
   WHERE attrelid = 'public.profiles'::regclass AND attnum > 0 AND NOT attisdropped;
  INSERT INTO demo.baseline_meta (table_name, columns, row_count)
  SELECT 'profiles', cols, count(*) FROM public.profiles;

  RAISE NOTICE 'baseline captured: % rows across % managed tables plus profiles',
    total, array_length(demo.managed_tables(), 1);
END;
$fn$;

CREATE OR REPLACE FUNCTION demo.reset_demo_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, demo, auth
AS $fn$
DECLARE
  tables    text[] := demo.managed_tables();
  all_t     text[] := demo.managed_tables() || ARRAY['profiles'];
  t         text;
  i         integer;
  cols_now  text[];
  cols_then text[];
  payload   jsonb;
  seq       text;
  colname   text;
  strays    text;
  orphan_avatars bigint;
BEGIN
  -- A reset that cannot restore must not delete.
  IF NOT EXISTS (SELECT 1 FROM demo.baseline_meta) THEN
    RAISE EXCEPTION
      'demo.baseline is empty. Run SELECT demo.capture_baseline() against a freshly seeded demo first. Refusing to delete with nothing to restore.';
  END IF;

  -- Schema drift turns a silent bad restore into a clear instruction.
  FOREACH t IN ARRAY all_t LOOP
    SELECT columns INTO cols_then FROM demo.baseline_meta WHERE table_name = t;
    IF cols_then IS NULL THEN
      RAISE EXCEPTION 'demo.baseline_meta has no entry for public.%. Recapture the baseline.', t;
    END IF;
    SELECT array_agg(attname ORDER BY attnum) INTO cols_now
      FROM pg_attribute
     WHERE attrelid = format('public.%I', t)::regclass AND attnum > 0 AND NOT attisdropped;
    IF cols_now IS DISTINCT FROM cols_then THEN
      RAISE EXCEPTION
        'schema drift on public.%: baseline holds % but the table now has %. Run SELECT demo.capture_baseline() after migrating.',
        t, cols_then, cols_now;
    END IF;
  END LOOP;

  -- See note 1. Rolled back automatically if anything below raises.
  FOREACH t IN ARRAY all_t LOOP
    EXECUTE format('ALTER TABLE public.%I DISABLE TRIGGER USER', t);
  END LOOP;

  -- Note 3: self-reference under RESTRICT.
  UPDATE public.dual_investments SET rolled_from_id = NULL WHERE rolled_from_id IS NOT NULL;

  -- Children first.
  FOR i IN REVERSE array_length(tables, 1) .. 1 LOOP
    EXECUTE format('DELETE FROM public.%I', tables[i]);
  END LOOP;

  -- Parents first.
  FOREACH t IN ARRAY tables LOOP
    SELECT jsonb_agg(row_data) INTO payload FROM demo.baseline WHERE table_name = t;
    IF payload IS NOT NULL THEN
      EXECUTE format(
        'INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $1)',
        t, t) USING payload;
    END IF;
  END LOOP;

  -- Note 4: identity sequences, asked for rather than assumed.
  FOREACH t IN ARRAY tables LOOP
    FOR colname IN
      SELECT attname FROM pg_attribute
       WHERE attrelid = format('public.%I', t)::regclass AND attnum > 0 AND NOT attisdropped
    LOOP
      seq := pg_get_serial_sequence(format('public.%I', t), colname);
      IF seq IS NOT NULL THEN
        EXECUTE format(
          'SELECT setval(%L, coalesce((SELECT max(%I) FROM public.%I), 1))',
          seq, colname, t);
      END IF;
    END LOOP;
  END LOOP;

  -- Profiles restored in place, every column but the primary key, so the row is
  -- byte-identical to the baseline and demo.baseline_drift() can read clean.
  -- deleted_at/deleted_by come back too, so a deactivation cannot outlive the hour.
  UPDATE public.profiles p
     SET full_name    = b.full_name,
         role         = b.role,
         avatar_color = b.avatar_color,
         created_at   = b.created_at,
         updated_at   = b.updated_at,
         avatar_url   = b.avatar_url,
         is_system    = b.is_system,
         deleted_at   = b.deleted_at,
         deleted_by   = b.deleted_by
    FROM jsonb_populate_recordset(
           NULL::public.profiles,
           (SELECT jsonb_agg(row_data) FROM demo.baseline WHERE table_name = 'profiles')
         ) b
   WHERE p.id = b.id;

  FOREACH t IN ARRAY all_t LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER USER', t);
  END LOOP;

  -- Avatar objects: see WHAT IT DOES NOT DO. Reported, not deleted.
  SELECT count(*) INTO orphan_avatars
    FROM storage.objects
   WHERE bucket_id = 'avatars'
     AND (storage.foldername(name))[1] IN (SELECT id::text FROM public.profiles WHERE NOT is_system);
  IF orphan_avatars > 0 THEN
    RAISE WARNING
      'avatar object(s) belonging to demo accounts are present (%). storage.protect_delete() blocks removing them from SQL -- use the Storage API, and apply 01-restrict-demo-account.sql to stop new uploads.',
      orphan_avatars;
  END IF;

  SELECT string_agg(p.id::text, ', ') INTO strays
    FROM public.profiles p
   WHERE NOT p.is_system
     AND NOT EXISTS (
       SELECT 1 FROM demo.baseline b
        WHERE b.table_name = 'profiles' AND (b.row_data ->> 'id')::uuid = p.id);
  IF strays IS NOT NULL THEN
    RAISE WARNING 'profile(s) not in the demo baseline are present: %. A signup reached this project; see 03-clear-seed.sql.', strays;
  END IF;

  RAISE NOTICE 'demo household restored to baseline captured %',
    (SELECT max(captured_at) FROM demo.baseline_meta);
END;
$fn$;

-- "Does the demo currently match its baseline", without running a reset.
CREATE OR REPLACE FUNCTION demo.baseline_drift()
RETURNS TABLE (table_name text, live_rows bigint, baseline_rows bigint, matches boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, demo
AS $fn$
DECLARE
  t         text;
  live_hash text;
  base_hash text;
  live_n    bigint;
  base_n    bigint;
BEGIN
  FOREACH t IN ARRAY demo.managed_tables() || ARRAY['profiles'] LOOP
    EXECUTE format(
      'SELECT count(*), md5(coalesce(string_agg(to_jsonb(x)::text, '''' ORDER BY to_jsonb(x)::text), '''')) FROM public.%I x', t)
      INTO live_n, live_hash;
    SELECT count(*), md5(coalesce(string_agg(row_data::text, '' ORDER BY row_data::text), ''))
      INTO base_n, base_hash
      FROM demo.baseline b WHERE b.table_name = t;
    RETURN QUERY SELECT t, live_n, base_n, (live_hash = base_hash);
  END LOOP;
END;
$fn$;

REVOKE ALL ON FUNCTION demo.reset_demo_data()  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION demo.capture_baseline() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION demo.baseline_drift()   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION demo.managed_tables()   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA demo        FROM PUBLIC, anon, authenticated;

-- Hourly, replacing whatever 02-reset-job.sql scheduled. pg_cron must be enabled:
--   CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule('reset-demo-data')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'reset-demo-data');

SELECT cron.schedule('reset-demo-data', '0 * * * *', $job$SELECT demo.reset_demo_data()$job$);
