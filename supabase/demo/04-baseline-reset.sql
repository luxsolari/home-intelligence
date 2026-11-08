-- Demo only; not a migration. Apply after seeding, then capture a clean baseline.
-- psql "$DEMO_DATABASE_URL" -v ON_ERROR_STOP=1 -f 04-baseline-reset.sql
-- SELECT demo.capture_baseline();  -- verify with demo.baseline_drift()
--
-- Hourly restore covers additions, edits, and deletions. It refuses empty or
-- schema-stale baselines. After the investment guard migration it also refuses
-- saved investment review candidates and unresolved private review metadata;
-- reconcile and recapture rather than clearing flags or forcing a restore.
-- Resets require READ COMMITTED isolation once that guard is installed.
-- User triggers are disabled within the transaction;
-- foreign keys still apply, so managed_tables() order matters.
-- Storage objects and unknown Auth users are excluded; 01 blocks demo uploads,
-- and 03 handles deliberate reseeding. See the private Operations/Demo guide.

CREATE SCHEMA IF NOT EXISTS demo;

-- Baseline rows use a surrogate key because managed tables have different keys.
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

-- Parents first for inserts; reverse order for deletes. Price history and
-- admin-only settings stay outside the hourly reset; profiles are restored separately.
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

-- Include metadata already installed at provisioning time. Build the concrete
-- list once so older installations can still be retrofitted by later migrations.
-- Metadata must follow its parent for FK-safe restore and reverse delete.
DO $metadata$
DECLARE
  definition text;
BEGIN
  SELECT pg_get_functiondef('demo.managed_tables()'::regprocedure) INTO definition;
  IF to_regclass('public.account_reference_fx') IS NOT NULL THEN
    definition := replace(definition, '''accounts'',', '''accounts'', ''account_reference_fx'',');
  END IF;
  IF to_regclass('public.investment_transfer_provenance') IS NOT NULL THEN
    definition := replace(definition, '''transactions'',', '''transactions'', ''investment_transfer_provenance'',');
  END IF;
  IF to_regclass('public.generated_transfer_fx') IS NOT NULL THEN
    definition := replace(definition, '''investment_transfer_provenance'',', '''investment_transfer_provenance'', ''generated_transfer_fx'',');
  END IF;
  EXECUTE definition;
END;
$metadata$;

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
  -- The candidate migration installs this hook and retrofits existing resets.
  -- Dynamic lookup keeps demo provisioning usable before that migration.
  IF to_regprocedure('home_intelligence_private.prepare_demo_investment_reset()') IS NOT NULL THEN
    EXECUTE 'SELECT home_intelligence_private.prepare_demo_investment_reset()';
  END IF;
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

-- Hourly, replacing the former creator-based reset. pg_cron must be enabled:
--   CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule('reset-demo-data')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'reset-demo-data');

SELECT cron.schedule('reset-demo-data', '0 * * * *', $job$SELECT demo.reset_demo_data()$job$);
