"""Exercise the actual cursor filters against an isolated PostgREST instance."""

import base64
import hashlib
import hmac
import json
import subprocess
import time
import unittest
import urllib.parse
import uuid

import test_investment_reconciliation as fixture

IMAGE = "public.ecr.aws/supabase/postgrest:v16.5@sha256:1347d7552b88f17832912c06afbf7c43209af6eeeb60834b04aae12c9bd9d5cc"
SECRET = "disposable-pagination-test-secret-000000000000"


def b64(value):
    return base64.urlsafe_b64encode(value).decode().rstrip("=")


def token(actor=fixture.ACTOR):
    head = b64(b'{"alg":"HS256","typ":"JWT"}')
    body = b64(json.dumps({"role": "authenticated", "sub": actor, "exp": int(time.time()) + 600}).encode())
    sig = b64(hmac.new(SECRET.encode(), f"{head}.{body}".encode(), hashlib.sha256).digest())
    return f"{head}.{body}.{sig}"


class TransactionPaginationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tag = uuid.uuid4().hex[:12]
        cls.network = f"hi-cursor-test-{cls.tag}"
        cls.container = f"hi-postgrest-test-{cls.tag}"
        subprocess.run(["docker", "network", "create", "--internal", "--label", f"codex.cursor-test={cls.tag}", cls.network], check=True, capture_output=True)
        cls.addClassCleanup(cls.cleanup_network)
        cls.db = fixture.InvestmentReconciliationTests
        cls.db.test_network = cls.network
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()
        cls.addClassCleanup(cls.cleanup_postgrest)
        cls.db.sql(f"""
          CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
            SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
              nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role');
          $$;
          CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
            SELECT coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
              nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid;
          $$;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,created_by)
          VALUES ('20000000-0000-4000-8000-000000000010','Cursor account','bank','ARS','2026-01-01','{fixture.ACTOR}');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,created_by)
          VALUES ('20000000-0000-4000-8000-000000000020','Investment account','investment','ARS','2026-01-01','{fixture.ACTOR}');
          INSERT INTO public.assets(id,account_id,type,name,ticker,coin_id,quantity,cost_basis_usd,created_by)
          VALUES ('30000000-0000-4000-8000-000000000020','20000000-0000-4000-8000-000000000020','crypto','Coin','SYM','coin-test',2,9,'{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by)
          VALUES ('20000000-0000-4000-8000-000000000020','opening',25,'{fixture.ACTOR}');
          INSERT INTO public.crypto_prices(coin_id,symbol,name,price_usd,price_ars)
          VALUES ('coin-test','SYM','Coin',10,10000);
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at)
          VALUES ('usd_oficial',1000,1000,'2099-01-01'),('usd_crypto',1200,1200,'2099-01-01');
          INSERT INTO public.transactions(transaction_type,transaction_date,transaction_occurred_at,month,year,account_id,amount_ars,created_by)
          SELECT 'expense', date '2026-09-09', CASE WHEN n % 3 = 0 THEN NULL ELSE '2026-09-09 12:00:00+00'::timestamptz END,
            9,2026,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}' FROM generate_series(1,121) n;
        """)
        subprocess.run([
            "docker", "run", "--detach", "--pull=never", "--name", cls.container,
            "--label", f"codex.cursor-test={cls.tag}", "--network", cls.network,
            "-e", f"PGRST_DB_URI=postgres://postgres:disposable-test-only@{cls.db.container}:5432/postgres",
            "-e", "PGRST_DB_SCHEMAS=public", "-e", "PGRST_DB_ANON_ROLE=anon",
            "-e", f"PGRST_JWT_SECRET={SECRET}", IMAGE,
        ], check=True, capture_output=True)
        cls.url = f"http://{cls.container}:3000/transactions"

    @classmethod
    def cleanup_postgrest(cls):
        label = subprocess.run(["docker", "inspect", "--format", '{{ index .Config.Labels "codex.cursor-test" }}', cls.container], capture_output=True, text=True)
        if label.returncode == 0 and label.stdout.strip() == cls.tag:
            subprocess.run(["docker", "rm", "--force", "--volumes", cls.container], check=True, capture_output=True)

    @classmethod
    def cleanup_network(cls):
        label = subprocess.run(["docker", "network", "inspect", "--format", '{{ index .Labels "codex.cursor-test" }}', cls.network], capture_output=True, text=True)
        if label.returncode == 0 and label.stdout.strip() == cls.tag:
            subprocess.run(["docker", "network", "rm", cls.network], check=True, capture_output=True)

    def request(self, after=None):
        query = [("select", "id,transaction_date,transaction_occurred_at"),
                 ("is_projected", "eq.false"),
                 ("or", "(account_id.eq.20000000-0000-4000-8000-000000000010,and(destination_account_id.eq.20000000-0000-4000-8000-000000000010,transaction_type.in.(transfer,expense)))"),
                 ("order", "transaction_date.desc.nullslast,transaction_occurred_at.desc.nullslast,id.desc"), ("limit", "51")]
        if after:
            query.append(("or", f"({after})"))
        url = self.url + "?" + urllib.parse.urlencode(query)
        for attempt in range(30):
            result = subprocess.run(["docker", "exec", self.db.container, "curl", "--silent", "--show-error", "--fail-with-body", "--max-time", "3", "-H", "Authorization: Bearer " + token(), url], capture_output=True, text=True)
            if result.returncode == 0:
                return json.loads(result.stdout)
            if attempt == 29:
                raise RuntimeError(f"PostgREST request failed: {result.stdout} {result.stderr}")
            time.sleep(0.2)

    def cursor_filter(self, row):
        code = r"""const ts=require('typescript'),vm=require('vm'),fs=require('fs');
const source=fs.readFileSync('lib/transaction-cursor.ts','utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const context={exports:{},Buffer,require:()=>({isDateOnlyString:s=>/^\d{4}-\d{2}-\d{2}$/.test(s)})};
vm.runInNewContext(js,context);const row=JSON.parse(process.argv[1]);
process.stdout.write(context.exports.transactionCursorFilter(context.exports.encodeTransactionCursor(row))||'');"""
        return subprocess.check_output(["node", "-e", code, json.dumps(row)], text=True)

    def test_balance_rpc_returns_final_values_through_postgrest(self):
        url = f"http://{self.container}:3000/rpc/balance_page_snapshot?p_year=2026&p_month=9&p_mine=true&p_include_investments=true"
        for attempt in range(30):
            result = subprocess.run(["docker", "exec", self.db.container, "curl", "--silent", "--show-error", "--fail-with-body", "--max-time", "3", "-H", "Authorization: Bearer " + token(), url], capture_output=True, text=True)
            if result.returncode == 0:
                break
            if attempt == 29:
                raise RuntimeError(f"PostgREST RPC failed: {result.stdout} {result.stderr}")
            time.sleep(0.2)
        snapshot = json.loads(result.stdout)
        row = next(r for r in snapshot['periods'] if r['name'] == 'current' and r['currency'] == 'ars')
        self.assertEqual(row['expense'], 121)
        self.assertEqual(len(snapshot['periods']), 12)
        self.assertEqual(snapshot['investment']['cash_ars'], 25)
        self.assertEqual(snapshot['investment']['assets'][0]['id'], '30000000-0000-4000-8000-000000000020')
        self.assertEqual(snapshot['investment']['crypto_coins'][0]['price_usd'], 10)
        self.assertEqual(len(snapshot['investment']['exchange_rates']), 2)
        query = urllib.parse.urlencode({
            'p_mine': 'true', 'p_dates': '{2026-09-09}',
            'p_account_ids': '{20000000-0000-4000-8000-000000000010}',
        })
        url = f"http://{self.container}:3000/rpc/account_balance_snapshot?{query}"
        result = subprocess.run(["docker", "exec", self.db.container, "curl", "--silent", "--show-error", "--fail-with-body", "--max-time", "3", "-H", "Authorization: Bearer " + token(), url], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(json.loads(result.stdout)['days']['2026-09-09']['ars'], -121)

    def test_household_audit_rpc_shapes_and_current_role_over_postgrest(self):
        previous_role = self.db.sql(f"SELECT role FROM public.profiles WHERE id = '{fixture.ACTOR}';").stdout.strip()
        self.db.sql(f"""
          UPDATE public.profiles SET role = 'admin' WHERE id = '{fixture.ACTOR}';
          UPDATE home_intelligence_private.household_audit_config SET activated_at = statement_timestamp();
          INSERT INTO public.subscriptions (service_name, cost_ars, created_by)
          VALUES ('redacted label', 301.15, '{fixture.MEMBER}');
        """)

        def request(endpoint, actor, params=None):
            query = urllib.parse.urlencode(params or {})
            url = f"http://{self.container}:3000/rpc/{endpoint}?{query}"
            result = subprocess.run([
                "docker", "exec", self.db.container, "curl", "--silent", "--show-error", "--max-time", "5",
                "-H", "Authorization: Bearer " + token(actor), "-w", "\n%{http_code}", url,
            ], capture_output=True, text=True, check=True)
            body, status = result.stdout.rsplit("\n", 1)
            return int(status), json.loads(body)

        try:
            status, coverage = request("get_household_audit_coverage", fixture.ACTOR)
            self.assertEqual(status, 200)
            self.assertIn("visible_since", coverage)
            status, events = request("search_household_audit_events", fixture.ACTOR, {"p_resource": "subscription"})
            self.assertEqual(status, 200)
            [event] = events
            self.assertEqual(event["action"], "subscription.insert")
            status, detail = request("get_household_audit_event", fixture.ACTOR, {"p_event": event["id"]})
            self.assertEqual(status, 200)
            self.assertEqual(detail["effects"][0]["after_values"]["cost_ars"], "301.15")
            self.assertNotIn("redacted label", json.dumps(detail))
            subscription_id = detail["effects"][0]["record_id"]
            def read_subscription_name():
                url = f"http://{self.container}:3000/subscriptions?" + urllib.parse.urlencode({
                    "select": "id,service_name", "id": f"in.({subscription_id})",
                })
                response = subprocess.run([
                    "docker", "exec", self.db.container, "curl", "--silent", "--show-error",
                    "--fail-with-body", "--max-time", "5", "-H", "Authorization: Bearer " + token(),
                    url,
                ], capture_output=True, text=True, check=True)
                return json.loads(response.stdout)
            self.assertEqual(read_subscription_name(), [{"id": subscription_id, "service_name": "redacted label"}])
            self.db.sql(f"DELETE FROM public.subscriptions WHERE id = '{subscription_id}';")
            self.assertEqual(read_subscription_name(), [])
            status, detail = request("get_household_audit_event", fixture.ACTOR, {"p_event": event["id"]})
            self.assertEqual(status, 200)
            self.assertEqual(detail["effects"][0]["record_id"], subscription_id)
            category_id = "40000000-0000-4000-8000-000000000010"
            self.db.sql(f"""
              INSERT INTO public.categories(id, name, type) VALUES ('{category_id}', 'Old category', 'expense');
              INSERT INTO public.transactions(transaction_type, transaction_date, month, year,
                account_id, category_id, amount_ars, created_by)
              VALUES ('expense', '2026-09-09', 9, 2026,
                '20000000-0000-4000-8000-000000000010', '{category_id}', 1, '{fixture.ACTOR}');
              UPDATE public.accounts SET name = 'Current account'
              WHERE id = '20000000-0000-4000-8000-000000000010';
              UPDATE public.categories SET name = 'Current category' WHERE id = '{category_id}';
            """)
            status, transactions = request("search_household_audit_events", fixture.ACTOR, {"p_resource": "transaction"})
            self.assertEqual(status, 200)
            transaction_event = next(e for e in transactions if e["action"] == "transaction.insert")
            status, transaction_detail = request("get_household_audit_event", fixture.ACTOR, {"p_event": transaction_event["id"]})
            self.assertEqual(status, 200)
            values = transaction_detail["effects"][0]["after_values"]
            self.assertEqual(values["account_id"], "20000000-0000-4000-8000-000000000010")
            self.assertEqual(values["category_id"], category_id)
            for table, name_column, identifier, current_name in (
                ("accounts", "name", values["account_id"], "Current account"),
                ("categories", "name", values["category_id"], "Current category"),
            ):
                url = f"http://{self.container}:3000/{table}?" + urllib.parse.urlencode({
                    "select": f"id,{name_column}", "id": f"in.({identifier})",
                })
                response = subprocess.run([
                    "docker", "exec", self.db.container, "curl", "--silent", "--show-error",
                    "--fail-with-body", "--max-time", "5", "-H", "Authorization: Bearer " + token(), url,
                ], capture_output=True, text=True, check=True)
                self.assertEqual(json.loads(response.stdout), [{"id": identifier, name_column: current_name}])
            for actor in (fixture.MEMBER, fixture.VIEWER):
                status, payload = request("get_household_audit_event", actor, {"p_event": event["id"]})
                self.assertEqual((status, payload["code"]), (403, "42501"))
            self.db.sql(f"UPDATE public.profiles SET role = 'member' WHERE id = '{fixture.ACTOR}';")
            status, payload = request("search_household_audit_events", fixture.ACTOR)
            self.assertEqual((status, payload["code"]), (403, "42501"))
        finally:
            self.db.sql(f"""
              UPDATE home_intelligence_private.household_audit_config SET activated_at = NULL;
              DELETE FROM public.transactions WHERE category_id = '40000000-0000-4000-8000-000000000010';
              DELETE FROM public.categories WHERE id = '40000000-0000-4000-8000-000000000010';
              UPDATE public.accounts SET name = 'Cursor account'
              WHERE id = '20000000-0000-4000-8000-000000000010';
              UPDATE public.profiles SET role = '{previous_role}' WHERE id = '{fixture.ACTOR}';
              DELETE FROM public.subscriptions WHERE service_name = 'redacted label';
              DELETE FROM home_intelligence_private.household_audit_events;
            """)

    def test_pages_do_not_duplicate_or_omit_rows_with_ties_and_null_times(self):
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,created_by)
          VALUES ('20000000-0000-4000-8000-000000000021','Other account','bank','ARS','2026-01-01','{fixture.MEMBER}');
          INSERT INTO public.categories(id,name,type,color,icon,is_internal_transfer,is_active)
          VALUES ('40000000-0000-4000-8000-000000000001','Payment test','expense','#000000','card',true,true);
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          VALUES ('40000000-0000-4000-8000-000000000001','expense','2026-09-09',9,2026,
            '20000000-0000-4000-8000-000000000021','20000000-0000-4000-8000-000000000010',3,'{fixture.MEMBER}');
        """)
        count = self.db.sql("SELECT count(*) FROM public.transactions WHERE account_id='20000000-0000-4000-8000-000000000010';", actor=fixture.ACTOR)
        self.assertEqual(count.stdout.strip(), "121")
        seen = []
        after = None
        while True:
            rows = self.request(after)
            page = rows[:50]
            seen.extend(row["id"] for row in page)
            if len(rows) <= 50:
                break
            after = self.cursor_filter(page[-1])
            self.assertTrue(after)
            if len(seen) == 50:
                self.db.sql(f"""
                  INSERT INTO public.transactions(transaction_type,transaction_date,transaction_occurred_at,month,year,account_id,amount_ars,created_by)
                  VALUES ('expense','2026-09-10','2026-09-10 12:00:00+00',9,2026,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}');
                """)
        self.assertEqual(len(seen), 122)
        self.assertEqual(len(set(seen)), 122)


if __name__ == "__main__":
    unittest.main()
