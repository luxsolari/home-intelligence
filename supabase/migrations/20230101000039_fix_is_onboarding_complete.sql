-- ============================================================
-- 039: Fix is_onboarding_complete to exclude system profiles
--
-- The placeholder profile inserted by migration 038 caused
-- is_onboarding_complete() to return true on a fresh DB,
-- routing the first real sign-up through the email confirmation
-- flow instead of the admin auto-confirm path.
-- ============================================================

CREATE OR REPLACE FUNCTION public.is_onboarding_complete()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.profiles WHERE NOT is_system LIMIT 1);
END;
$function$;
