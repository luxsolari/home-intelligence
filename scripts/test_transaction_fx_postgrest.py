"""Actual PostgREST embedding against an isolated migrated database."""
import json
import subprocess
import time
import unittest
import urllib.parse
from scripts import test_transaction_pagination as harness

class TransactionFXPostgrestTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        harness.TransactionPaginationTests.setUpClass()
        cls.addClassCleanup(harness.TransactionPaginationTests.doClassCleanups)
        cls.stack = harness.TransactionPaginationTests

    def test_embedded_projection_and_raw_cash(self):
        self.stack.db.sql(f"""
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES ('usd_oficial',100,110,'2020-01-01');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('b7000000-0000-4000-8000-000000000004','FX','cash','USD',-10,'2020-01-02','{harness.fixture.ACTOR}');
        """)
        query=urllib.parse.urlencode({'account_id':'eq.b7000000-0000-4000-8000-000000000004','is_account_opening_balance':'eq.true','select':'id,amount_ars,amount_usd_oficial,amount_usd_crypto,investment_transfer_provenance(transaction_id),transaction_fx_projection(ars,usd_oficial,usd_crypto)'})
        for attempt in range(30):
            result=subprocess.run(['docker','exec',self.stack.db.container,'curl','--silent','--show-error','--fail-with-body','--max-time','3','-H','Authorization: Bearer '+harness.token(),self.stack.url+'?'+query],capture_output=True,text=True)
            if result.returncode==0: break
            if attempt==29: self.fail(result.stdout+result.stderr)
            time.sleep(.2)
        rows=json.loads(result.stdout)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]['transaction_fx_projection'],{'ars':-1000,'usd_oficial':-10,'usd_crypto':None})
        self.assertEqual([rows[0]['amount_ars'],rows[0]['amount_usd_oficial'],rows[0]['amount_usd_crypto']],[0,10,10])
