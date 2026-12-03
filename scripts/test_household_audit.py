"""Audit capture, authorization, and retention against disposable PostgreSQL."""

import json
import unittest

import test_investment_reconciliation as base


AUDIT = "home_intelligence_private"
SUBSCRIPTION = "40000000-0000-4000-8000-000000000001"
LIST = "public.list_household_audit_events"


class HouseholdAuditTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.InvestmentReconciliationTests.setUpClass.__func__(cls)
        cls.sql(f"UPDATE public.profiles SET role = 'admin' WHERE id = '{base.ACTOR}';")

    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    sql = classmethod(base.InvestmentReconciliationTests.sql.__func__)

    def setUp(self):
        self.sql(f"""
          UPDATE {AUDIT}.household_audit_config SET activated_at = NULL;
          DELETE FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';
          DELETE FROM {AUDIT}.household_audit_events;
        """)

    def activate(self):
        self.sql(f"UPDATE {AUDIT}.household_audit_config SET activated_at = statement_timestamp();")

    def create_subscription(self):
        # This existing insert path accepts an owner who differs from the session actor.
        self.sql(f"""
          INSERT INTO public.subscriptions (id, service_name, cost_ars, description, created_by)
          VALUES ('{SUBSCRIPTION}', 'private label', 123.45, 'private note', '{base.ACTOR}');
        """, actor=base.MEMBER)

    def events(self, args=""):
        return json.loads(self.sql(
            f"SELECT coalesce(jsonb_agg(e), '[]') FROM {LIST}({args}) e;",
            actor=base.ACTOR,
        ).stdout)

    def test_capture_activation_actor_and_selected_values(self):
        self.create_subscription()
        self.assertEqual(self.events(), [])
        self.sql(f"DELETE FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';")
        self.activate()
        self.create_subscription()

        [event] = self.events()
        self.assertEqual(event["action"], "subscription.insert")
        self.assertEqual(event["actor_id"], base.MEMBER)
        self.assertEqual(event["record_id"], SUBSCRIPTION)

        effect = self.sql(f"SELECT to_jsonb(e) FROM {AUDIT}.household_audit_effects e;").stdout
        self.assertNotIn("private", effect)
        created = json.loads(effect)
        self.assertIsNone(created["before_values"])
        self.assertEqual(created["after_values"]["cost_ars"], "123.45")
        self.assertIsNone(created["after_values"]["renewal_date"])

        self.sql(f"""
          UPDATE public.subscriptions SET cost_usd = 19.98, renewal_date = '2026-12-19',
            description = 'another private note' WHERE id = '{SUBSCRIPTION}';
        """, actor=base.ACTOR)
        updated = json.loads(self.sql(f"""
          SELECT to_jsonb(e) FROM {AUDIT}.household_audit_effects e WHERE operation = 'update';
        """).stdout)
        self.assertEqual(set(updated["changed_fields"]), {"cost_usd", "renewal_date", "description"})
        self.assertEqual(updated["before_values"], {"cost_usd": "0.00", "renewal_date": None})
        self.assertEqual(updated["after_values"], {"cost_usd": "19.98", "renewal_date": "2026-12-19"})

        self.sql(f"DELETE FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';")
        deleted = self.events()[0]
        self.assertEqual(deleted["action"], "subscription.delete")
        self.assertEqual(deleted["actor_kind"], "unknown")
        self.assertIsNone(deleted["actor_id"])
        self.assertEqual(self.sql(f"""
          SELECT before_values ->> 'cost_usd' FROM {AUDIT}.household_audit_effects
          WHERE operation = 'delete' AND after_values IS NULL;
        """).stdout.strip(), "19.98")

    def test_rollback_and_no_op_are_not_events(self):
        self.activate()
        self.create_subscription()
        self.sql(f"""
          UPDATE public.subscriptions SET cost_ars = cost_ars, updated_by = '{base.ACTOR}'
          WHERE id = '{SUBSCRIPTION}';
          BEGIN;
          UPDATE public.subscriptions SET cost_ars = 999 WHERE id = '{SUBSCRIPTION}';
          ROLLBACK;
        """, actor=base.ACTOR)
        self.assertEqual([event["action"] for event in self.events()], ["subscription.insert"])
        self.assertEqual(self.sql(f"""
          SELECT cost_ars FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';
        """).stdout.strip(), "123.45")

    def test_failed_audit_insert_rolls_back_the_business_write(self):
        self.activate()
        self.create_subscription()
        self.sql(f"""
          ALTER TABLE {AUDIT}.household_audit_events ADD CONSTRAINT reject_test_update
          CHECK (action <> 'subscription.update');
        """)
        try:
            result = self.sql(f"""
              UPDATE public.subscriptions SET cost_ars = 999 WHERE id = '{SUBSCRIPTION}';
            """, actor=base.ACTOR, check=False)
            self.assertIn("reject_test_update", result.stderr)
            self.assertEqual(self.sql(f"""
              SELECT cost_ars FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';
            """).stdout.strip(), "123.45")
            self.assertEqual([event["action"] for event in self.events()], ["subscription.insert"])
        finally:
            self.sql(f"ALTER TABLE {AUDIT}.household_audit_events DROP CONSTRAINT reject_test_update;")

    def test_current_admin_role_required_and_no_direct_access(self):
        self.activate()
        self.create_subscription()
        for actor in (base.MEMBER, base.VIEWER):
            with self.subTest(actor=actor):
                result = self.sql(f"SELECT * FROM {LIST}();", actor=actor, check=False)
                self.assertIn("42501", result.stderr)

        for statement in (
            f"SELECT * FROM {AUDIT}.household_audit_events;",
            f"DELETE FROM {AUDIT}.household_audit_events;",
            f"UPDATE {AUDIT}.household_audit_config SET activated_at = NULL;",
            f"SELECT {AUDIT}.purge_expired_household_audit();",
            "TRUNCATE public.subscriptions;",
        ):
            with self.subTest(statement=statement):
                self.assertIn("42501", self.sql(statement, actor=base.ACTOR, check=False).stderr)

        for role in ("anon", "service_role"):
            with self.subTest(role=role):
                result = self.sql(f"SET ROLE {role}; SELECT * FROM {LIST}();", check=False)
                self.assertIn("42501", result.stderr)

        try:
            self.sql(f"UPDATE public.profiles SET role = 'member' WHERE id = '{base.ACTOR}';")
            result = self.sql(f"SELECT * FROM {LIST}();", actor=base.ACTOR, check=False)
            self.assertIn("42501", result.stderr)
            self.sql(f"""
              UPDATE public.profiles SET role = 'admin', deleted_at = statement_timestamp()
              WHERE id = '{base.ACTOR}';
            """)
            result = self.sql(f"SELECT * FROM {LIST}();", actor=base.ACTOR, check=False)
            self.assertIn("42501", result.stderr)
        finally:
            self.sql(f"UPDATE public.profiles SET role = 'admin', deleted_at = NULL WHERE id = '{base.ACTOR}';")

    def test_cursor_ties_expiry_and_purge(self):
        self.activate()
        self.create_subscription()
        self.sql(f"""
          UPDATE public.subscriptions SET cost_usd = 20 WHERE id = '{SUBSCRIPTION}';
          UPDATE public.subscriptions SET cost_usd = 21 WHERE id = '{SUBSCRIPTION}';
          UPDATE {AUDIT}.household_audit_events
          SET occurred_at = CASE WHEN action = 'subscription.insert'
            THEN {AUDIT}.household_audit_cutoff() - interval '1 second'
            ELSE statement_timestamp() END;
        """)
        [first, second] = self.events()
        self.assertGreater(first["id"], second["id"])
        self.assertEqual(self.events("p_limit => 1"), [first])
        self.assertEqual(self.events(f"'{first['occurred_at']}', '{first['id']}', 1"), [second])
        self.assertEqual(self.sql(f"SELECT {AUDIT}.purge_expired_household_audit();").stdout.strip(), "1")
        self.assertEqual(self.sql(f"SELECT count(*) FROM {AUDIT}.household_audit_effects;").stdout.strip(), "2")


if __name__ == "__main__":
    unittest.main()
