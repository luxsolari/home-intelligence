"""PostgREST row-cap regression using disposable private Docker containers only."""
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
import test_investment_valuation_history_focused as history_fixture

IMAGE = 'public.ecr.aws/supabase/postgrest:v16.5@sha256:1347d7552b88f17832912c06afbf7c43209af6eeeb60834b04aae12c9bd9d5cc'
SECRET = 'disposable-history-test-secret-0000000000000'


def token():
    def b64(raw):
        return base64.urlsafe_b64encode(raw).decode().rstrip('=')
    header = b64(b'{"alg":"HS256","typ":"JWT"}')
    body = b64(json.dumps({'role': 'authenticated', 'sub': fixture.ACTOR, 'exp': int(time.time()) + 600}).encode())
    sig = b64(hmac.new(SECRET.encode(), f'{header}.{body}'.encode(), hashlib.sha256).digest())
    return f'{header}.{body}.{sig}'


class ValuationHistoryPostgrestTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tag = uuid.uuid4().hex[:12]
        cls.label = f'hi.history-test={cls.tag}'
        cls.network = 'hi-history-network-' + cls.tag
        cls.server = 'hi-history-rest-' + cls.tag
        subprocess.run(['docker', 'network', 'create', '--internal', '--label', cls.label, cls.network], check=True, capture_output=True)
        cls.addClassCleanup(cls.clean_network)
        setattr(fixture.InvestmentReconciliationTests, 'test_network', cls.network)
        cls.addClassCleanup(history_fixture.ValuationHistoryTests.doClassCleanups)
        history_fixture.ValuationHistoryTests.setUpClass()
        cls.db = history_fixture.ValuationHistoryTests.db
        cls.db.sql("""
          CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
            SELECT coalesce(nullif(current_setting('request.jwt.claim.role',true),''), nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role');
          $$;
          CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
            SELECT coalesce(nullif(current_setting('request.jwt.claim.sub',true),''), nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid;
          $$;
        """)
        cls.addClassCleanup(cls.clean_server)
        subprocess.run(['docker','run','--detach','--pull=never','--name',cls.server,'--label',cls.label,'--network',cls.network,
            '-e',f'PGRST_DB_URI=postgres://postgres:disposable-test-only@{cls.db.container}:5432/postgres',
            '-e','PGRST_DB_SCHEMAS=public','-e','PGRST_DB_ANON_ROLE=anon','-e','PGRST_DB_MAX_ROWS=1000',
            '-e',f'PGRST_JWT_SECRET={SECRET}',IMAGE], check=True, capture_output=True)

    @classmethod
    def clean_server(cls):
        probe = subprocess.run(['docker','inspect','--format','{{ index .Config.Labels "hi.history-test" }}',cls.server], capture_output=True, text=True)
        if probe.returncode == 0 and probe.stdout.strip() == cls.tag:
            subprocess.run(['docker','rm','--force','--volumes',cls.server], check=True, capture_output=True)

    @classmethod
    def clean_network(cls):
        probe = subprocess.run(['docker','network','inspect','--format','{{ index .Labels "hi.history-test" }}',cls.network], capture_output=True, text=True)
        if probe.returncode == 0 and probe.stdout.strip() == cls.tag:
            subprocess.run(['docker','network','rm',cls.network], check=True, capture_output=True)

    def get(self, path):
        url = f'http://{self.server}:3000/{path}'
        for attempt in range(30):
            result = subprocess.run(['docker','exec',self.db.container,'curl','--silent','--show-error','--fail-with-body','--max-time','3','-H','Authorization: Bearer '+token(),url], capture_output=True, text=True)
            if result.returncode == 0:
                return json.loads(result.stdout)
            if attempt == 29:
                self.fail(f'PostgREST request failed: {result.stdout} {result.stderr}')
            time.sleep(.2)

    def history(self, account=None, scope=None, since='2023-01-01'):
        # Nulls are passed in JSON rather than GET string values.
        body = json.dumps({'p_since':since, 'p_account_id':account, 'p_scope_user_id':scope})
        url = f'http://{self.server}:3000/rpc/investment_valuation_history'
        result = subprocess.run(['docker','exec',self.db.container,'curl','--silent','--show-error','--fail-with-body','--max-time','5','-H','Authorization: Bearer '+token(),'-H','Content-Type: application/json','--data',body,url], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        return json.loads(result.stdout)

    def test_actual_row_cap_and_complete_single_value_rpc(self):
        q = urllib.parse.urlencode({'account_id': 'eq.' + history_fixture.ValuationHistoryTests.first, 'order': 'recorded_at.asc'})
        self.assertEqual(len(self.get('investment_valuation_snapshots?' + q)), 1000)
        account = self.history(history_fixture.ValuationHistoryTests.first)
        portfolio = self.history()
        self.assertEqual(len(account), 1002)
        self.assertEqual(len(portfolio), 1002)
        self.assertEqual(portfolio[-1]['value_ars'], 1007)
        self.assertFalse(portfolio[-1]['cost_basis_known'])

    def test_http_missing_account_day_is_partial_without_fabricated_amounts(self):
        first = '21000000-0000-4000-8000-000000000021'
        second = '21000000-0000-4000-8000-000000000022'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by,created_at) VALUES
            ('{first}','A','investment','ARS','{fixture.VIEWER}','2029-01-01T12:00:00Z'),
            ('{second}','B','investment','ARS','{fixture.VIEWER}','2029-01-01T12:00:00Z');
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd) VALUES
            ('{first}','2030-01-01',100,10,50,5), ('{second}','2030-01-01',900,90,450,45),
            ('{first}','2030-01-02',100,10,50,5);
        """)
        try:
            points = self.history(scope=fixture.VIEWER, since='2030-01-01')
            self.assertEqual([(p['value_ars'], p['valuation_complete'], p['cost_basis_known']) for p in points],
                             [(1000, True, True), (100, False, False)])
            self.assertEqual((points[1]['value_usd'], points[1]['cost_ars'], points[1]['cost_usd']), (10, 50, 5))
        finally:
            self.db.sql(f"DELETE FROM public.accounts WHERE id IN ('{first}','{second}');")


if __name__ == '__main__':
    unittest.main()
