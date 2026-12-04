"""Authenticated statement and selective-clear RPC checks in isolated PostgREST."""

import json
import subprocess
import time
import unittest
import uuid

import test_investment_reconciliation as fixture
from test_transaction_pagination import IMAGE, SECRET, token


class StatementPostgrestTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tag = uuid.uuid4().hex[:12]
        cls.network = f"hi-statement-test-{cls.tag}"
        cls.container = f"hi-statement-api-{cls.tag}"
        label = f"codex.statement-test={cls.tag}"
        subprocess.run(
            ["docker", "network", "create", "--internal", "--label", label, cls.network],
            check=True, capture_output=True,
        )
        cls.addClassCleanup(cls.cleanup_network)
        cls.db = fixture.InvestmentReconciliationTests
        cls.db.test_network = cls.network
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()
        cls.db.sql(f"""
          CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
            SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
              nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role');
          $$;
          CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
            SELECT coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
              nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid;
          $$;
          UPDATE public.profiles SET role = 'admin' WHERE id = '{fixture.ACTOR}';
        """)
        cls.addClassCleanup(cls.cleanup_api)
        subprocess.run([
            "docker", "run", "--detach", "--pull=never", "--name", cls.container,
            "--label", label, "--network", cls.network,
            "-e", f"PGRST_DB_URI=postgres://postgres:disposable-test-only@{cls.db.container}:5432/postgres",
            "-e", "PGRST_DB_SCHEMAS=public", "-e", "PGRST_DB_ANON_ROLE=anon",
            "-e", f"PGRST_JWT_SECRET={SECRET}", IMAGE,
        ], check=True, capture_output=True)

    @classmethod
    def cleanup_api(cls):
        cls.remove_labeled(cls.container)

    @classmethod
    def cleanup_network(cls):
        label = subprocess.run(
            ["docker", "network", "inspect", "--format", '{{ index .Labels "codex.statement-test" }}', cls.network],
            capture_output=True, text=True,
        )
        if label.returncode == 0 and label.stdout.strip() == cls.tag:
            subprocess.run(["docker", "network", "rm", cls.network], check=True, capture_output=True)

    @classmethod
    def remove_labeled(cls, container):
        label = subprocess.run(
            ["docker", "inspect", "--format", '{{ index .Config.Labels "codex.statement-test" }}', container],
            capture_output=True, text=True,
        )
        if label.returncode == 0 and label.stdout.strip() == cls.tag:
            subprocess.run(["docker", "rm", "--force", "--volumes", container], check=True, capture_output=True)

    def setUp(self):
        self.db.sql(f"""
          DELETE FROM public.transactions WHERE NOT is_account_opening_balance;
          DELETE FROM public.accounts WHERE id IN ('{fixture.ACCOUNT}', '{fixture.DESTINATION}');
          INSERT INTO public.accounts (id, name, type, currency, initial_balance, initial_balance_date, created_by)
          VALUES
            ('{fixture.ACCOUNT}', 'Member ARS', 'bank', 'ARS', 100, '2026-01-01', '{fixture.MEMBER}'),
            ('{fixture.DESTINATION}', 'Admin USD', 'bank', 'USD', 50, '2026-01-01', '{fixture.ACTOR}');
          INSERT INTO public.categories (id, name, type, is_internal_transfer)
          VALUES ('70000000-0000-4000-8000-000000000001', 'Internal payment', 'expense', true)
          ON CONFLICT (id) DO NOTHING;
          INSERT INTO public.transactions (transaction_type, description, account_id, destination_account_id,
            category_id, amount_ars, amount_usd_oficial, transaction_date, month, year, created_by)
          VALUES
            ('expense', 'Expense', '{fixture.ACCOUNT}', NULL, NULL, 10, 1, '2026-11-02', 11, 2026, '{fixture.ACTOR}'),
            ('transfer', 'Transfer', '{fixture.ACCOUNT}', '{fixture.DESTINATION}',
              '00000000-0000-0000-0000-000000000003', 20, 2, '2026-11-03', 11, 2026, '{fixture.ACTOR}'),
            ('expense', 'Payment', '{fixture.ACCOUNT}', '{fixture.DESTINATION}',
              '70000000-0000-4000-8000-000000000001', 5, 3, '2026-11-04', 11, 2026, '{fixture.ACTOR}');
        """)

    def request(self, path, actor=fixture.ACTOR, body=None):
        url = f"http://{self.container}:3000/{path}"
        command = ["docker", "exec", self.db.container, "curl", "--silent", "--show-error",
                   "--max-time", "10", "-w", "\n%{http_code}",
                   "-H", "Authorization: Bearer " + token(actor)]
        if body is not None:
            command += ["-H", "Content-Type: application/json", "--data", json.dumps(body)]
        command.append(url)
        for attempt in range(30):
            result = subprocess.run(command, capture_output=True, text=True, timeout=15)
            if result.returncode == 0:
                payload, status = result.stdout.rsplit("\n", 1)
                return int(status), json.loads(payload) if payload else None
            if attempt == 29:
                raise AssertionError(result.stdout + result.stderr)
            time.sleep(0.2)

    def test_statement_access_and_native_balances(self):
        path = "rpc/account_statement_snapshot"
        request = {"p_account": fixture.ACCOUNT, "p_from": "2026-11-01", "p_to": "2026-11-30"}
        status, member = self.request(path, fixture.MEMBER, request)
        self.assertEqual(status, 200)
        self.assertEqual([row["description"] for row in member["rows"]], ["Expense", "Transfer", "Payment"])
        self.assertEqual(member["days"]["2026-11-30"]["ars"], 65)
        request["p_account"] = fixture.DESTINATION
        denied, body = self.request(path, fixture.MEMBER, request)
        self.assertEqual(body["code"], "P0002")
        self.assertNotEqual(denied, 200)
        self.assertEqual(self.request(path, fixture.VIEWER, request)[0], 403)
        unrelated, body = self.request(path, "90000000-0000-4000-8000-000000000001", request)
        self.assertEqual(unrelated, 403)
        self.assertEqual(body["code"], "42501")
        status, admin = self.request(path, fixture.ACTOR, request)
        self.assertEqual(status, 200)
        self.assertEqual([row["description"] for row in admin["rows"]], ["Transfer", "Payment"])
        self.assertEqual(admin["days"]["2026-11-30"]["usd"], 55)

    def test_y_statement_rpc_returns_more_than_postgrest_default_page(self):
        self.db.sql(f"""
          INSERT INTO public.transactions (transaction_type, description, account_id, amount_ars,
            transaction_date, month, year, created_by)
          SELECT 'income', 'Additional', '{fixture.ACCOUNT}', 1, '2026-11-05', 11, 2026, '{fixture.ACTOR}'
          FROM generate_series(1, 1001);
        """)
        status, snapshot = self.request("rpc/account_statement_snapshot", fixture.MEMBER, {
            "p_account": fixture.ACCOUNT, "p_from": "2026-11-01", "p_to": "2026-11-30",
        })
        self.assertEqual(status, 200)
        self.assertEqual(len(snapshot["rows"]), 1004)
        self.assertEqual(snapshot["days"]["2026-11-30"]["ars"], 1066)

    def test_z_selective_clear_audit_via_http(self):
        self.db.sql("UPDATE home_intelligence_private.household_audit_config SET activated_at = statement_timestamp();")
        accounts = self.request("accounts?select=id&created_at=gte.1900-01-01")[1]
        linked = self.request(
            "transactions?select=id&is_account_opening_balance=eq.false"
            "&or=(account_id.not.is.null,destination_account_id.not.is.null)"
        )[1]
        self.assertEqual((len(accounts), len(linked)), (2, 3))
        self.assertEqual(self.request("rpc/clear_household_category", fixture.MEMBER, {"p_category": "transactions"})[0], 403)
        self.assertEqual(self.request("rpc/clear_household_category", fixture.ACTOR, {"p_category": "transactions"})[0], 204)
        self.assertEqual(self.db.sql("SELECT count(*) FROM public.transactions WHERE is_account_opening_balance;").stdout.strip(), "2")
        self.assertEqual(self.db.sql("SELECT count(*) FROM public.transactions WHERE NOT is_account_opening_balance;").stdout.strip(), "0")
        self.assertEqual(self.request("rpc/clear_household_category", fixture.ACTOR, {"p_category": "accounts"})[0], 204)
        self.assertEqual(self.db.sql("SELECT count(*) FROM public.accounts;").stdout.strip(), "0")


if __name__ == "__main__":
    unittest.main()
