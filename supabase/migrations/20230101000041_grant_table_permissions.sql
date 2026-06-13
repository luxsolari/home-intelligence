-- Grant schema usage and table-level permissions that Supabase hosted platform
-- applies automatically but are absent in local dev migrations.
--
-- RLS policies (migration 016) filter rows; these grants enable PostgREST
-- to reach the tables at all. Without them, queries return "permission denied
-- for table X" even when the JWT is valid.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- authenticated role: full DML (RLS policies restrict per-row access)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- anon role: read-only (RLS blocks all rows anyway since policies require authenticated)
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;

-- service_role bypasses RLS and needs full access
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
