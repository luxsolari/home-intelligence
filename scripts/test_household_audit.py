"""Audit capture, authorization, and retention against disposable PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
import json
import unittest

import test_investment_reconciliation as base


AUDIT = "home_intelligence_private"
SUBSCRIPTION = "40000000-0000-4000-8000-000000000001"
REQUEST = "50000000-0000-4000-8000-000000000001"
PROJECTION = "60000000-0000-4000-8000-000000000001"
CATEGORY = "70000000-0000-4000-8000-000000000001"
SUBSCRIPTION_CATEGORY = "70000000-0000-4000-8000-000000000002"
MANUAL_RATE = "70000000-0000-4000-8000-000000000003"
AUTOMATED_RATE = "70000000-0000-4000-8000-000000000004"
INVESTMENT_REQUEST = "80000000-0000-4000-8000-000000000001"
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
          DELETE FROM {AUDIT}.household_audit_windows;
          DELETE FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';
          DELETE FROM public.pending_edits WHERE id = '{REQUEST}';
          DELETE FROM public.pending_deletions WHERE id = '{REQUEST}';
          DELETE FROM public.transactions WHERE id = '{PROJECTION}';
          DELETE FROM public.accounts WHERE id IN ('{base.ACCOUNT}', '{base.DESTINATION}');
          DELETE FROM public.categories WHERE id = '{CATEGORY}';
          DELETE FROM public.subscription_categories WHERE id = '{SUBSCRIPTION_CATEGORY}';
          DELETE FROM public.exchange_rates WHERE id IN ('{MANUAL_RATE}', '{AUTOMATED_RATE}');
          DELETE FROM {AUDIT}.household_audit_events;
        """)

    def activate(self):
        self.sql(f"UPDATE {AUDIT}.household_audit_config SET activated_at = statement_timestamp();")

    def create_subscription(self, owner=base.ACTOR):
        # This existing insert path accepts an owner who differs from the session actor.
        self.sql(f"""
          INSERT INTO public.subscriptions (id, service_name, cost_ars, description, created_by)
          VALUES ('{SUBSCRIPTION}', 'private label', 123.45, 'private note', '{owner}');
        """, actor=base.MEMBER)

    def events(self, args=""):
        return json.loads(self.sql(
            f"SELECT coalesce(jsonb_agg(e), '[]') FROM {LIST}({args}) e;",
            actor=base.ACTOR,
        ).stdout)

    def request_subscription_edit(self, changes):
        self.sql(f"""
          INSERT INTO public.pending_edits (id, resource_type, resource_id, requested_by, proposed_data)
          VALUES ('{REQUEST}', 'subscription', '{SUBSCRIPTION}', '{base.MEMBER}', {base.json_sql(changes)});
        """, actor=base.MEMBER)

    def resolve_subscription_request(self, kind, approve, actor=base.ACTOR, check=True):
        return self.sql(f"""
          SELECT public.resolve_subscription_request('{REQUEST}', '{kind}', {'true' if approve else 'false'});
        """, actor=actor, check=check)

    def test_subscription_approval_groups_effect_and_can_be_retried(self):
        self.activate()
        self.create_subscription()
        self.request_subscription_edit({"cost_ars": 200, "description": "sensitive proposed note"})
        denied = self.resolve_subscription_request("edit", True, actor=base.MEMBER, check=False)
        self.assertIn("42501", denied.stderr)

        self.resolve_subscription_request("edit", True)
        self.resolve_subscription_request("edit", True)
        self.assertIn("40001", self.resolve_subscription_request("edit", False, check=False).stderr)

        approval, submitted, original = self.events()
        self.assertEqual(approval["action"], "subscription.edit.approved")
        self.assertEqual(approval["actor_id"], base.ACTOR)
        self.assertEqual(submitted["action"], "subscription.edit.requested")
        self.assertEqual(submitted["actor_id"], base.MEMBER)
        self.assertEqual(original["action"], "subscription.insert")
        details = self.sql(f"""
          SELECT jsonb_build_array(e.request_id, e.requester_id, f.before_values, f.after_values, f.changed_fields)
          FROM {AUDIT}.household_audit_events e
          JOIN {AUDIT}.household_audit_effects f ON f.event_id = e.id
          WHERE e.id = '{approval["id"]}';
        """).stdout
        self.assertNotIn("sensitive", details)
        self.assertEqual(json.loads(details), [
            REQUEST, base.MEMBER, {"cost_ars": "123.45"}, {"cost_ars": "200.00"}, ["cost_ars", "description"],
        ])
        self.assertEqual(self.sql(f"""
          SELECT status, resolved_by FROM public.pending_edits WHERE id = '{REQUEST}';
        """).stdout.strip(), f"approved|{base.ACTOR}")
        self.assertEqual(self.sql(f"""
          SELECT count(*) FROM {AUDIT}.subscription_approval_audit_context;
        """).stdout.strip(), "0")

    def test_subscription_approval_rolls_back_on_request_write_failure(self):
        self.activate()
        self.create_subscription()
        self.request_subscription_edit({"cost_ars": 135})
        self.sql(f"""
          ALTER TABLE public.pending_edits ADD CONSTRAINT reject_test_approval
          CHECK (id <> '{REQUEST}' OR status <> 'approved');
        """)
        try:
            result = self.resolve_subscription_request("edit", True, check=False)
            self.assertIn("reject_test_approval", result.stderr)
            self.assertEqual(self.sql(f"""
              SELECT s.cost_ars, r.status FROM public.subscriptions s
              CROSS JOIN public.pending_edits r
              WHERE s.id = '{SUBSCRIPTION}' AND r.id = '{REQUEST}';
            """).stdout.strip(), "123.45|pending")
            self.assertEqual([event["action"] for event in self.events()], [
                "subscription.edit.requested", "subscription.insert",
            ])
        finally:
            self.sql("ALTER TABLE public.pending_edits DROP CONSTRAINT reject_test_approval;")

    def test_subscription_requests_use_live_baseline_and_block_direct_decisions(self):
        self.activate()
        self.create_subscription()
        forged = self.sql(f"""
          INSERT INTO public.pending_edits (id, resource_type, resource_id, requested_by, proposed_data, status)
          VALUES ('{REQUEST}', 'subscription', '{SUBSCRIPTION}', '{base.MEMBER}', '{{"cost_ars":200}}', 'approved');
        """, actor=base.MEMBER, check=False)
        self.assertIn("22023", forged.stderr)

        submission = f"""
          INSERT INTO public.pending_edits (
            id, resource_type, resource_id, requested_by, proposed_data, original_data, subscription_revision
          ) VALUES (
            '{REQUEST}', 'subscription', '{SUBSCRIPTION}', '{base.MEMBER}',
            '{{"cost_ars":200}}', '{{"cost_ars":1}}', gen_random_uuid()
          ) ON CONFLICT (id) DO NOTHING;
        """
        self.sql(submission, actor=base.MEMBER)
        self.sql(submission, actor=base.MEMBER)
        self.assertEqual([event["action"] for event in self.events()], [
            "subscription.edit.requested", "subscription.insert",
        ])
        baseline = self.sql(f"""
          SELECT r.original_data = '{{"cost_ars":123.45}}'::jsonb,
                 r.subscription_revision = s.request_revision
          FROM public.pending_edits r JOIN public.subscriptions s ON s.id = r.resource_id
          WHERE r.id = '{REQUEST}';
        """).stdout.strip()
        self.assertEqual(baseline, "t|t")

        for changes in (
            "status = 'approved'",
            "status = 'rejected', resolved_at = statement_timestamp()",
            "subscription_revision = NULL",
            "resource_type = 'account'",
            """proposed_data = '{"cost_ars": 1000}'::jsonb""",
        ):
            with self.subTest(changes=changes):
                result = self.sql(f"""
                  UPDATE public.pending_edits SET {changes} WHERE id = '{REQUEST}';
                """, actor=base.ACTOR, check=False)
                self.assertIn("42501", result.stderr)

        self.sql(f"""
          UPDATE public.subscriptions SET cost_ars = 140 WHERE id = '{SUBSCRIPTION}';
        """, actor=base.ACTOR)
        stale = self.resolve_subscription_request("edit", True, check=False)
        self.assertIn("40001", stale.stderr)
        self.assertEqual(self.sql(f"""
          SELECT s.cost_ars, r.status
          FROM public.pending_edits r JOIN public.subscriptions s ON s.id = r.resource_id
          WHERE r.id = '{REQUEST}';
        """).stdout.strip(), "140.00|pending")
        self.assertEqual([event["action"] for event in self.events()], [
            "subscription.update", "subscription.edit.requested", "subscription.insert",
        ])
        self.resolve_subscription_request("edit", False)
        # Notification acknowledgement does not change the decision or add an event.
        self.sql(f"""
          UPDATE public.pending_edits SET member_notified_at = statement_timestamp() WHERE id = '{REQUEST}';
        """, actor=base.ACTOR)
        self.assertEqual(self.events()[0]["action"], "subscription.edit.rejected")
        self.assertEqual(len(self.events()), 4)

    def test_concurrent_subscription_delete_decisions_record_one_outcome(self):
        self.activate()
        self.create_subscription()
        self.sql(f"""
          INSERT INTO public.pending_deletions (id, resource_type, resource_id, requested_by)
          VALUES ('{REQUEST}', 'subscription', '{SUBSCRIPTION}', '{base.MEMBER}');
        """, actor=base.MEMBER)
        with ThreadPoolExecutor(max_workers=2) as executor:
            approve = executor.submit(self.resolve_subscription_request, "delete", True, check=False)
            reject = executor.submit(self.resolve_subscription_request, "delete", False, check=False)
            outcomes = (approve.result(), reject.result())
        self.assertEqual(sum(result.returncode == 0 for result in outcomes), 1)
        self.assertTrue(any("40001" in result.stderr for result in outcomes))

        decision = "approved" if outcomes[0].returncode == 0 else "rejected"
        event, submitted, original = self.events()
        self.assertEqual(event["action"], f"subscription.delete.{decision}")
        self.assertEqual(submitted["action"], "subscription.delete.requested")
        self.assertEqual(original["action"], "subscription.insert")
        self.assertEqual(self.sql(f"""
          SELECT status FROM public.pending_deletions WHERE id = '{REQUEST}';
        """).stdout.strip(), decision)
        self.assertEqual(self.sql(f"""
          SELECT count(*) FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';
        """).stdout.strip(), "0" if decision == "approved" else "1")
        self.assertEqual(self.sql(f"""
          SELECT count(*) FROM {AUDIT}.household_audit_effects WHERE event_id = '{event["id"]}';
        """).stdout.strip(), "1" if decision == "approved" else "0")

    def test_subscription_deletion_request_is_stale_after_recreation(self):
        self.activate()
        self.create_subscription()
        self.sql(f"""
          INSERT INTO public.pending_deletions (id, resource_type, resource_id, requested_by)
          VALUES ('{REQUEST}', 'subscription', '{SUBSCRIPTION}', '{base.MEMBER}');
        """, actor=base.MEMBER)
        self.sql(f"DELETE FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';", actor=base.ACTOR)
        self.create_subscription()

        stale = self.resolve_subscription_request("delete", True, check=False)
        self.assertIn("40001", stale.stderr)
        self.assertEqual(self.sql(f"""
          SELECT status FROM public.pending_deletions WHERE id = '{REQUEST}';
        """).stdout.strip(), "pending")
        self.assertNotIn("subscription.delete.approved", [event["action"] for event in self.events()])

    def test_inactive_capture_preserves_staged_rollout_and_legacy_requests(self):
        self.create_subscription()
        self.request_subscription_edit({"cost_ars": 200})
        self.sql(f"""
          UPDATE public.pending_edits SET status = 'rejected', resolved_by = '{base.ACTOR}',
            resolved_at = statement_timestamp() WHERE id = '{REQUEST}';
        """, actor=base.ACTOR)
        self.assertEqual(self.events(), [])

        # A pre-migration request has no server revision; its existing approval flow remains valid.
        self.sql(f"""
          DELETE FROM public.pending_edits WHERE id = '{REQUEST}';
          ALTER TABLE public.pending_edits DISABLE TRIGGER guard_subscription_requests;
          INSERT INTO public.pending_edits (id, resource_type, resource_id, requested_by, proposed_data)
          VALUES ('{REQUEST}', 'subscription', '{SUBSCRIPTION}', '{base.MEMBER}', '{{"cost_ars":200}}');
          ALTER TABLE public.pending_edits ENABLE TRIGGER guard_subscription_requests;
        """)
        self.activate()
        self.resolve_subscription_request("edit", True)
        [event] = self.events()
        self.assertEqual(event["action"], "subscription.edit.approved")
        self.assertEqual(self.sql(f"""
          SELECT cost_ars FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';
        """).stdout.strip(), "200.00")

    def test_ledger_actions_preserve_currency_buckets_and_redact_private_text(self):
        self.sql(f"""
          INSERT INTO public.member_permissions (user_id, resource_type, edit_mode)
          VALUES ('{base.MEMBER}', 'transaction', 'allow')
          ON CONFLICT (user_id, resource_type) WHERE user_id IS NOT NULL
          DO UPDATE SET edit_mode = 'allow';
        """)
        self.activate()
        self.sql(f"""
          INSERT INTO public.accounts (
            id, name, type, currency, initial_balance, initial_balance_date, notes, created_by
          )
          VALUES (
            '{base.ACCOUNT}', 'private account name', 'bank', 'ARS', 500.50,
            '2026-11-01', 'private account note', '{base.MEMBER}'
          );
          INSERT INTO public.transactions (
            id, account_id, transaction_type, description, notes,
            amount_ars, amount_usd_oficial, amount_usd_crypto,
            transaction_date, month, year, is_projected, created_by
          ) VALUES (
            '{PROJECTION}', '{base.ACCOUNT}', 'expense', 'private transaction name', 'private transaction note',
            210.70, 2.10, 2.01, '2026-11-15', 11, 2026, true, '{base.MEMBER}'
          );
          UPDATE public.transactions
          SET is_projected = false, amount_ars = 220.65, amount_usd_oficial = NULL,
            amount_usd_crypto = 2.20, description = 'private amended name'
          WHERE id = '{PROJECTION}';
        """, actor=base.MEMBER)
        by_action = {event["action"]: event for event in self.events()}
        self.assertEqual(set(by_action), {
            "account.insert", "projection.insert", "projection.confirm",
        })
        confirmed = by_action["projection.confirm"]
        self.assertEqual(confirmed["actor_id"], base.MEMBER)
        self.assertEqual(confirmed["record_id"], PROJECTION)
        effect = json.loads(self.sql(f"""
          SELECT to_jsonb(f) FROM {AUDIT}.household_audit_effects f WHERE event_id = '{confirmed["id"]}';
        """).stdout)
        self.assertEqual(effect["before_values"], {
            "amount_ars": "210.70", "amount_usd_oficial": "2.10", "amount_usd_crypto": "2.01",
            "is_projected": True,
        })
        self.assertEqual(effect["after_values"], {
            "amount_ars": "220.65", "amount_usd_oficial": None, "amount_usd_crypto": "2.20",
            "is_projected": False,
        })
        self.assertIn("description", effect["changed_fields"])

        details = self.sql(f"SELECT jsonb_agg(to_jsonb(f)) FROM {AUDIT}.household_audit_effects f;").stdout
        self.assertNotIn("private", details)
        account_event = next(f for f in json.loads(details) if f["resource"] == "account")
        self.assertEqual(account_event["after_values"]["initial_balance"], "500.50")
        self.assertEqual(account_event["after_values"]["initial_balance_date"], "2026-11-01")
        self.assertEqual(account_event["after_values"]["currency"], "ARS")
        opening = next(f for f in json.loads(details) if f["after_values"].get("is_account_opening_balance"))
        self.assertEqual(opening["event_id"], by_action["account.insert"]["id"])

        self.sql(f"""
          UPDATE public.accounts SET updated_at = statement_timestamp(), updated_by = '{base.ACTOR}'
          WHERE id = '{base.ACCOUNT}';
        """, actor=base.ACTOR)
        self.assertEqual(len(self.events()), 3)

    def test_account_approval_groups_the_generated_opening_balance(self):
        self.activate()
        self.sql(f"""
          INSERT INTO public.accounts (id, name, type, initial_balance, initial_balance_date, created_by)
          VALUES ('{base.ACCOUNT}', 'test ledger account', 'bank', 20, '2026-11-01', '{base.MEMBER}');
          INSERT INTO public.pending_edits (id, resource_type, resource_id, requested_by, proposed_data, original_data)
          VALUES ('{REQUEST}', 'account', '{base.ACCOUNT}', '{base.MEMBER}',
            '{{"initial_balance": 45, "updated_by": "{base.VIEWER}"}}', '{{"initial_balance": 1}}');
        """, actor=base.MEMBER)

        bypass = self.sql(f"""
          UPDATE public.pending_edits SET status = 'approved' WHERE id = '{REQUEST}';
        """, actor=base.ACTOR, check=False)
        self.assertIn("42501", bypass.stderr)
        approval = f"SELECT public.resolve_ledger_request('{REQUEST}', 'edit', true);"
        self.sql(approval, actor=base.ACTOR)
        self.sql(approval, actor=base.ACTOR)

        event = self.events()[0]
        self.assertEqual(event["action"], "account.edit.approved")
        self.assertEqual(event["actor_id"], base.ACTOR)
        audit = json.loads(self.sql(f"""
          SELECT jsonb_object_agg(resource, after_values)
          FROM {AUDIT}.household_audit_effects WHERE event_id = '{event["id"]}';
        """).stdout)
        self.assertEqual(audit["account"]["initial_balance"], "45.00")
        self.assertEqual(audit["transaction"]["amount_ars"], "45.00")
        self.assertEqual(self.sql(f"""
          SELECT status, original_data ->> 'initial_balance' FROM public.pending_edits WHERE id = '{REQUEST}';
        """).stdout.strip(), "approved|20.00")
        self.assertEqual(self.sql(f"""
          SELECT updated_by FROM public.accounts WHERE id = '{base.ACCOUNT}';
        """).stdout.strip(), base.MEMBER)
        self.assertEqual(sum(row["action"] == "account.edit.approved" for row in self.events()), 1)

    def test_timeline_filters_related_records_and_pages_effects(self):
        self.assertEqual(self.sql("SELECT public.get_household_audit_coverage();", actor=base.ACTOR).stdout.strip(), "")
        self.activate()
        self.sql(f"""
          INSERT INTO public.accounts (id, name, type, initial_balance, initial_balance_date, created_by)
          VALUES ('{base.ACCOUNT}', 'test ledger account', 'bank', 20, '2026-11-01', '{base.ACTOR}');
        """, actor=base.ACTOR)
        opening = self.sql(f"""
          SELECT id FROM public.transactions WHERE account_id = '{base.ACCOUNT}' AND is_account_opening_balance;
        """).stdout.strip()
        coverage = json.loads(self.sql("SELECT public.get_household_audit_coverage();", actor=base.ACTOR).stdout)
        self.assertEqual(coverage["activated_at"], coverage["visible_since"])

        search = f"""
          SELECT public.search_household_audit_events(
            p_from => statement_timestamp() - interval '1 minute',
            p_until => statement_timestamp() + interval '1 minute',
            p_actor => '{base.ACTOR}', p_resource => 'transaction', p_record => '{opening}'
          );
        """
        event = json.loads(self.sql(search, actor=base.ACTOR).stdout)
        self.assertEqual(event["action"], "account.insert")
        self.assertEqual(event["record_id"], base.ACCOUNT)
        page1 = json.loads(self.sql(f"""
          SELECT public.get_household_audit_event('{event["id"]}', 0, 1);
        """, actor=base.ACTOR).stdout)
        page2 = json.loads(self.sql(f"""
          SELECT public.get_household_audit_event('{event["id"]}', 1, 1);
        """, actor=base.ACTOR).stdout)
        self.assertEqual([page1["effects"][0]["resource"], page2["effects"][0]["resource"]], ["account", "transaction"])
        for forbidden in (
            search,
            f"SELECT public.get_household_audit_event('{event['id']}');",
            "SELECT public.get_household_audit_coverage();",
        ):
            self.assertIn("42501", self.sql(forbidden, actor=base.MEMBER, check=False).stderr)

    def test_stale_ledger_request_does_not_change_the_transaction(self):
        self.activate()
        self.sql(f"""
          INSERT INTO public.transactions (
            id, transaction_type, amount_ars, transaction_date, month, year, created_by
          ) VALUES ('{PROJECTION}', 'income', 10, '2026-11-15', 11, 2026, '{base.MEMBER}');
          INSERT INTO public.pending_edits (id, resource_type, resource_id, requested_by, proposed_data)
          VALUES ('{REQUEST}', 'transaction', '{PROJECTION}', '{base.MEMBER}', '{{"amount_ars": 50}}');
        """, actor=base.MEMBER)
        self.sql(f"""
          UPDATE public.transactions SET amount_ars = 30 WHERE id = '{PROJECTION}';
        """, actor=base.ACTOR)
        result = self.sql(
            f"SELECT public.resolve_ledger_request('{REQUEST}', 'edit', true);", actor=base.ACTOR, check=False,
        )
        self.assertIn("40001", result.stderr)
        self.assertEqual(self.sql(f"""
          SELECT t.amount_ars, r.status FROM public.transactions t
          JOIN public.pending_edits r ON r.resource_id = t.id
          WHERE t.id = '{PROJECTION}' AND r.id = '{REQUEST}';
        """).stdout.strip(), "30.00|pending")
        self.assertEqual([event["action"] for event in self.events()], [
            "transaction.update", "transaction.edit.requested", "transaction.insert",
        ])

    def test_partial_batch_records_only_the_committed_deletion(self):
        self.activate()
        self.sql(f"""
          INSERT INTO public.accounts (id, name, type, initial_balance, initial_balance_date, created_by)
          VALUES ('{base.ACCOUNT}', 'protected opening', 'bank', 100, '2026-11-01', '{base.ACTOR}');
          INSERT INTO public.transactions (
            id, transaction_type, amount_ars, transaction_date, month, year, created_by
          ) VALUES ('{PROJECTION}', 'income', 25, '2026-11-15', 11, 2026, '{base.ACTOR}');
        """, actor=base.ACTOR)
        self.sql(f"DELETE FROM public.transactions WHERE id = '{PROJECTION}';", actor=base.ACTOR)
        protected = self.sql(f"""
          DELETE FROM public.transactions WHERE account_id = '{base.ACCOUNT}' AND is_account_opening_balance;
        """, actor=base.ACTOR, check=False)
        self.assertNotEqual(protected.returncode, 0)
        self.assertEqual(self.sql(f"""
          SELECT count(*) FROM public.transactions WHERE account_id = '{base.ACCOUNT}' AND is_account_opening_balance;
        """).stdout.strip(), "1")
        self.assertEqual([row["record_id"] for row in self.events() if row["action"].endswith(".delete")], [PROJECTION])

    def test_service_only_ledger_edit_attributes_the_checked_member(self):
        self.activate()
        self.sql(f"""
          INSERT INTO public.accounts (id, name, type, initial_balance, initial_balance_date, created_by)
          VALUES ('{base.ACCOUNT}', 'shared account', 'bank', 25, '2026-11-01', '{base.VIEWER}');
          INSERT INTO public.member_permissions (user_id, resource_type, edit_mode, others_member_edit_mode)
          VALUES ('{base.MEMBER}', 'account', 'request', 'allow');
        """)
        statement = f"""
          SELECT public.apply_authorized_member_ledger_change(
            '{base.MEMBER}', 'account', 'update', '{base.ACCOUNT}', '{base.VIEWER}',
            '{{"initial_balance":40,"updated_by":"{base.ACTOR}"}}'
          );
        """
        self.assertIn("42501", self.sql(statement, actor=base.ACTOR, check=False).stderr)
        service = base.identity(base.ACTOR, role="service_role")
        result = json.loads(self.sql(service + statement).stdout)
        self.assertEqual(result["updated_by"], base.MEMBER)
        event = self.events()[0]
        self.assertEqual(event["actor_id"], base.MEMBER)
        self.assertEqual(event["action"], "account.update")
        self.assertEqual(self.sql(f"""
          SELECT count(*) FROM {AUDIT}.household_audit_effects WHERE event_id = '{event["id"]}';
        """).stdout.strip(), "2")
        self.sql(f"""
          UPDATE public.member_permissions SET others_member_edit_mode = 'request'
          WHERE user_id = '{base.MEMBER}' AND resource_type = 'account';
        """)
        self.assertIn("42501", self.sql(service + statement, check=False).stderr)
        self.sql(f"DELETE FROM public.member_permissions WHERE user_id = '{base.MEMBER}' AND resource_type = 'account';")

    def test_categories_and_manual_quotes_are_audited_without_provider_noise(self):
        self.activate()
        self.sql(f"""
          INSERT INTO public.categories (id, name, type, monthly_budget, budget_currency, created_by)
          VALUES ('{CATEGORY}', 'private category name', 'expense', 987.65, 'ARS', '{base.ACTOR}');
          INSERT INTO public.subscription_categories (id, name)
          VALUES ('{SUBSCRIPTION_CATEGORY}', 'private subscription category name');
          INSERT INTO public.exchange_rates (id, rate_type, buy_rate, sell_rate, source, recorded_at)
          VALUES
            ('{MANUAL_RATE}', 'usd_mep', 1399.50, 1401.25, 'manual', '2026-11-19'),
            ('{AUTOMATED_RATE}', 'usd_oficial', 1325.15, 1340.25, 'provider', '2026-11-19');
          UPDATE public.exchange_rates SET buy_rate = 1335 WHERE id = '{AUTOMATED_RATE}';
          DELETE FROM public.exchange_rates WHERE id = '{AUTOMATED_RATE}';
        """, actor=base.ACTOR)

        events = {event["action"]: event for event in self.events()}
        self.assertEqual(set(events), {
            "category.insert", "subscription_category.insert", "exchange_rate.manual.insert",
        })
        self.assertEqual(events["exchange_rate.manual.insert"]["actor_id"], base.ACTOR)
        details = self.sql(f"SELECT jsonb_agg(to_jsonb(f)) FROM {AUDIT}.household_audit_effects f;").stdout
        self.assertNotIn("private", details)
        self.assertNotIn("provider", details)
        values = {effect["resource"]: effect["after_values"] for effect in json.loads(details)}
        self.assertEqual(values["category"]["monthly_budget"], "987.65")
        self.assertEqual(values["exchange_rate"]["rate_type"], "usd_mep")
        self.assertEqual(values["exchange_rate"]["sell_rate"], "1401.25")
        self.assertEqual(values["exchange_rate"]["recorded_at"], "2026-11-19")

    def test_investment_receipt_groups_effects_and_replays_without_a_second_event(self):
        self.activate()
        intent = base.json_sql({"actorId": base.ACTOR, "action": "create", "input": {}})
        args = base.json_sql({
            "name": "private portfolio name", "currency": "USD", "amountArs": 300.50, "amountUsd": 123.45,
            "date": "2026-11-01", "color": "#123456", "notes": "private portfolio note",
        })
        statement = f"SELECT public.apply_investment_request('{INVESTMENT_REQUEST}', {intent}, 'create_cartera', {args});"
        with ThreadPoolExecutor(max_workers=2) as executor:
            first = executor.submit(self.sql, statement, actor=base.ACTOR)
            second = executor.submit(self.sql, statement, actor=base.ACTOR)
            created = json.loads(first.result().stdout)
            self.assertEqual(created, json.loads(second.result().stdout))

        portfolio = created["result"]
        try:
            [event] = self.events()
            self.assertEqual(event["action"], "investment.create_cartera")
            self.assertEqual(event["actor_id"], base.ACTOR)
            self.assertEqual(event["record_id"], INVESTMENT_REQUEST)
            effects = self.sql(f"""
              SELECT jsonb_agg(f ORDER BY ordinal) FROM {AUDIT}.household_audit_effects f
              WHERE event_id = '{event["id"]}';
            """).stdout
            self.assertNotIn("private", effects)
            account, opening = json.loads(effects)
            self.assertEqual((account["resource"], account["record_id"]), ("account", portfolio))
            self.assertEqual((opening["resource"], opening["after_values"]["type"]), ("investment_movement", "opening"))
            self.assertEqual(opening["after_values"]["amount_ars"], "300.50")
            self.assertEqual(opening["after_values"]["amount_usd"], "123.45")
            self.assertEqual(self.sql(f"""
              SELECT count(*) FROM {AUDIT}.financial_audit_context;
            """).stdout.strip(), "0")

            denied = self.sql(statement.replace("public.apply", f"{AUDIT}.apply"), actor=base.ACTOR, check=False)
            self.assertIn("42501", denied.stderr)
            self.sql(f"SELECT public.delete_investment_account('{portfolio}');", actor=base.ACTOR)
            removal, prior = self.events()
            self.assertEqual(prior["id"], event["id"])
            self.assertEqual(removal["action"], "investment.account.delete")
            self.assertEqual(self.sql(f"""
              SELECT string_agg(resource, ',' ORDER BY resource)
              FROM {AUDIT}.household_audit_effects WHERE event_id = '{removal["id"]}' AND operation = 'delete';
            """).stdout.strip(), "account,investment_movement")
        finally:
            self.sql(f"""
              UPDATE {AUDIT}.household_audit_config SET activated_at = NULL;
              DELETE FROM public.investment_movements WHERE account_id = '{portfolio}';
              DELETE FROM public.accounts WHERE id = '{portfolio}';
            """)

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

    def test_cross_owner_subscription_edits_use_current_grants_and_session_attribution(self):
        self.activate()
        self.create_subscription(owner=base.VIEWER)
        self.sql("""
          INSERT INTO public.member_permissions(resource_type, edit_mode, others_member_edit_mode)
          VALUES ('subscription', 'request', 'allow')
          ON CONFLICT (resource_type) WHERE user_id IS NULL
          DO UPDATE SET others_member_edit_mode = 'allow';
        """)

        def edit(owner, changes, actor=base.MEMBER, check=True):
            return self.sql(f"""
              SELECT public.edit_other_member_subscription(
                '{SUBSCRIPTION}', '{owner}', {base.json_sql(changes)}
              );
            """, actor=actor, check=check)

        edit(base.VIEWER, {"cost_ars": 120, "description": "another private note"})
        edited, original = [event for event in self.events() if event["resource"] == "subscription"]
        self.assertEqual(edited["action"], "subscription.update")
        self.assertEqual(edited["actor_id"], base.MEMBER)
        self.assertEqual(original["action"], "subscription.insert")
        self.assertEqual(json.loads(self.sql(f"""
          SELECT jsonb_build_array(created_by, service_name, cost_ars)
          FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';
        """).stdout), [base.VIEWER, "private label", 120])

        for owner, changes, actor, error in (
            (base.ACTOR, {"cost_ars": 111}, base.MEMBER, "40001"),
            (base.VIEWER, {"created_by": base.MEMBER}, base.MEMBER, "22023"),
            (base.VIEWER, [], base.MEMBER, "22023"),
            (base.VIEWER, {"cost_ars": 111}, base.VIEWER, "42501"),
        ):
            with self.subTest(owner=owner, changes=changes, actor=actor):
                self.assertIn(error, edit(owner, changes, actor=actor, check=False).stderr)

        self.sql(f"""
          INSERT INTO public.member_permissions(user_id, resource_type, edit_mode, others_member_edit_mode)
          VALUES ('{base.MEMBER}', 'subscription', 'request', 'request');
        """)
        self.assertIn("42501", edit(base.VIEWER, {"cost_ars": 111}, check=False).stderr)
        self.sql(f"""
          DELETE FROM public.member_permissions
          WHERE user_id = '{base.MEMBER}' AND resource_type = 'subscription';
        """)
        edit(base.VIEWER, {"cost_ars": 110})

        for owner in (base.ACTOR, base.MEMBER):
            self.sql(f"UPDATE public.subscriptions SET created_by = '{owner}' WHERE id = '{SUBSCRIPTION}';")
            self.assertIn("42501", edit(owner, {"cost_ars": 100}, check=False).stderr)

        self.assertEqual(sum(event["resource"] == "subscription" for event in self.events()), 3)
        self.assertEqual(self.sql(f"""
          SELECT cost_ars FROM public.subscriptions WHERE id = '{SUBSCRIPTION}';
        """).stdout.strip(), "110.00")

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

    def test_admin_audit_captures_roles_grants_and_invites_without_secrets(self):
        self.activate()
        role_change = f"SELECT public.set_audited_profile_role('{base.ACTOR}', '{base.VIEWER}', 'member');"
        self.assertIn("42501", self.sql(role_change, actor=base.ACTOR, check=False).stderr)
        self.sql(base.identity(base.MEMBER, role="service_role") + role_change)
        try:
            self.sql(f"""
              INSERT INTO public.member_permissions (user_id, resource_type, edit_mode)
              VALUES ('{base.VIEWER}', 'subscription', 'block');
              INSERT INTO public.settings (key, value)
              VALUES ('test_private_key', 'private-setting-value');
              INSERT INTO public.invites (code_hash, email, role, expires_at, created_by)
              VALUES ('test-private-code-hash', 'private@example.invalid', 'viewer',
                statement_timestamp() + interval '1 day', '{base.ACTOR}');
            """, actor=base.ACTOR)
            events = {event["action"]: event for event in self.events()}
            self.assertEqual(set(events), {"profile.role.change", "permission.insert", "setting.insert", "invite.insert"})
            self.assertTrue(all(event["actor_id"] == base.ACTOR for event in events.values()))
            details = self.sql(f"""
              SELECT jsonb_agg(f) FROM {AUDIT}.household_audit_effects f;
            """).stdout
            self.assertNotIn("private", details)
            effects = {effect["resource"]: effect for effect in json.loads(details)}
            self.assertEqual(effects["profile"]["before_values"], {"role": "viewer"})
            self.assertEqual(effects["profile"]["after_values"], {"role": "member"})
            self.assertEqual(effects["permission"]["after_values"]["edit_mode"], "block")
            self.assertEqual(effects["invite"]["after_values"]["role"], "viewer")
            self.assertEqual(effects["setting"]["after_values"], {})
        finally:
            self.sql(f"""
              UPDATE {AUDIT}.household_audit_config SET activated_at = NULL;
              UPDATE public.profiles SET role = 'viewer' WHERE id = '{base.VIEWER}';
              DELETE FROM public.member_permissions WHERE user_id = '{base.VIEWER}' AND resource_type = 'subscription';
              DELETE FROM public.settings WHERE key = 'test_private_key';
              DELETE FROM public.invites WHERE code_hash = 'test-private-code-hash';
            """)

    def test_admin_auth_outcomes_are_durable_and_protect_against_duplicate_calls(self):
        self.activate()
        begin = f"SELECT public.begin_audited_auth_change('{base.ACTOR}', '{base.VIEWER}', 'ban');"
        service = base.identity(base.ACTOR, role="service_role")
        self.assertIn("42501", self.sql(begin, actor=base.ACTOR, check=False).stderr)
        operation_id = self.sql(service + begin).stdout.strip()
        try:
            self.assertTrue(operation_id)
            self.assertEqual(self.sql(f"""
              SELECT deleted_at IS NOT NULL FROM public.profiles WHERE id = '{base.VIEWER}';
            """).stdout.strip(), "t")
            self.assertIn("40001", self.sql(service + begin, check=False).stderr)

            result = f"SELECT public.finish_audited_auth_change('{base.ACTOR}', '{operation_id}', 'unknown');"
            self.sql(service + result)
            self.sql(service + result)
            self.assertIn("40001", self.sql(service + begin, check=False).stderr)
            self.assertEqual([event["action"] for event in self.events()], [
                "profile.ban.unknown", "profile.ban.requested", "profile.deactivate",
            ])
            self.assertEqual(self.sql(f"""
              SELECT count(*) FROM {AUDIT}.household_audit_events WHERE request_id = '{operation_id}'
                AND actor_id = '{base.ACTOR}' AND record_id = '{base.VIEWER}';
            """).stdout.strip(), "3")
            close = f"SELECT {AUDIT}.close_unconfirmed_auth_change('{operation_id}', '{base.ACTOR}');"
            self.assertIn("42501", self.sql(close, actor=base.ACTOR, check=False).stderr)
            self.sql(close)
            self.assertEqual(self.events()[0]["action"], "profile.ban.closed_unconfirmed")
            self.assertNotEqual(self.sql(service + begin).stdout.strip(), operation_id)
        finally:
            self.sql(f"""
              UPDATE {AUDIT}.household_audit_config SET activated_at = NULL;
              UPDATE public.profiles SET deleted_at = NULL, deleted_by = NULL WHERE id = '{base.VIEWER}';
              DELETE FROM {AUDIT}.auth_admin_audit_operations WHERE target_id = '{base.VIEWER}' AND kind = 'ban';
            """)

    def test_invite_replacement_and_unconfirmed_redemption_keep_secrets_out_of_audit(self):
        self.activate()
        original_hash = "1" * 64
        replacement_hash = "2" * 64
        invite = self.sql(f"""
          INSERT INTO public.invites (code_hash, email, role, created_by, expires_at)
          VALUES ('{original_hash}', 'secret@example.invalid', 'member', '{base.ACTOR}',
            statement_timestamp() + interval '7 days') RETURNING id;
        """, actor=base.ACTOR).stdout.strip()
        self.sql(f"SELECT public.regenerate_audited_invite('{invite}', '{replacement_hash}');", actor=base.ACTOR)
        replacement = self.sql(f"SELECT id FROM public.invites WHERE code_hash = '{replacement_hash}';").stdout.strip()
        try:
            service = base.identity(base.ACTOR, role="service_role")
            self.sql(service + f"""
              UPDATE public.invites SET redeemed_at = statement_timestamp() WHERE id = '{replacement}';
              SELECT public.mark_invite_redemption_unconfirmed('{replacement}');
              SELECT public.mark_invite_redemption_unconfirmed('{replacement}');
            """)
            events = self.events()
            self.assertEqual([event["action"] for event in events], [
                "invite.redemption.unknown", "invite.claimed", "invite.regenerate", "invite.insert",
            ])
            self.assertIsNone(events[0]["actor_id"])
            self.assertEqual(events[2]["actor_id"], base.ACTOR)
            details = self.sql(f"""
              SELECT jsonb_agg(f) FROM {AUDIT}.household_audit_effects f WHERE event_id = '{events[2]["id"]}';
            """).stdout
            self.assertEqual(len(json.loads(details)), 2)
            for secret in (original_hash, replacement_hash, "secret@example.invalid"):
                self.assertNotIn(secret, details)
        finally:
            self.sql(f"""
              UPDATE {AUDIT}.household_audit_config SET activated_at = NULL;
              DELETE FROM public.invites WHERE id IN ('{invite}', '{replacement}');
            """)

    def test_household_clear_preserves_prior_audit_and_counts_committed_stages(self):
        self.activate()
        self.sql(f"""
          INSERT INTO public.accounts (id, name, type, initial_balance, initial_balance_date, created_by)
          VALUES ('{base.ACCOUNT}', 'private ledger', 'bank', 123, '2026-11-01', '{base.ACTOR}');
          INSERT INTO public.transactions (
            id, transaction_type, amount_ars, transaction_date, month, year, created_by
          ) VALUES ('{PROJECTION}', 'income', 456, '2026-11-15', 11, 2026, '{base.ACTOR}');
        """, actor=base.ACTOR)
        run = self.sql("SELECT public.begin_household_clear();", actor=base.ACTOR).stdout.strip()
        clear1 = f"SELECT public.clear_household_stage('{run}', 1);"
        clear2 = f"SELECT public.clear_household_stage('{run}', 2);"
        self.assertIn("40001", self.sql(clear2, actor=base.ACTOR, check=False).stderr)
        self.sql(clear1, actor=base.ACTOR)
        self.sql(clear1, actor=base.ACTOR)
        try:
            self.sql(f"""
              ALTER TABLE {AUDIT}.household_clear_runs ADD CONSTRAINT fail_test_clear_state
              CHECK (id <> '{run}' OR completed_stages < 2);
            """)
            self.assertIn("fail_test_clear_state", self.sql(clear2, actor=base.ACTOR, check=False).stderr)
        finally:
            self.sql(f"""
              ALTER TABLE {AUDIT}.household_clear_runs DROP CONSTRAINT IF EXISTS fail_test_clear_state;
            """)
        event = self.events()[0]
        self.assertEqual(event["action"], "household.clear.account")
        self.assertIn("account.insert", [row["action"] for row in self.events()])
        self.assertEqual(json.loads(self.sql(f"""
          SELECT jsonb_object_agg(resource, before_values) FROM {AUDIT}.household_audit_effects
          WHERE event_id = '{event["id"]}';
        """).stdout), {"account": {"deleted_count": 1}, "transaction": {"deleted_count": 1}})
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.transactions WHERE id = '{PROJECTION}';").stdout.strip(), "1")

    def test_selective_clear_is_admin_only_atomic_and_preserves_opening_rows(self):
        self.sql("""
          BEGIN;
          SELECT set_config('home_intelligence.operation_edits',
            coalesce((SELECT jsonb_agg(DISTINCT operation_id::text)::text
              FROM public.transactions WHERE operation_id IS NOT NULL), '[]'), true);
          DELETE FROM public.investment_movements;
          DELETE FROM public.transactions WHERE NOT is_account_opening_balance;
          DELETE FROM public.accounts;
          COMMIT;
        """)
        self.activate()
        self.sql(f"""
          INSERT INTO public.accounts (id, name, type, initial_balance, initial_balance_date, created_by)
          VALUES ('{base.ACCOUNT}', 'private ledger', 'bank', 123, '2026-11-01', '{base.ACTOR}');
          INSERT INTO public.transactions (
            id, transaction_type, amount_ars, transaction_date, month, year, created_by
          ) VALUES ('{PROJECTION}', 'income', 456, '2026-11-15', 11, 2026, '{base.ACTOR}');
          INSERT INTO public.exchange_rates (id, rate_type, buy_rate, sell_rate, source, recorded_at)
          VALUES ('{MANUAL_RATE}', 'usd_oficial', 1100, 1101, 'manual', '2026-11-19');
          INSERT INTO public.subscriptions (id, service_name, cost_ars, created_by)
          VALUES ('{SUBSCRIPTION}', 'private label', 50, '{base.ACTOR}');
        """)
        clear = lambda category, actor=base.ACTOR, check=True: self.sql(
            f"SELECT public.clear_household_category('{category}');", actor=actor, check=check
        )
        for actor in (base.MEMBER, base.VIEWER):
            self.assertIn("42501", clear("transactions", actor, False).stderr)
        self.assertIn("22023", clear("profiles", check=False).stderr)
        self.assertEqual(self.sql("SELECT count(*) FROM public.transactions;").stdout.strip(), "2")

        try:
            self.sql(f"""
              CREATE FUNCTION public.fail_selective_clear() RETURNS trigger LANGUAGE plpgsql AS $$
              BEGIN RAISE EXCEPTION 'synthetic failure'; END $$;
              CREATE TRIGGER fail_selective_clear BEFORE DELETE ON public.transactions
                FOR EACH ROW WHEN (OLD.id = '{PROJECTION}')
                EXECUTE FUNCTION public.fail_selective_clear();
            """)
            self.assertIn("synthetic failure", clear("transactions", check=False).stderr)
            self.assertEqual(self.sql("SELECT count(*) FROM public.transactions;").stdout.strip(), "2")
        finally:
            self.sql("""
              DROP TRIGGER IF EXISTS fail_selective_clear ON public.transactions;
              DROP FUNCTION IF EXISTS public.fail_selective_clear();
            """)

        clear("transactions")
        self.assertEqual(self.sql(f"""
          SELECT count(*), count(*) FILTER (WHERE is_account_opening_balance)
          FROM public.transactions;
        """).stdout.strip(), "1|1")
        self.assertEqual(self.sql("SELECT count(*) FROM public.accounts;").stdout.strip(), "1")
        self.assertEqual(self.sql("SELECT count(*) FROM public.exchange_rates;").stdout.strip(), "1")
        self.assertEqual(self.sql("SELECT count(*) FROM public.subscriptions;").stdout.strip(), "1")
        self.assertEqual(json.loads(self.sql(f"""
          SELECT jsonb_object_agg(f.resource, f.before_values)
          FROM {AUDIT}.household_audit_effects f
          JOIN {AUDIT}.household_audit_events e ON e.id = f.event_id
          WHERE e.action = 'household.clear.transaction';
        """).stdout), {"transaction": {"deleted_count": 1}})

        self.sql(f"""
          INSERT INTO public.transactions (
            id, transaction_type, amount_ars, transaction_date, month, year, created_by, account_id
          ) VALUES ('{PROJECTION}', 'expense', 10, '2026-11-15', 11, 2026, '{base.ACTOR}', '{base.ACCOUNT}');
        """)
        clear("accounts")
        self.assertEqual(self.sql("SELECT count(*) FROM public.transactions;").stdout.strip(), "0")
        self.assertEqual(self.sql("SELECT count(*) FROM public.accounts;").stdout.strip(), "0")
        self.assertEqual(json.loads(self.sql(f"""
          SELECT jsonb_object_agg(f.resource, f.before_values)
          FROM {AUDIT}.household_audit_effects f
          JOIN {AUDIT}.household_audit_events e ON e.id = f.event_id
          WHERE e.action = 'household.clear.account';
        """).stdout), {"account": {"deleted_count": 1}, "transaction": {"deleted_count": 2}})
        clear("exchange_rates")
        clear("subscriptions")
        self.assertEqual(self.sql("SELECT count(*) FROM public.exchange_rates;").stdout.strip(), "0")
        self.assertEqual(self.sql("SELECT count(*) FROM public.subscriptions;").stdout.strip(), "0")
        actions = [event["action"] for event in self.events()]
        self.assertNotIn("subscription.delete", actions)
        self.assertEqual([action for action in actions if action.startswith("household.clear.")], [
            "household.clear.subscription", "household.clear.exchange_rate",
            "household.clear.account", "household.clear.transaction",
        ])

    def test_account_statement_snapshot_uses_one_authorized_ledger_view(self):
        self.sql(f"""
          INSERT INTO public.accounts (id, name, type, currency, initial_balance, initial_balance_date, created_by)
          VALUES
            ('{base.ACCOUNT}', 'Member ARS', 'bank', 'ARS', 100, '2026-01-01', '{base.MEMBER}'),
            ('{base.DESTINATION}', 'Admin USD', 'bank', 'USD', 50, '2026-01-01', '{base.ACTOR}');
          INSERT INTO public.categories (id, name, type, is_internal_transfer)
          VALUES ('{CATEGORY}', 'Internal card payment', 'expense', true);
          INSERT INTO public.transactions (id, transaction_type, description, amount_ars, amount_usd_oficial,
            transaction_date, month, year, account_id, destination_account_id, category_id, created_by)
          VALUES
            ('40000000-0000-4000-8000-000000000001', 'expense', 'expense', 10, 1,
              '2026-11-02', 11, 2026, '{base.ACCOUNT}', NULL, NULL, '{base.ACTOR}'),
            ('40000000-0000-4000-8000-000000000002', 'transfer', 'transfer', 20, 2,
              '2026-11-03', 11, 2026, '{base.ACCOUNT}', '{base.DESTINATION}',
              '00000000-0000-0000-0000-000000000003', '{base.ACTOR}'),
            ('40000000-0000-4000-8000-000000000003', 'expense', 'payment', 5, 3,
              '2026-11-04', 11, 2026, '{base.ACCOUNT}', '{base.DESTINATION}', '{CATEGORY}', '{base.ACTOR}');
        """)

        def statement(account, actor, check=True):
            return self.sql(
                f"SELECT public.account_statement_snapshot('{account}', '2026-11-01', '2026-11-30');",
                actor=actor, check=check,
            )

        member = json.loads(statement(base.ACCOUNT, base.MEMBER).stdout)
        self.assertEqual([row["description"] for row in member["rows"]], ["expense", "transfer", "payment"])
        self.assertEqual(member["days"]["2026-10-31"]["ars"], 100)
        self.assertEqual(member["days"]["2026-11-30"]["ars"], 65)
        self.assertIn("P0002", statement(base.DESTINATION, base.MEMBER, False).stderr)
        self.assertIn("42501", statement(base.ACCOUNT, base.VIEWER, False).stderr)
        for role in ("anon", "service_role"):
            denied = self.sql(
                f"SET ROLE {role}; SELECT public.account_statement_snapshot("
                f"'{base.ACCOUNT}', '2026-11-01', '2026-11-30');",
                check=False,
            )
            self.assertIn("42501", denied.stderr)
        admin = json.loads(statement(base.DESTINATION, base.ACTOR).stdout)
        self.assertEqual([row["description"] for row in admin["rows"]], ["transfer", "payment"])
        self.assertEqual(admin["days"]["2026-11-30"]["usd"], 55)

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

    def test_operator_cutover_captures_and_discloses_pause_windows(self):
        activate = f"SELECT {AUDIT}.activate_household_audit();"
        pause = f"SELECT {AUDIT}.pause_household_audit();"
        self.assertIn("42501", self.sql(activate, actor=base.ACTOR, check=False).stderr)
        self.assertIn("42501", self.sql(pause, actor=base.ACTOR, check=False).stderr)
        start = self.sql(activate).stdout.strip()
        self.assertEqual(self.sql(activate).stdout.strip(), start)
        self.create_subscription()
        self.assertEqual(len(self.events()), 1)

        stopped = self.sql(pause).stdout.strip()
        self.assertEqual(self.sql(pause).stdout.strip(), stopped)
        self.sql(f"UPDATE public.subscriptions SET cost_ars = 120 WHERE id = '{SUBSCRIPTION}';", actor=base.ACTOR)
        coverage = json.loads(self.sql("SELECT public.get_household_audit_coverage();", actor=base.ACTOR).stdout)
        self.assertFalse(coverage["capture_active"])
        self.assertIsNotNone(coverage["last_pause_at"])
        self.assertEqual(len(self.events()), 1)

        self.assertNotEqual(self.sql(activate).stdout.strip(), start)
        self.sql(f"UPDATE public.subscriptions SET cost_ars = 200 WHERE id = '{SUBSCRIPTION}';", actor=base.ACTOR)
        self.assertEqual([event["action"] for event in self.events()], ["subscription.update", "subscription.insert"])
        resumed = json.loads(self.sql("SELECT public.get_household_audit_coverage();", actor=base.ACTOR).stdout)
        self.assertTrue(resumed["capture_active"])
        self.assertEqual(resumed["activated_at"], coverage["activated_at"])
        self.assertEqual(resumed["last_pause_at"], coverage["last_pause_at"])
        self.assertEqual(self.sql(f"""
          SELECT count(*) FROM {AUDIT}.household_audit_windows WHERE ended_at IS NULL;
        """).stdout.strip(), "1")

    def test_owner_retention_schedule_and_coordination_expiry(self):
        self.sql("CREATE EXTENSION IF NOT EXISTS pg_cron;")
        schedule = f"SELECT {AUDIT}.schedule_household_audit_retention();"
        self.assertIn("42501", self.sql(schedule, actor=base.ACTOR, check=False).stderr)
        job = self.sql(schedule).stdout.strip()
        self.assertEqual(self.sql(schedule).stdout.strip(), job)
        self.assertEqual(self.sql(f"""
          SELECT schedule, active FROM cron.job WHERE jobid = {int(job)};
        """).stdout.strip(), "55 5 * * *|t")
        try:
            self.activate()
            self.create_subscription()
            self.sql(f"""
              UPDATE {AUDIT}.household_audit_events SET occurred_at = {AUDIT}.household_audit_cutoff() - interval '1 day';
              INSERT INTO {AUDIT}.household_clear_runs (actor_id, started_at)
              VALUES ('{base.ACTOR}', {AUDIT}.household_audit_cutoff() - interval '1 day');
            """)
            self.assertEqual(self.events(), [])
            self.assertEqual(self.sql(f"SELECT {AUDIT}.run_household_audit_retention();").stdout.strip(), "1")
            self.assertEqual(self.sql(f"""
              SELECT count(*) FROM {AUDIT}.household_clear_runs
              WHERE started_at < {AUDIT}.household_audit_cutoff();
            """).stdout.strip(), "0")
        finally:
            self.sql(f"SELECT cron.unschedule({int(job)});")


if __name__ == "__main__":
    unittest.main()
