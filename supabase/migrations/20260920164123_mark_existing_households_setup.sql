-- Migration 098: mark households that predate the setup flow as already set up
--
-- The dashboard sends an admin to /auth/setup until setup_completed is set.
-- Without this, every household that existed before the first-run wizard would
-- be pushed into configuring a home it has already been living in.
--
-- The EXISTS check is what distinguishes the two cases: on a fresh database
-- profiles holds only the system placeholder, so nothing is written and the
-- wizard runs as intended.

INSERT INTO public.settings (key, value, description)
SELECT
  'setup_completed',
  'true',
  'Marcado por migración: el hogar ya existía antes de la configuración inicial.'
WHERE EXISTS (SELECT 1 FROM public.profiles WHERE NOT is_system)
ON CONFLICT (key) DO NOTHING;
