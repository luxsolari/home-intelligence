-- Otorga permisos de tabla a los roles de PostgREST para la tabla accounts.
-- GRANT ON ALL TABLES solo aplica a tablas existentes al momento de ejecución,
-- por lo que cada tabla nueva creada después del migration 041 necesita su propio GRANT.

GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts TO authenticated;
GRANT SELECT ON public.accounts TO anon;
GRANT ALL ON public.accounts TO service_role;
