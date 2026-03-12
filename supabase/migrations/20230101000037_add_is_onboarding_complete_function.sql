-- Función para verificar si el onboarding está completo
-- Retorna true si ya existe al menos un perfil de usuario registrado
CREATE OR REPLACE FUNCTION public.is_onboarding_complete()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.profiles LIMIT 1);
END;
$function$;
