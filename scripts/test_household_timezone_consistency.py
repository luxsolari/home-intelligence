"""Regression: compare candidate day functions at a synthetic fixed instant.

Uses the disposable Docker-only migration harness; no hosted database is touched.
The cloned functions differ from the deployed definitions only in their names and
clock expressions. This exercises their actual settings and zone resolution.
"""
import unittest
import test_investment_reconciliation as base


class HouseholdTimezoneConsistency(base.InvestmentReconciliationTests):
    def test_spoofed_guc_does_not_change_dates(self):
        result = self.sql("""
          BEGIN;
          INSERT INTO public.settings(key,value) VALUES ('user_timezone','UTC')
            ON CONFLICT(key) DO UPDATE SET value=excluded.value;
          SELECT set_config('home_intelligence.household_timezone','Pacific/Kiritimati',true);
          SELECT home_intelligence_private.investment_today() = (current_timestamp AT TIME ZONE 'UTC')::date,
                 home_intelligence_private.valuation_today() = (clock_timestamp() AT TIME ZONE 'UTC')::date;
          ROLLBACK;
        """)
        self.assertEqual(result.stdout.strip().splitlines()[-1], 't|t')

    def test_mapping_lifecycle_rollback_and_permissions(self):
        result = self.sql("""
          BEGIN;
          DELETE FROM public.settings WHERE key='user_timezone';
          SELECT zone_name FROM home_intelligence_private.household_timezone;
          INSERT INTO public.settings(key,value) VALUES ('user_timezone','aMeRiCa/nEw_yOrK');
          SELECT lower(zone_name) FROM home_intelligence_private.household_timezone;
          UPDATE public.settings SET value='UTC+12' WHERE key='user_timezone';
          SELECT zone_name FROM home_intelligence_private.household_timezone;
          UPDATE public.settings SET value='UTC' WHERE key='user_timezone';
          SAVEPOINT original;
          UPDATE public.settings SET key='other_timezone_test' WHERE key='user_timezone';
          SELECT zone_name FROM home_intelligence_private.household_timezone;
          ROLLBACK TO original;
          SELECT zone_name FROM home_intelligence_private.household_timezone;
          TRUNCATE public.settings;
          SELECT zone_name FROM home_intelligence_private.household_timezone;
          ROLLBACK;
          SELECT has_table_privilege('service_role','home_intelligence_private.household_timezone','UPDATE'),
                 has_table_privilege('authenticated','home_intelligence_private.household_timezone','SELECT');
        """)
        self.assertEqual(result.stdout.strip().splitlines(), [
            'America/Argentina/Buenos_Aires', 'america/new_york',
            'America/Argentina/Buenos_Aires', 'America/Argentina/Buenos_Aires',
            'UTC', 'America/Argentina/Buenos_Aires', 'f|f'])

    def test_offsets_use_balance_catalog_fallback_at_boundary(self):
        result = self.sql("""
          BEGIN;
          DO $clone$
          DECLARE definition text;
          BEGIN
            SELECT pg_get_functiondef('home_intelligence_private.investment_today()'::regprocedure) INTO definition;
            definition := replace(definition, 'investment_today()', 'test_investment_today()');
            definition := replace(definition, 'CURRENT_TIMESTAMP', $$TIMESTAMPTZ '2025-01-01 06:00:00+00'$$);
            definition := replace(definition, 'current_timestamp', $$TIMESTAMPTZ '2025-01-01 06:00:00+00'$$);
            EXECUTE definition;
            SELECT pg_get_functiondef('home_intelligence_private.valuation_today()'::regprocedure) INTO definition;
            definition := replace(definition, 'valuation_today()', 'test_valuation_today()');
            definition := replace(definition, 'clock_timestamp()', $$TIMESTAMPTZ '2025-01-01 06:00:00+00'$$);
            EXECUTE definition;
          END $clone$;
          INSERT INTO public.settings(key,value) VALUES ('user_timezone','+12:00')
            ON CONFLICT(key) DO UPDATE SET value=excluded.value;
          WITH balance AS (
            SELECT (TIMESTAMPTZ '2025-01-01 06:00:00+00' AT TIME ZONE coalesce(
              (SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name)=lower(
                (SELECT value FROM public.settings WHERE key='user_timezone')) LIMIT 1),
              'America/Argentina/Buenos_Aires'))::date AS day
          ) SELECT day, home_intelligence_private.test_investment_today(),
                   home_intelligence_private.test_valuation_today() FROM balance;
          ROLLBACK;
        """)
        balance, investment, valuation = result.stdout.strip().split('|')
        self.assertEqual((investment, valuation), (balance, balance))


if __name__ == '__main__':
    unittest.main()
