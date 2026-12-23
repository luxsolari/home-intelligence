"""Bounded investment history RPC regression against disposable PostgreSQL.

Never targets a URL, a linked project, or an existing database. Run with
python scripts/test_investment_history_page_focused.py.
"""
import json
import unittest

import test_investment_reconciliation as fixture


class InvestmentHistoryPageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()
        cls.account = "23000000-0000-4000-8000-000000000001"
        cls.bank = "23000000-0000-4000-8000-000000000002"
        cls.btc = "33000000-0000-4000-8000-000000000001"
        cls.eth = "33000000-0000-4000-8000-000000000002"
        cls.category = "43000000-0000-4000-8000-000000000001"
        cls.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES
            ('{cls.account}','Cartera','investment','ARS','{fixture.ACTOR}'),
            ('{cls.bank}','Banco','bank','ARS','{fixture.ACTOR}');
          INSERT INTO public.assets(id,account_id,type,name,ticker,coin_id,quantity,cost_basis_usd,created_by) VALUES
            ('{cls.btc}','{cls.account}','crypto','Bitcoin','BTC','bitcoin-test',0,0,'{fixture.ACTOR}'),
            ('{cls.eth}','{cls.account}','crypto','Ether','ETH','ether-test',0,0,'{fixture.ACTOR}');
          INSERT INTO public.categories(id,name,type) VALUES ('{cls.category}','Comida','expense');
          INSERT INTO public.investment_movements(account_id,type,asset_id,amount_ars,amount_usd,movement_date,occurred_at,created_at,notes,quantity_delta,category_id,created_by) VALUES
            ('{cls.account}','buy','{cls.btc}',1000,1,'2026-01-03','2026-01-03T12:00:00Z','2026-01-03T12:01:00Z','Compra inicial',0.5,NULL,'{fixture.ACTOR}'),
            ('{cls.account}','expense','{cls.eth}',500,0.5,'2026-01-02','2026-01-02T12:00:00Z','2026-01-02T12:01:00Z','Almuerzo',-0.1,'{cls.category}','{fixture.ACTOR}'),
            ('{cls.account}','sell','{cls.eth}',300,0.3,'2026-01-04','2026-01-04T12:00:00Z','2026-01-04T12:01:00Z','Venta parcial',-0.2,NULL,'{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,asset_id,amount_ars,amount_usd,movement_date,occurred_at,created_at,notes,quantity_delta,fee_terms,created_by) VALUES
            ('{cls.account}','fee','{cls.btc}',0,0,'2025-12-31','2025-12-31T12:00:00Z','2025-12-31T12:01:00Z','Comisión de red',-0.01,'{{"coverage":"free","reported":1,"covered":1,"denomination":"BTC","mode":"asset"}}','{fixture.ACTOR}');
          INSERT INTO public.transactions(transaction_type,transaction_date,transaction_occurred_at,month,year,account_id,destination_account_id,category_id,amount_ars,amount_usd_oficial,description,is_projected,created_by) VALUES
            ('transfer','2026-01-05','2026-01-05T12:00:00Z',1,2026,'{cls.bank}','{cls.account}','00000000-0000-0000-0000-000000000010',2000,0,'Aporte',false,'{fixture.ACTOR}'),
            ('transfer','2026-01-01','2026-01-01T12:00:00Z',1,2026,'{cls.account}','{cls.bank}','00000000-0000-0000-0000-000000000011',100,0,'Retiro',false,'{fixture.ACTOR}'),
            ('transfer','2026-01-06','2026-01-06T12:00:00Z',1,2026,'{cls.bank}','{cls.account}','00000000-0000-0000-0000-000000000010',999,0,'Proyectado',true,'{fixture.ACTOR}');
        """)

    def call(self, page=1, size=2, query=None, entry_type=None, asset=None, date_from=None, date_to=None, actor=fixture.ACTOR):
        def lit(value):
            if value is None:
                return "NULL"
            if isinstance(value, int):
                return str(value)
            return fixture.literal(value)
        statement = (
            f"SELECT public.investment_account_history_page("
            f"{lit(self.account)}::uuid,{lit(page)},{lit(size)},{lit(query)},{lit(entry_type)},"
            f"{lit(asset)}::uuid,{lit(date_from)}::date,{lit(date_to)}::date);"
        )
        result = self.db.sql(statement, actor=actor)
        return json.loads(result.stdout)

    def test_pages_combine_movements_and_transfers_with_stable_order(self):
        page = self.call(page=1, size=2)
        self.assertEqual((page["page"], page["pageSize"], page["totalCount"], page["allCount"]), (1, 2, 6, 6))
        self.assertEqual([item["id"].split("-")[0] for item in page["items"]], ["tx", "mov"])
        self.assertEqual(page["items"][0]["type"], "deposit")
        self.assertEqual((page["items"][0]["amount_ars"], page["items"][0]["amount_usd"]), (2000, 0))
        self.assertEqual(page["items"][1]["type"], "sell")
        second = self.call(page=2, size=2)
        self.assertEqual([item["type"] for item in second["items"]], ["buy", "expense"])
        buy = second["items"][0]
        self.assertEqual((buy["asset_name"], buy["category_name"], buy["description"]), ("Bitcoin", None, "Compra inicial"))
        expense = second["items"][1]
        self.assertEqual((expense["category_name"], expense["quantity_delta"]), ("Comida", -0.1))
        last = self.call(page=99, size=2)
        self.assertEqual(last["page"], 3)
        self.assertEqual([item["type"] for item in last["items"]], ["withdraw", "fee"])
        self.assertEqual(last["items"][0]["amount_ars"], -100)
        self.assertEqual(last["items"][1]["fee_terms"]["coverage"], "free")
        assets = {item["name"] for item in page["assets"]}
        self.assertEqual(assets, {"Bitcoin", "Ether"})

    def test_filters_and_accent_insensitive_search_match_history_semantics(self):
        self.assertEqual(self.call(size=10, entry_type="buy")["totalCount"], 1)
        self.assertEqual(self.call(size=10, entry_type="deposit")["totalCount"], 1)
        self.assertEqual(self.call(size=10, asset=self.eth)["totalCount"], 2)
        self.assertEqual(self.call(size=10, date_from="2026-01-02", date_to="2026-01-03")["totalCount"], 2)
        self.assertEqual(self.call(size=10, query="compra bitcoin")["totalCount"], 1)
        self.assertEqual(self.call(size=10, query="sin cargo")["totalCount"], 1)
        self.assertEqual(self.call(size=10, query="deposito")["totalCount"], 1)
        self.assertEqual(self.call(size=10, query="almuerzo comida")["totalCount"], 1)
        self.assertEqual(self.call(size=10, query="sin coincidencias")["totalCount"], 0)

    def test_function_is_invoker_authenticated_only_and_respects_rls(self):
        signature = "public.investment_account_history_page(uuid,integer,integer,text,text,uuid,date,date)"
        self.assertEqual(self.db.sql(f"SELECT prosecdef FROM pg_proc WHERE oid='{signature}'::regprocedure;").stdout.strip(), "f")
        self.assertEqual(self.db.sql(f"SELECT has_function_privilege('anon','{signature}','execute');").stdout.strip(), "f")
        self.assertEqual(self.db.sql(f"SELECT has_function_privilege('service_role','{signature}','execute');").stdout.strip(), "f")
        self.assertEqual(self.db.sql(f"SELECT has_function_privilege('authenticated','{signature}','execute');").stdout.strip(), "t")
        denied = self.db.sql(fixture.identity(role="anon") + f"SELECT public.investment_account_history_page('{self.account}'::uuid);", check=False)
        self.assertNotEqual(denied.returncode, 0)
        self.assertIn("permission denied", denied.stderr)
        hidden = self.db.sql(f"""
          BEGIN;
          CREATE POLICY test_history_hide ON public.investment_movements AS RESTRICTIVE FOR SELECT TO authenticated USING (type <> 'sell');
          {fixture.identity()}
          SELECT public.investment_account_history_page('{self.account}'::uuid,1,10);
          ROLLBACK;
        """, check=False)
        self.assertEqual(hidden.returncode, 0, hidden.stderr)
        response = json.loads(hidden.stdout.strip().splitlines()[-1])
        self.assertEqual(response["totalCount"], 5)
        self.assertNotIn("sell", [item["type"] for item in response["items"]])


if __name__ == "__main__":
    unittest.main()
