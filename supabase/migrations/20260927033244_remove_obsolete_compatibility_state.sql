-- Retire compatibility state after verifying it is unused in both live projects.
-- This migration deliberately refuses to discard historical account or owner data.
-- On the shared demo/blog project, apply reviewed SQL out of band; never add this
-- version to the blog's migration ledger.

BEGIN;

DO $$
DECLARE
  synthetic_user_id uuid := '00000000-0000-0000-0000-000000000001';
  reference_column record;
  has_reference boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM public.accounts WHERE type = 'legacy') THEN
    RAISE EXCEPTION 'Legacy accounts need a reviewed account-by-account migration before removing their type';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.subscriptions
    WHERE status IS NOT NULL
      AND (
        is_active IS DISTINCT FROM (status <> 'inactivo')
        OR is_trial IS DISTINCT FROM (status = 'en_prueba')
      )
  ) THEN
    RAISE EXCEPTION 'Subscription status and compatibility flags disagree; reconcile those rows before dropping the flags';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = synthetic_user_id AND NOT is_system
  ) OR EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = synthetic_user_id AND email IS DISTINCT FROM 'deleted-user@system.internal'
  ) THEN
    RAISE EXCEPTION 'The synthetic user ID belongs to a different identity';
  END IF;

  -- Include blog tables in public, Auth, and Storage. Do not let an ON DELETE
  -- CASCADE or SET NULL silently erase attribution outside this application.
  FOR reference_column IN
    SELECT table_schema, table_name, column_name
    FROM information_schema.columns
    WHERE table_schema IN ('public', 'auth', 'storage')
      AND data_type = 'uuid'
      AND NOT (table_schema = 'public' AND table_name = 'profiles' AND column_name = 'id')
      AND NOT (table_schema = 'auth' AND table_name = 'users' AND column_name = 'id')
  LOOP
    EXECUTE format(
      'SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I = $1)',
      reference_column.table_schema,
      reference_column.table_name,
      reference_column.column_name
    ) INTO has_reference USING synthetic_user_id;

    IF has_reference THEN
      RAISE EXCEPTION 'Synthetic user still referenced by %.%.%',
        reference_column.table_schema,
        reference_column.table_name,
        reference_column.column_name;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM storage.objects WHERE owner_id = synthetic_user_id::text
  ) THEN
    RAISE EXCEPTION 'Synthetic user still owns Storage objects';
  END IF;
END $$;

-- No live account uses the artificial type. A historical row would need its
-- own valuation review, so the guard above refuses to relabel it blindly.
ALTER TABLE public.accounts DROP CONSTRAINT accounts_type_check;
ALTER TABLE public.accounts ADD CONSTRAINT accounts_type_check
  CHECK (type IN ('cash', 'bank', 'digital_wallet', 'credit_card', 'savings', 'investment'));

-- status has been the write source of truth; fill any pre-status rows from
-- their old flags, then remove the duplicated state.
UPDATE public.subscriptions
SET status = CASE
  WHEN is_trial IS TRUE THEN 'en_prueba'
  WHEN is_active IS FALSE THEN 'inactivo'
  ELSE 'activo'
END
WHERE status IS NULL;
ALTER TABLE public.subscriptions ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.subscriptions DROP COLUMN is_active, DROP COLUMN is_trial;

-- Deactivation retains each real member's profile and attribution. The old
-- shared placeholder has no remaining references and is no longer created.
DELETE FROM public.profiles
WHERE id = '00000000-0000-0000-0000-000000000001' AND is_system;
DELETE FROM auth.users
WHERE id = '00000000-0000-0000-0000-000000000001'
  AND email = 'deleted-user@system.internal';

COMMIT;
