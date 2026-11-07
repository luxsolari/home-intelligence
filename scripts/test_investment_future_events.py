"""Future event policy against a disposable, fully migrated PostgreSQL instance."""
import json
import unittest
import test_investment_reconciliation as base


class FutureEvents(base.InvestmentReconciliationTests):
    def test_future_date_functions_avoid_timezone_catalog_scans(self):
        definitions = self.sql("""SELECT pg_get_functiondef(p.oid) FROM pg_proc p
          JOIN pg_namespace n ON n.oid=p.pronamespace
          WHERE (n.nspname='home_intelligence_private' AND p.proname IN
            ('guard_investment_future_movement','guard_investment_future_asset','guard_investment_future_dual'))
          OR (n.nspname='public' AND p.proname IN ('investment_event_today','apply_asset_change'));
        """).stdout
        self.assertNotIn('pg_timezone_names', definitions.lower(), 'per-row timezone catalog scan')

    def test_timezone_fallback_case_and_privileges(self):
        for zone, expected in [('pAcIfIc/kIrItImAtI', 'Pacific/Kiritimati'),
                               ('not/a_real_zone', 'America/Argentina/Buenos_Aires'),
                               (None, 'America/Argentina/Buenos_Aires')]:
            setting = ("DELETE FROM public.settings WHERE key='user_timezone';" if zone is None else
                       f"INSERT INTO public.settings(key,value) VALUES ('user_timezone','{zone}') ON CONFLICT (key) DO UPDATE SET value=excluded.value;")
            result = self.sql(f"""BEGIN; {setting} SET TIME ZONE 'Pacific/Honolulu';
              SELECT public.investment_event_today() = (current_timestamp AT TIME ZONE '{expected}')::date,
                home_intelligence_private.investment_today() = public.investment_event_today(); ROLLBACK;""")
            self.assertEqual(result.stdout.strip(), 't|t', zone)
        privileges = self.sql("""SELECT has_function_privilege('authenticated','public.investment_event_today()','EXECUTE'),
          has_function_privilege('service_role','public.investment_event_today()','EXECUTE'),
          has_function_privilege('anon','public.investment_event_today()','EXECUTE'),
          has_function_privilege('authenticated','home_intelligence_private.investment_today()','EXECUTE');""")
        self.assertEqual(privileges.stdout.strip(), 't|t|f|f')
        self.assertTrue(self.sql(base.identity(base.ACTOR) + 'SELECT public.investment_event_today();').stdout.strip())

    def test_postgres_timezone_syntax_beyond_catalog_names(self):
        # PostgreSQL accepts POSIX specifications that the former name lookup rejected.
        result = self.sql("""SELECT NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE lower(name)='utc+12'),
          (timestamp '2020-01-01 12:00:00' AT TIME ZONE 'UTC+12') IS NOT NULL;""")
        self.assertEqual(result.stdout.strip(), 't|t')

    def test_household_midnight_boundary_always_differs(self):
        result = self.sql(f"""BEGIN;
          UPDATE public.settings SET value='Pacific/Kiritimati' WHERE key='user_timezone';
          SET TIME ZONE 'Pacific/Pago_Pago';
          SELECT (current_timestamp AT TIME ZONE 'Pacific/Kiritimati')::date >
                 (current_timestamp AT TIME ZONE 'Pacific/Pago_Pago')::date,
                 public.investment_event_today() = (current_timestamp AT TIME ZONE 'Pacific/Kiritimati')::date;
          INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by)
          VALUES ('{base.ACCOUNT}','income',1,(current_timestamp AT TIME ZONE 'Pacific/Kiritimati')::date,'{base.ACTOR}');
          UPDATE public.settings SET value='Pacific/Pago_Pago' WHERE key='user_timezone';
          DO $test$ BEGIN
            BEGIN
              INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by)
              VALUES ('{base.ACCOUNT}','income',1,(current_timestamp AT TIME ZONE 'Pacific/Kiritimati')::date,'{base.ACTOR}');
              RAISE EXCEPTION 'future date was accepted';
            EXCEPTION WHEN check_violation THEN NULL; END;
          END $test$; ROLLBACK;""")
        self.assertEqual(result.stdout.strip(), 't|t')

    def test_bulk_dual_insert_completes(self):
        result = self.sql(f"""BEGIN;
          INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,created_by)
          SELECT '{base.ACCOUNT}','{base.SOURCE}','sell_high',1,10,1,'2020-01-01','2099-01-01','{base.ACTOR}' FROM generate_series(1,1001);
          SELECT count(*) FROM public.dual_investments WHERE source_asset_id='{base.SOURCE}'; ROLLBACK;""")
        self.assertGreaterEqual(int(result.stdout.strip()), 1001)

    def test_direct_opening_holding_rejects_future_date(self):
        asset = {'account_id': base.ACCOUNT, 'type': 'crypto', 'name': 'Future', 'coin_id': 'future', 'quantity': 5, 'opened_at': '2099-01-01', 'created_by': base.ACTOR}
        command = base.rpc('apply_asset_change', asset, None)
        result = self.sql(command, actor=base.ACTOR, check=False)
        self.assertNotEqual(result.returncode, 0, 'future opening holding was committed')
        self.assertIn('futura', result.stderr)
        self.assertEqual(self.sql("SELECT count(*) FROM public.assets WHERE coin_id='future';").stdout.strip(), '0')

    def test_dual_subscription_and_actual_settlement_dates_but_not_maturity(self):
        insert = f"INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,created_by) VALUES ('{base.ACCOUNT}','{base.SOURCE}','sell_high',1,10,1,{{date}},'2099-01-01','{base.ACTOR}') RETURNING id;"
        future = self.sql(insert.format(date="'2099-01-01'"), check=False)
        self.assertNotEqual(future.returncode, 0, 'future subscription was committed')
        self.assertIn('futura', future.stderr)
        contract = self.sql(insert.format(date="(current_timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')::date")).stdout.strip()
        settled = self.sql(f"UPDATE public.dual_investments SET status='settled',settled_at='2099-01-01' WHERE id='{contract}';", check=False)
        self.assertNotEqual(settled.returncode, 0, 'future actual settlement was committed')
        self.assertIn('futura', settled.stderr)
        self.assertEqual(self.sql(f"SELECT status FROM public.dual_investments WHERE id='{contract}';").stdout.strip(), 'pending')

    def test_external_merge_requires_a_non_future_event_date(self):
        row = self.position()
        asset = {'id': base.SOURCE, 'expected_position_version': row['position_version'], 'quantity': 105, 'updated_by': base.ACTOR}
        for date in (None, '2099-01-01'):
            payload = dict(asset)
            if date is not None:
                payload['event_date'] = date
            result = self.sql(base.rpc('apply_asset_change', payload, None), actor=base.ACTOR, check=False)
            self.assertNotEqual(result.returncode, 0, f'external merge accepted date {date}')
            self.assertEqual(self.position()['quantity'], 100)
        asset['event_date'] = '2020-01-01'
        self.sql(base.rpc('apply_asset_change', asset, None), actor=base.ACTOR)
        self.assertEqual(self.position()['quantity'], 105)

    def test_normal_future_transfer_into_investment_remains_allowed(self):
        statement = f"INSERT INTO public.transactions(account_id,destination_account_id,category_id,transaction_type,amount_usd_oficial,transaction_date,month,year,created_by) VALUES ('{base.ACCOUNT}','{base.DESTINATION}','00000000-0000-0000-0000-000000000012','transfer',10,'2099-01-01',1,2099,'{base.ACTOR}');"
        self.sql(statement)

    def test_default_valuation_day_follows_household_not_session(self):
        dates = self.sql("SELECT (current_timestamp AT TIME ZONE 'Pacific/Kiritimati')::date,(current_timestamp AT TIME ZONE 'Pacific/Honolulu')::date;").stdout.strip().split('|')
        if dates[0] == dates[1]:
            self.skipTest('calendar dates do not differ at this time')
        self.sql("UPDATE public.settings SET value='Pacific/Honolulu' WHERE key='user_timezone';")
        try:
            result = self.sql(f"SET TIME ZONE 'Pacific/Kiritimati'; INSERT INTO public.investment_movements(account_id,type,asset_id,created_by) VALUES ('{base.ACCOUNT}','valuation','{base.SOURCE}','{base.ACTOR}') RETURNING movement_date;")
            self.assertEqual(result.stdout.strip(), dates[1])
        finally:
            self.sql("UPDATE public.settings SET value='America/Argentina/Buenos_Aires' WHERE key='user_timezone';")

    def test_future_valuation_movement_is_rejected(self):
        result = self.sql(f"INSERT INTO public.investment_movements(account_id,type,asset_id,movement_date,created_by) VALUES ('{base.ACCOUNT}','valuation','{base.SOURCE}','2099-01-01','{base.ACTOR}');", check=False)
        self.assertNotEqual(result.returncode, 0, 'future valuation was committed')
        self.assertIn('futura', result.stderr)

    def test_future_dual_rpcs_rollback_and_future_maturity_is_allowed(self):
        row = self.position()
        source = {'id': base.SOURCE, 'expected_position_version': row['position_version']}
        contract = {'account_id': base.ACCOUNT, 'direction': 'sell_high', 'principal_quantity': 10, 'principal_cost_basis_usd': 100, 'strike_price': 20, 'apy': 10, 'subscribed_at': '2099-01-01', 'settlement_date': '2100-01-01'}
        rejected = self.sql(base.rpc('apply_dual_investment_open', source, contract), actor=base.ACTOR, check=False)
        self.assertNotEqual(rejected.returncode, 0)
        self.assertIn('futura', rejected.stderr)
        self.assertEqual(self.position(), row)
        contract['subscribed_at'] = '2020-01-01'
        contract_id = self.sql(base.rpc('apply_dual_investment_open', source, contract), actor=base.ACTOR).stdout.strip()
        after_open = self.position()
        settlement = {'id': contract_id, 'settled_asset': {'id': base.SOURCE, 'account_id': base.ACCOUNT}, 'settled_quantity': 11, 'exercised': False, 'settled_at': '2099-01-01'}
        rejected = self.sql(base.rpc('apply_dual_investment_settle', settlement, None), actor=base.ACTOR, check=False)
        self.assertNotEqual(rejected.returncode, 0)
        self.assertIn('futura', rejected.stderr)
        self.assertEqual(self.position(), after_open)
        self.assertEqual(self.sql(f"SELECT status FROM public.dual_investments WHERE id='{contract_id}';").stdout.strip(), 'pending')

    def test_correction_to_a_future_date_rolls_back(self):
        self.sql(self.change(), actor=base.ACTOR)
        row = self.position()
        movement = json.loads(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE type='sell';").stdout)
        correction = {'action': 'edit', 'expectedUpdatedAt': movement['updated_at'], 'confirmedPositions': True, 'linkedMovements': [],
            'positions': [{'id': base.SOURCE, 'expectedUpdatedAt': row['updated_at'], 'quantity': 80, 'costBasisArs': 0, 'costBasisUsd': 800, 'status': 'open'}],
            'movement': {'date': '2099-01-01', 'amountArs': 0, 'amountUsd': 200, 'quantityDelta': -20, 'costBasisRemovedArs': 0, 'costBasisRemovedUsd': 200}}
        statement = f"SELECT public.correct_investment_movement('{movement['id']}'::uuid,{base.json_sql(correction)});"
        rejected = self.sql(statement, actor=base.ACTOR, check=False)
        self.assertNotEqual(rejected.returncode, 0)
        self.assertIn('futura', rejected.stderr)
        self.assertEqual(self.position(), row)
        self.assertEqual(self.sql('SELECT count(*) FROM public.investment_history_corrections;').stdout.strip(), '0')

    def test_database_uses_household_timezone_instead_of_session_timezone(self):
        self.sql("INSERT INTO public.settings(key,value) VALUES ('user_timezone','Pacific/Kiritimati') ON CONFLICT (key) DO UPDATE SET value=excluded.value;")
        try:
            day = self.sql("SELECT (current_timestamp AT TIME ZONE 'Pacific/Kiritimati')::date;").stdout.strip()
            statement = f"INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by) VALUES ('{base.ACCOUNT}','income',1,'{day}','{base.ACTOR}');"
            self.sql("SET TIME ZONE 'Pacific/Honolulu';" + statement)
            hawaii = self.sql("SELECT (current_timestamp AT TIME ZONE 'Pacific/Honolulu')::date;").stdout.strip()
            if hawaii == day:
                self.skipTest('household and session calendar days do not differ at this time')
            self.sql("UPDATE public.settings SET value='Pacific/Honolulu' WHERE key='user_timezone';")
            rejected = self.sql("SET TIME ZONE 'Pacific/Kiritimati';" + statement, check=False)
            self.assertNotEqual(rejected.returncode, 0)
            self.assertIn('futura', rejected.stderr)
        finally:
            self.sql("UPDATE public.settings SET value='America/Argentina/Buenos_Aires' WHERE key='user_timezone';")

    def test_future_adjusted_buy_rolls_back_fee_and_principal(self):
        row = self.position()
        operation = {'kind': 'change', 'date': '2099-01-01', 'asset': {'id': base.SOURCE, 'expected_position_version': row['position_version'], 'quantity': 110, 'cost_basis_usd': 1100, 'updated_by': base.ACTOR}, 'movement': {'account_id': base.ACCOUNT, 'type': 'buy', 'amount_usd': -100, 'quantity_delta': 10, 'created_by': base.ACTOR}}
        fees = [{'mode': 'cash', 'currency': 'USD', 'amount': 2}]
        result = self.sql(base.rpc('apply_investment_operation', operation, fees, None, [{'id': base.SOURCE, 'expected_position_version': row['position_version']}]), actor=base.ACTOR, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('futura', result.stderr)
        self.assertEqual(self.position(), row)
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_movements WHERE type='fee';").stdout.strip(), '0')

    def test_legacy_external_merge_receipt_replays_without_event_date(self):
        row = self.position()
        args = {'p_asset': {'id': base.SOURCE, 'expected_position_version': row['position_version'], 'quantity': 105, 'updated_by': base.ACTOR}, 'p_movement': None}
        key, intent, command = self.request('apply_asset_change', args)
        intent_sql = base.json_sql(intent)
        self.sql(f"INSERT INTO home_intelligence_private.investment_request_receipts(actor_id,request_id,fingerprint,command,result,reply) VALUES ('{base.ACTOR}','{key}',encode(sha256(convert_to(({intent_sql})::text,'UTF8')),'hex'),'apply_asset_change',to_jsonb('{base.SOURCE}'::uuid),'{{\"success\":true}}');")
        before = self.position()
        receipt = json.loads(self.sql(command, actor=base.ACTOR).stdout)
        self.assertEqual(receipt['reply'], {'success': True})
        self.assertEqual(self.position(), before)

    def test_existing_future_receipt_replays_and_legacy_metadata_remains_editable(self):
        args = self.request_buy_args()
        args['p_movement']['movement_date'] = '2099-01-01'
        _, _, command = self.request('apply_asset_change', args)
        self.sql('ALTER TABLE public.investment_movements DISABLE TRIGGER guard_investment_future_movement; ALTER TABLE public.investment_movements DISABLE TRIGGER queue_investment_cash; ALTER TABLE public.investment_movements DISABLE TRIGGER validate_investment_cash;')
        try:
            initial = self.sql(command, actor=base.ACTOR).stdout
        finally:
            self.sql('ALTER TABLE public.investment_movements ENABLE TRIGGER guard_investment_future_movement; ALTER TABLE public.investment_movements ENABLE TRIGGER queue_investment_cash; ALTER TABLE public.investment_movements ENABLE TRIGGER validate_investment_cash;')
        before = self.position()
        self.assertEqual(self.sql(command, actor=base.ACTOR).stdout, initial)
        self.assertEqual(self.position(), before)
        self.sql("UPDATE public.investment_movements SET notes='reviewed' WHERE movement_date='2099-01-01';")
        blocked = self.sql("UPDATE public.investment_movements SET amount_usd=-101 WHERE movement_date='2099-01-01';", check=False)
        self.assertNotEqual(blocked.returncode, 0)
        self.assertIn('futura', blocked.stderr)
        self.sql("UPDATE public.investment_movements SET movement_date='2020-01-01' WHERE movement_date='2099-01-01';")

    def test_future_buy_rolls_back_position_cash_and_receipt(self):
        args = self.request_buy_args()
        args['p_movement']['movement_date'] = '2099-01-01'
        key, _, command = self.request('apply_asset_change', args)
        before = self.position()
        result = self.sql(command, actor=base.ACTOR, check=False)
        self.assertNotEqual(result.returncode, 0, 'future buy was committed')
        self.assertIn('futura', result.stderr)
        self.assertEqual(self.position(), before)
        self.assertEqual(self.sql(f"SELECT count(*) FROM home_intelligence_private.investment_request_receipts WHERE request_id='{key}';").stdout.strip(), '0')


if __name__ == '__main__':
    unittest.main(defaultTest=[f'FutureEvents.{name}' for name in vars(FutureEvents) if name.startswith('test_')])
