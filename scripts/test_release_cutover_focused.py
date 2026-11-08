"""Local-only, isolated staged release rehearsal; never accepts connection URLs."""
import json
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch
import test_investment_reconciliation as base

# This rehearsal covers the original six-migration cutover, not later releases.
MIGRATIONS = [base.ROOT / 'supabase/migrations' / name for name in (
    '20261107010000_investment_read_snapshot.sql',
    '20261107020000_balance_reference_dates.sql',
    '20261107030000_investment_valuation_history.sql',
    '20261107040000_investment_future_events.sql',
    '20261107050000_investment_legacy_review.sql',
    '20261107060000_investment_snapshot_stale_guard.sql',
)]

class ReleaseCutover(unittest.TestCase):
    def test_staged_cutover_and_recovery(self):
        self.assertEqual(len(MIGRATIONS), 6)
        db = base.InvestmentReconciliationTests
        self.addCleanup(lambda: self.assertNotEqual(subprocess.run(['docker','inspect',db.container],capture_output=True).returncode,0, 'rehearsal container remains'))
        self.addCleanup(db.doClassCleanups)
        original = Path.glob
        def old_only(path, pattern):
            return (p for p in original(path, pattern) if not p.name.startswith('20261107'))
        with patch.object(Path, 'glob', old_only):
            db.setUpClass()
        print('disposable container:', db.container, flush=True)
        self.assertEqual(subprocess.check_output(['docker','inspect','--format','{{.HostConfig.NetworkMode}}',db.container], text=True).strip(), 'none')
        sql = db.sql
        sql(f"""CREATE SCHEMA IF NOT EXISTS supabase_migrations;
          CREATE TABLE supabase_migrations.schema_migrations(version text primary key, name text);
          INSERT INTO supabase_migrations.schema_migrations VALUES ('20260101000000','blog');
          CREATE TABLE public.blog_release_sentinel(id int primary key, value text);
          INSERT INTO public.blog_release_sentinel VALUES (1,'preserved');
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{base.ACCOUNT}','Synthetic','investment','USD','{base.ACTOR}');
          INSERT INTO public.investment_movements(id,account_id,type,amount_usd,movement_date,created_at,created_by)
          VALUES ('40000000-0000-4000-8000-000000000001','{base.ACCOUNT}','income',71,'2021-02-01','2020-01-01','{base.ACTOR}');
        """)
        sentinel = "SELECT (SELECT jsonb_agg(to_jsonb(x)) FROM public.blog_release_sentinel x),(SELECT jsonb_agg(to_jsonb(x) ORDER BY version) FROM supabase_migrations.schema_migrations x);"
        before = sql(sentinel).stdout
        self.assertEqual(sql("SELECT to_regprocedure('public.investment_read_snapshot(boolean,uuid,boolean)') IS NULL;").stdout.strip(), 't')
        upsert = f"INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd) VALUES ('{base.ACCOUNT}',current_date,10,0,0,0) ON CONFLICT(account_id,recorded_at) DO UPDATE SET value_ars=excluded.value_ars;"
        sql(base.identity(role='service_role') + upsert)
        asset = {'account_id':base.ACCOUNT,'type':'crypto','name':'Legacy external','ticker':'OLD','coin_id':'old-rehearsal','quantity':5,'cost_basis_usd':0,'cost_basis_known':False,'created_by':base.ACTOR}
        old_asset = base.rpc('apply_asset_change',asset,None)
        old_result = sql(old_asset, actor=base.ACTOR, check=False)
        self.assertEqual(old_result.returncode, 0, old_result.stderr)
        asset_id = old_result.stdout.strip()
        version = int(sql(f"SELECT position_version FROM public.assets WHERE id='{asset_id}';").stdout.strip())
        legacy_update = {'id': asset_id, 'expected_position_version': version, 'quantity': 6, 'updated_by': base.ACTOR}
        old_update = sql(base.rpc('apply_asset_change', legacy_update, None), actor=base.ACTOR, check=False)
        self.assertEqual(old_update.returncode, 0, old_update.stderr)
        self.assertEqual(sql(f"SELECT quantity FROM public.assets WHERE id='{asset_id}';").stdout.strip(), '6.00000000')
        print('OLD no-movement existing-position update succeeded', flush=True)
        clean_account = '20000000-0000-4000-8000-000000000099'
        sql(f"INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{clean_account}','Clean valuation','investment','USD','{base.ACTOR}');")
        clean_asset = dict(asset, account_id=clean_account, coin_id='clean-rehearsal')
        clean_id = sql(base.rpc('apply_asset_change',clean_asset,None), actor=base.ACTOR).stdout.strip()
        sql(base.identity(role='service_role') + f"INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd) VALUES ('{clean_account}',current_date,10,0,0,0);")
        demo_sql = (base.ROOT/'supabase/demo/04-baseline-reset.sql').read_text(encoding='utf-8')
        hook = "  -- The candidate migration installs this hook and retrofits existing resets.\n  -- Dynamic lookup keeps demo provisioning usable before that migration.\n  IF to_regprocedure('home_intelligence_private.prepare_demo_investment_reset()') IS NOT NULL THEN\n    EXECUTE 'SELECT home_intelligence_private.prepare_demo_investment_reset()';\n  END IF;\n"
        self.assertIn(hook, demo_sql)
        legacy_demo_sql = demo_sql.replace(hook, '')
        sql(legacy_demo_sql.split('-- Hourly, replacing the former creator-based reset.')[0])
        sql('SELECT demo.capture_baseline();')
        dump = subprocess.run(['docker','exec',db.container,'pg_dump','-U','supabase_admin','-Fc','-d','postgres'],capture_output=True,check=True,timeout=60).stdout
        self.assertGreater(len(dump),1000)
        subprocess.run(['docker','exec',db.container,'createdb','-U','supabase_admin','-T','template0','cutover_restore'],check=True,capture_output=True,timeout=30)
        restored = subprocess.run(['docker','exec','-i',db.container,'pg_restore','-U','supabase_admin','--exit-on-error','-d','cutover_restore'],input=dump,capture_output=True,timeout=120)
        self.assertEqual(restored.returncode,0,restored.stderr.decode(errors='replace'))
        command = db.command(); command[command.index('postgres')] = 'cutover_restore'
        verify = subprocess.run(command,input=sentinel + f"SELECT count(*) FROM public.investment_movements WHERE id='40000000-0000-4000-8000-000000000001'; SELECT quantity FROM public.assets WHERE id='{asset_id}'; SELECT to_regprocedure('public.investment_read_snapshot(boolean,uuid,boolean)') IS NULL;",capture_output=True,text=True,encoding='utf-8',check=True)
        self.assertEqual(verify.stdout, before + '1\n6.00000000\nt\n')
        print('backup bytes:',len(dump),'restore sentinel+ledger matched',flush=True)
        # Inject a SQL failure in one explicit transaction; DDL and row changes roll back.
        failed=sql("BEGIN; CREATE TABLE public.cutover_failure_probe(id int); INSERT INTO public.blog_release_sentinel VALUES (2,'rollback'); SELECT 1/0; COMMIT;",check=False)
        self.assertNotEqual(failed.returncode,0); self.assertIn('division by zero',failed.stderr)
        self.assertEqual(sql("SELECT to_regclass('public.cutover_failure_probe') IS NULL;").stdout.strip(),'t')
        self.assertEqual(sql(sentinel).stdout,before)
        for migration in MIGRATIONS:
            if migration == MIGRATIONS[-1]:
                injected = sql('BEGIN;\n' + migration.read_text(encoding='utf-8') + '\nSELECT 1/0; COMMIT;', check=False)
                self.assertNotEqual(injected.returncode, 0)
                self.assertIn('division by zero', injected.stderr)
                self.assertEqual(sql("SELECT to_regclass('home_intelligence_private.investment_valuation_revision') IS NULL;").stdout.strip(), 't')
                self.assertEqual(sql(sentinel).stdout, before)
                print('injected failure in sixth migration rolled back its DDL and preserved sentinel+ledger', flush=True)
            sql(migration.read_text(encoding='utf-8'))
            print('applied',migration.name,flush=True)
        self.assertEqual(sql(sentinel).stdout,before)
        self.assertEqual(sql("SELECT to_regprocedure('public.investment_read_snapshot(boolean,uuid,boolean)') IS NOT NULL;").stdout.strip(),'t')
        blocked=sql(base.identity(role='service_role')+upsert,check=False)
        self.assertNotEqual(blocked.returncode,0); self.assertIn('permission denied',blocked.stderr)
        print('new direct upsert:',blocked.stderr.strip().splitlines()[0],flush=True)
        self.assertEqual(sql("SELECT source_kind||'|'||event_date FROM home_intelligence_private.investment_legacy_review_items WHERE source_id='40000000-0000-4000-8000-000000000001';").stdout.strip(),'movement|2021-02-01')
        self.assertEqual(sql(f"SELECT count(*) FROM home_intelligence_private.investment_legacy_review WHERE account_id='{base.ACCOUNT}';").stdout.strip(),'1')
        legacy_update['expected_position_version'] = int(sql(f"SELECT position_version FROM public.assets WHERE id='{asset_id}';").stdout.strip())
        rejected = sql(base.rpc('apply_asset_change',legacy_update,None),actor=base.ACTOR,check=False)
        self.assertNotEqual(rejected.returncode,0)
        self.assertIn('23514',rejected.stderr)
        self.assertEqual(sql(f"SELECT quantity FROM public.assets WHERE id='{asset_id}';").stdout.strip(),'6.00000000')
        print('NEW legacy no-movement update rejected:',rejected.stderr.strip().splitlines()[0],flush=True)
        sql(f"UPDATE public.assets SET quantity=7 WHERE id='{clean_id}';")
        blocked_token = sql('SELECT public.investment_valuation_token();').stdout
        drift=sql('SELECT demo.reset_demo_data();',check=False)
        self.assertEqual(sql('SELECT public.investment_valuation_token();').stdout, blocked_token)
        self.assertEqual(sql(f"SELECT quantity FROM public.assets WHERE id='{clean_id}';").stdout.strip(), '7.00000000')
        self.assertNotEqual(drift.returncode,0, 'reset must refuse unresolved private review metadata')
        self.assertIn('demo reset requires investment review reconciliation',drift.stderr)
        self.assertEqual(sql(f"SELECT count(*) FROM home_intelligence_private.investment_legacy_review WHERE account_id='{base.ACCOUNT}';").stdout.strip(),'1')
        print('unresolved private review blocks reset atomically',flush=True)
        # In production this requires explicit owner reconciliation, not automatic clearing.
        sql('DELETE FROM home_intelligence_private.investment_legacy_review_items; DELETE FROM home_intelligence_private.investment_legacy_review;')
        # A stale baseline can contain evidence no longer present in live rows.
        sql("DELETE FROM public.investment_movements WHERE id='40000000-0000-4000-8000-000000000001';")
        self.assertEqual(sql("SELECT count(*) FROM demo.baseline WHERE table_name='investment_movements' AND row_data->>'id'='40000000-0000-4000-8000-000000000001';").stdout.strip(), '1')
        self.assertEqual(sql('SELECT count(*) FROM home_intelligence_private.investment_legacy_review_items;').stdout.strip(), '0')
        self.assertEqual(sql('SELECT count(*) FROM home_intelligence_private.investment_legacy_review;').stdout.strip(), '0')
        baseline_token = sql('SELECT public.investment_valuation_token();').stdout
        baseline_reset = sql('SELECT demo.reset_demo_data();', check=False)
        self.assertNotEqual(baseline_reset.returncode, 0, 'unreconciled historical baseline must not restore without durable review')
        self.assertEqual(sql('SELECT public.investment_valuation_token();').stdout, baseline_token)
        self.assertEqual(sql("SELECT count(*) FROM public.investment_movements WHERE id='40000000-0000-4000-8000-000000000001';").stdout.strip(), '0')
        # Recapture only after explicit reconciliation; a future opening with a
        # missing creation timestamp must still block, without touching data.
        sql('SELECT demo.capture_baseline();')
        sql(f"UPDATE demo.baseline SET row_data=jsonb_set(jsonb_set(row_data, '{{opened_at}}', to_jsonb((current_date + 30)::text)), '{{created_at}}', 'null'::jsonb) WHERE table_name='assets' AND row_data->>'id'='{clean_id}';")
        edge_token = sql('SELECT public.investment_valuation_token();').stdout
        edge = sql('SELECT demo.reset_demo_data();', check=False)
        self.assertNotEqual(edge.returncode, 0, 'future baseline opening with null creation time must block')
        self.assertEqual(sql('SELECT public.investment_valuation_token();').stdout, edge_token)
        self.assertEqual(sql(f"SELECT quantity FROM public.assets WHERE id='{clean_id}';").stdout.strip(), '7.00000000')
        sql(f"UPDATE public.assets SET quantity=5 WHERE id='{clean_id}';")
        sql('SELECT demo.capture_baseline();')
        sql(f"UPDATE public.assets SET quantity=7 WHERE id='{clean_id}';")
        failed_token = sql('SELECT public.investment_valuation_token();').stdout
        # Failure after deletes and revision bump must roll back rows and DDL.
        failed_reset = sql("BEGIN; UPDATE demo.baseline SET row_data=jsonb_set(row_data,'{quantity}', '\"not-a-number\"'::jsonb) WHERE table_name='assets'; SELECT demo.reset_demo_data(); COMMIT;",check=False)
        self.assertNotEqual(failed_reset.returncode, 0)
        self.assertIn('invalid input syntax for type numeric', failed_reset.stderr)
        self.assertEqual(sql('SELECT public.investment_valuation_token();').stdout, failed_token)
        self.assertEqual(sql(f"SELECT quantity FROM public.assets WHERE id='{clean_id}';").stdout.strip(), '7.00000000')
        self.assertEqual(sql("SELECT tgenabled FROM pg_trigger WHERE tgrelid='public.assets'::regclass AND tgname='valuation_revision';").stdout.strip(), 'O')
        print('failed restore rolled back revision, assets and trigger state', flush=True)
        token_before=sql('SELECT public.investment_valuation_token();').stdout
        sql('SELECT demo.reset_demo_data();')
        token_after=sql('SELECT public.investment_valuation_token();').stdout
        self.assertEqual(sql(f"SELECT quantity FROM public.assets WHERE id='{clean_id}';").stdout.strip(),'5.00000000')
        rows = json.dumps([{'account_id':clean_account,'value_ars':777,'value_usd':0,'cost_ars':0,'cost_usd':0,'cost_basis_known':True,'valuation_complete':True}])
        stale = sql(base.identity(role='service_role') + f"SELECT public.write_investment_valuation_snapshots({base.literal(token_before.strip())}::jsonb, {base.literal(rows)}::jsonb);", check=False)
        actual = sql(f"SELECT value_ars FROM public.investment_valuation_snapshots WHERE account_id='{clean_account}' AND recorded_at=current_date;").stdout.strip()
        print('reset valuation evidence:', 'before=', token_before.strip(), 'after=', token_after.strip(), 'stale status=', stale.returncode, 'value_ars=', actual, 'error=', stale.stderr.strip(), flush=True)
        self.assertNotEqual(token_before, token_after, 'reset must invalidate the pre-reset token')
        self.assertNotEqual(stale.returncode, 0)
        self.assertIn('stale investment valuation candidate', stale.stderr)
        self.assertEqual(actual, '10.00')
        sql(demo_sql.split('-- Hourly, replacing the former creator-based reset.')[0])
        newer = sql('SELECT public.investment_valuation_token();').stdout
        sql('SELECT demo.reset_demo_data();')
        self.assertNotEqual(sql('SELECT public.investment_valuation_token();').stdout, newer)
        print('fresh demo reset definition also invalidates token', flush=True)
        self.assertEqual(sql(f"SELECT count(*) FROM home_intelligence_private.investment_legacy_review WHERE account_id='{base.ACCOUNT}';").stdout.strip(),'0')
        self.assertEqual(sql(sentinel).stdout,before)
        print('reconciled review remains clear; sentinel+ledger preserved',flush=True)

if __name__ == '__main__': unittest.main(verbosity=2)
