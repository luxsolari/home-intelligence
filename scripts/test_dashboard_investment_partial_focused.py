"""Dashboard investment cash completeness against isolated real PostgreSQL."""
import json
import unittest
import test_investment_reconciliation as fixture


class DashboardInvestmentPartial(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()

    def test_personal_snapshot_matches_investment_read_for_undated_withdrawal(self):
        wallet = '21000000-0000-4000-8000-000000000091'
        other = '21000000-0000-4000-8000-000000000092'
        result = self.db.sql(f"""
          BEGIN;
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES
            ('{wallet}','Wallet','investment','USD','{fixture.ACTOR}'),
            ('{other}','Other','investment','USD','{fixture.MEMBER}');
          INSERT INTO public.investment_movements(account_id,type,amount_usd,created_by)
          VALUES ('{wallet}','opening',100,'{fixture.ACTOR}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_usd_oficial,created_by)
          VALUES ('00000000-0000-0000-0000-000000000010','transfer',NULL,1,2026,'{wallet}','{other}',30,'{fixture.ACTOR}');
          {fixture.identity(fixture.ACTOR)}
          SELECT jsonb_build_object('read',public.investment_read_snapshot(true,NULL,false),'page',public.balance_page_snapshot(2026,11,true,true));
          ROLLBACK;
        """)
        result = json.loads(result.stdout)
        read = result['read']['totals'][0]
        page = result['page']['investment']
        self.assertEqual((read['cash_usd'], read['cash_usd_partial']), (100, True))
        self.assertEqual((page['cash_usd'], page['cash_usd_partial']), (100, True))
        self.assertFalse(page['cash_ars_partial'])

    def test_scope_future_projected_and_reporting_currencies_match_read_snapshot(self):
        wallet = '21000000-0000-4000-8000-000000000093'
        other = '21000000-0000-4000-8000-000000000094'
        sink = '21000000-0000-4000-8000-000000000095'
        result = self.db.sql(f"""
          BEGIN;
          SET LOCAL TIME ZONE 'UTC';
          UPDATE public.settings SET value='UTC' WHERE key='user_timezone';
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES
            ('{wallet}','Actor','investment','ARS','{fixture.ACTOR}'),
            ('{other}','Member','investment','USD','{fixture.MEMBER}'),
            ('{sink}','Member sink','investment','USD','{fixture.MEMBER}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,amount_usd,created_by) VALUES
            ('{wallet}','opening',100,100,'{fixture.ACTOR}'),
            ('{other}','opening',10,10,'{fixture.MEMBER}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,is_projected,created_by)
          SELECT '00000000-0000-0000-0000-000000000010','transfer',d,1,2026,'{wallet}','{other}',ars,usd,crypto,projected,'{fixture.ACTOR}' FROM (VALUES
            (current_date+1, 0, 50, 0, false),
            (NULL::date, 0, 80, 0, true),
            (current_date, 0, 3, 0, false)) v(d,ars,usd,crypto,projected);
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,created_by)
          VALUES ('00000000-0000-0000-0000-000000000010','transfer',NULL,1,2026,'{other}','{sink}',5,0,0,'{fixture.MEMBER}');
          {fixture.identity(fixture.ACTOR)}
          SELECT jsonb_build_object('mine',public.balance_page_snapshot(2026,11,true,true),'all',public.balance_page_snapshot(2026,11,false,true),
             'read_mine',public.investment_read_snapshot(true,NULL,false),'read_all',public.investment_read_snapshot(false,NULL,false));
          ROLLBACK;
        """)
        value = json.loads(result.stdout)
        for scope in ('mine', 'all'):
            page = value[scope]['investment']
            totals = value['read_' + scope]['totals']
            for currency in ('ars', 'usd'):
                self.assertEqual(page['cash_' + currency], sum(t['cash_' + currency] for t in totals))
                self.assertEqual(page['cash_' + currency + '_partial'], any(t['cash_' + currency + '_partial'] for t in totals))
        self.assertEqual((value['mine']['investment']['cash_ars'], value['mine']['investment']['cash_usd']), (100, 97))
        self.assertFalse(value['mine']['investment']['cash_ars_partial'])
        self.assertTrue(value['all']['investment']['cash_ars_partial'])
        self.assertFalse(value['all']['investment']['cash_usd_partial'])


if __name__ == '__main__':
    unittest.main()
