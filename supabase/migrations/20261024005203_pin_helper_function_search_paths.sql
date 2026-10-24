BEGIN;

-- Built-ins resolve through pg_catalog; application tables are schema-qualified.
ALTER FUNCTION public.is_onboarding_complete() SET search_path = '';
ALTER FUNCTION public.generate_avatar_color(text) SET search_path = '';
ALTER FUNCTION public.handle_updated_at() SET search_path = '';
ALTER FUNCTION public.update_updated_at_column() SET search_path = '';

COMMIT;
