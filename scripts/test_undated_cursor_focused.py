"""Exercise null-date cursor boundaries against an isolated PostgREST instance."""

import json
import subprocess
import unittest
import test_transaction_pagination as pagination
import test_investment_reconciliation as fixture

# Execute the application's real query builder and Supabase client. Only transport
# is redirected through the isolated database container to the private network.
NODE_QUERY = r"""
const ts=require('typescript'), vm=require('vm'), fs=require('fs');
const {createClient}=require('@supabase/supabase-js');
const {spawnSync}=require('child_process');
const [container, endpoint, jwt, params, scope, actor] = JSON.parse(process.argv[1]);
const client=createClient(endpoint, 'disposable-test-key', {auth:{persistSession:false}, global:{fetch:async (url, init={})=>{
  const r=spawnSync('docker',['exec',container,'curl','--silent','--show-error','--max-time','10',
    '-w','\n%{http_code}', '-H','Authorization: Bearer '+jwt, '-H','apikey: disposable-test-key', String(url).replace('/rest/v1/', '/')], {encoding:'utf8'});
  if(r.status!==0) throw new Error(r.stderr);
  const split=r.stdout.lastIndexOf('\n'), status=Number(r.stdout.slice(split+1));
  return new Response(r.stdout.slice(0,split),{status,headers:{'content-type':'application/json'}});
}}});
function load(file, imports) {
 const source=fs.readFileSync(file,'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 const module={exports:{}};
 vm.runInNewContext(code,{exports:module.exports,module,Buffer,console,require:(key)=>{
   if (!(key in imports)) throw Error('Unexpected import '+key); return imports[key];
 }});
 return module.exports;
}
const cursor=load('lib/transaction-cursor.ts',{'@/lib/date-utils':{isDateOnlyString:s=>/^\d{4}-\d{2}-\d{2}$/.test(s)}});
const pagination=load('lib/pagination.ts',{});
const search=load('features/transactions/search.ts',{});
const queries=load('features/transactions/queries.ts',{
 '@/features/people/profiles':{getCurrentProfile:async()=>({id:actor})},
 '@/features/settings/actions':{getDataScope:async()=>scope},
 '@/features/transactions/search':search,
 '@/lib/constants':{}, '@/lib/utils':{logServerError:console.error},
 '@/lib/pagination':pagination,
 '@/lib/supabase/server':{createClient:async()=>client}, '@/lib/transaction-cursor':cursor
});
(async()=>{
 if (params.__top) {
   delete params.__top;
   process.stdout.write(JSON.stringify(await queries.getTopTransactionsByAmount(params)));
   return;
 }
 let rows=[], after;
 do {
   const page=await queries.getTransactions({...params,after,limit:51,throwOnError:true});
   rows.push(...page.slice(0,50));
   if(page.length<=50) break;
   if(rows.length>1000) throw Error('cursor did not advance');
   after=cursor.encodeTransactionCursor(page[49]);
 } while(true);
 process.stdout.write(JSON.stringify(rows));
})().catch(e=>{console.error(e);process.exit(1)});
"""


class UndatedCursorTests(pagination.TransactionPaginationTests):
    def setUp(self):
        self.db.sql(f"""
          DELETE FROM public.transactions;
          DELETE FROM public.categories WHERE id='40000000-0000-4000-8000-000000000001';
          DELETE FROM public.accounts WHERE id='20000000-0000-4000-8000-000000000021';
          INSERT INTO public.transactions(transaction_type,transaction_date,transaction_occurred_at,month,year,account_id,amount_ars,created_by)
          SELECT 'expense','2026-09-09', CASE WHEN n % 3 = 0 THEN NULL ELSE '2026-09-09 12:00+00'::timestamptz END,
            9,2026,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}' FROM generate_series(1,121) n;
        """)

    def application_rows(self, params, scope='all'):
        args = [self.db.container, f'http://{self.container}:3000', pagination.token(), params, scope, fixture.ACTOR]
        result = subprocess.run(['node', '-e', NODE_QUERY, json.dumps(args)], cwd=fixture.ROOT, capture_output=True, text=True, timeout=90)
        if result.returncode:
            raise AssertionError(result.stderr)
        return json.loads(result.stdout)

    def test_year_month_list_keeps_unassigned_rows_through_real_postgrest(self):
        self.db.sql(f"""
          UPDATE public.transactions SET description='cursor needle';
          INSERT INTO public.transactions(transaction_type,transaction_date,transaction_occurred_at,
            month,year,account_id,amount_ars,created_by,description)
          SELECT 'expense',NULL,CASE WHEN n % 2 = 0 THEN '2026-09-09 12:00:00+00'::timestamptz ELSE NULL END,
            1,2001,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}','cursor needle'
          FROM generate_series(1,61) n;
        """)
        rows = self.application_rows({'year':2026,'month':9,'includeUndated':True,
          'accountId':'20000000-0000-4000-8000-000000000010','search':'cursor needle'}, scope='mine')
        expected = json.loads(self.db.sql("""
          SELECT json_agg(id ORDER BY transaction_date DESC NULLS LAST, transaction_occurred_at DESC NULLS LAST, id DESC)
          FROM public.transactions WHERE (transaction_date IS NULL OR (year=2026 AND month=9))
            AND is_projected=false AND created_by='10000000-0000-4000-8000-000000000001'
            AND account_id='20000000-0000-4000-8000-000000000010'
            AND description ILIKE '%cursor%' AND description ILIKE '%needle%';
        """, actor=fixture.ACTOR).stdout)
        self.assertEqual([row['id'] for row in rows], expected)
        self.assertEqual(len(rows),182)
        self.assertEqual(sum(row['transaction_date'] is None for row in rows),61)

    def test_range_and_other_filters_preserve_scope_and_paginate_exactly(self):
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,created_by)
          VALUES ('20000000-0000-4000-8000-000000000021','Other account','bank','ARS','2026-01-01','{fixture.ACTOR}');
          INSERT INTO public.categories(id,name,type,color,icon,is_internal_transfer,is_active)
          VALUES ('40000000-0000-4000-8000-000000000001','Pagination','expense','#000000','card',false,true);
          UPDATE public.transactions SET description='cursor needle', category_id='40000000-0000-4000-8000-000000000001', updated_by='{fixture.ACTOR}';
          INSERT INTO public.transactions(transaction_type,transaction_date,transaction_occurred_at,month,year,account_id,amount_ars,created_by,updated_by,description,category_id)
          SELECT 'expense',NULL,CASE WHEN n % 2 = 0 THEN '2026-09-09 12:00+00'::timestamptz ELSE NULL END,
            1,2001,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}','{fixture.ACTOR}','cursor needle','40000000-0000-4000-8000-000000000001'
          FROM generate_series(1,61) n;
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by,updated_by,description,category_id,is_projected)
          VALUES
            ('expense',NULL,9,2026,'20000000-0000-4000-8000-000000000010',1,'{fixture.MEMBER}','{fixture.ACTOR}','cursor needle','40000000-0000-4000-8000-000000000001',false),
            ('expense',NULL,9,2026,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}','{fixture.ACTOR}','cursor needle','40000000-0000-4000-8000-000000000001',true),
            ('income',NULL,9,2026,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}','{fixture.ACTOR}','cursor needle',NULL,false),
            ('expense',NULL,9,2026,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}','{fixture.MEMBER}','cursor needle','40000000-0000-4000-8000-000000000001',false),
            ('expense',NULL,9,2026,'20000000-0000-4000-8000-000000000021',1,'{fixture.ACTOR}','{fixture.ACTOR}','cursor needle','40000000-0000-4000-8000-000000000001',false),
            ('expense',NULL,9,2026,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}','{fixture.ACTOR}','cursor needle',NULL,false),
            ('expense',NULL,9,2026,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}','{fixture.ACTOR}','unrelated','40000000-0000-4000-8000-000000000001',false),
            ('expense','2025-01-01',1,2025,'20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}','{fixture.ACTOR}','cursor needle','40000000-0000-4000-8000-000000000001',false);
        """)
        base = {'year':1999,'month':1,'type':'expense','categoryId':'40000000-0000-4000-8000-000000000001',
                'createdBy':fixture.ACTOR,'updatedBy':fixture.ACTOR,'accountId':'20000000-0000-4000-8000-000000000010',
                'search':'cursor needle','includeUndated':True}
        common = """is_projected=false AND transaction_type='expense'
          AND category_id='40000000-0000-4000-8000-000000000001'
          AND created_by='10000000-0000-4000-8000-000000000001' AND updated_by='10000000-0000-4000-8000-000000000001'
          AND (account_id='20000000-0000-4000-8000-000000000010' OR destination_account_id='20000000-0000-4000-8000-000000000010')
          AND description ILIKE '%cursor%' AND description ILIKE '%needle%'"""
        for dates, condition in [
          ({'dateFrom':'2026-09-09','dateTo':'2026-09-09'}, "transaction_date BETWEEN '2026-09-09' AND '2026-09-09'"),
          ({'dateFrom':'2026-09-10'}, "transaction_date >= '2026-09-10'"),
          ({'dateTo':'2025-01-01'}, "transaction_date <= '2025-01-01'")]:
            with self.subTest(dates=dates):
                rows=self.application_rows({**base,**dates}, scope='mine')
                sql=f"SELECT json_agg(id ORDER BY transaction_date DESC NULLS LAST, transaction_occurred_at DESC NULLS LAST, id DESC) FROM public.transactions WHERE {common} AND (transaction_date IS NULL OR ({condition}));"
                expected=json.loads(self.db.sql(sql,actor=fixture.ACTOR).stdout)
                self.assertEqual([row['id'] for row in rows],expected)
                self.assertEqual(len(rows),len(set(row['id'] for row in rows)))
                self.assertEqual(sum(row['transaction_date'] is None for row in rows),61)
        # Check the implicit mine scope independently of the explicit creator filter.
        scoped = {**base, 'dateFrom':'2026-09-09', 'dateTo':'2026-09-09'}
        del scoped['createdBy']
        mine=self.application_rows(scoped, scope='mine')
        self.assertEqual(len(mine),182)
        self.assertTrue(all(row['created_by']==fixture.ACTOR for row in mine))
        all_owners=self.application_rows(scoped, scope='all')
        self.assertEqual(len(all_owners),183)
        self.assertTrue(any(row['created_by']==fixture.MEMBER for row in all_owners))
        # Existing callers do not opt in and retain their date-range semantics.
        rows=self.application_rows({**base, 'includeUndated':False, 'dateFrom':'2026-09-09', 'dateTo':'2026-09-09'}, scope='mine')
        self.assertEqual(len(rows),121)
        self.assertTrue(all(row['transaction_date']=='2026-09-09' for row in rows))

    def test_dashboard_period_top_excludes_undated_with_matching_stored_period(self):
        self.db.sql(f"""
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by)
          VALUES ('expense',NULL,9,2026,'20000000-0000-4000-8000-000000000010',999999,'{fixture.ACTOR}');
        """)
        rows = self.application_rows({'__top':True, 'limit':5, 'month':9, 'year':2026})
        self.assertEqual(len(rows), 5)
        self.assertTrue(all(row['transaction_date'] is not None for row in rows))

    def test_undated_rows_across_cursor_boundaries(self):
        self.db.sql(f"""
          INSERT INTO public.transactions(transaction_type, transaction_date, transaction_occurred_at,
            month, year, account_id, amount_ars, created_by)
          SELECT 'expense', NULL,
            CASE WHEN n % 2 = 0 THEN '2026-09-09 12:00:00+00'::timestamptz ELSE NULL END,
            9, 2026, '20000000-0000-4000-8000-000000000010', 1, '{fixture.ACTOR}'
          FROM generate_series(1,61) n;
        """)
        seen = []
        after = None
        while True:
            rows = self.request(after)
            page = rows[:50]
            seen.extend(page)
            if len(rows) <= 50:
                break
            after = self.cursor_filter(page[-1])
            self.assertTrue(after)
            self.assertLess(len(seen), 300, 'cursor failed to advance')
        ids = [row['id'] for row in seen]
        self.assertEqual(len(ids), 182)
        self.assertEqual(len(set(ids)), 182)
        self.assertEqual(sum(row['transaction_date'] is None for row in seen), 61)


if __name__ == '__main__':
    unittest.main()
