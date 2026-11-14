"""Real PostgreSQL races against the full application migration history.

Requires Docker and the pinned Supabase Postgres image. No database URL, linked
project, existing container, or host port is accepted. Minimal Auth/Storage
prerequisites stand in for those services; application SQL is replayed unchanged.
"""

import concurrent.futures
from contextlib import contextmanager
import json
from pathlib import Path
import subprocess
import time
import unittest
import uuid


ROOT = Path(__file__).resolve().parents[1]
IMAGE = "public.ecr.aws/supabase/postgres:17.11.0.006@sha256:c141fd17ac6a76c4323e90b3aee8ff1a23d2e89e547c2b963cfadc309c079cc2"
ACTOR = "10000000-0000-4000-8000-000000000001"
MEMBER = "10000000-0000-4000-8000-000000000002"
VIEWER = "10000000-0000-4000-8000-000000000003"
ACCOUNT = "20000000-0000-4000-8000-000000000001"
DESTINATION = "20000000-0000-4000-8000-000000000002"
SOURCE = "30000000-0000-4000-8000-000000000001"
TARGET = "30000000-0000-4000-8000-000000000002"


def literal(value):
    return "'" + value.replace("'", "''") + "'"


def json_sql(value):
    return literal(json.dumps(value, separators=(",", ":"))) + "::jsonb"


def identity(actor=ACTOR, role="authenticated", application="hi_reconciliation"):
    claims = json.dumps({"sub": actor, "role": role})
    return (
        f"SET ROLE {role}; SET application_name={literal(application)};"
        f"SET request.jwt.claim.sub={literal(actor)};"
        f"SET request.jwt.claim.role={literal(role)};"
        f"SET request.jwt.claims={literal(claims)};"
        "SET statement_timeout='15s'; SET lock_timeout='10s';"
    )


def rpc(name, *args):
    return f"SELECT public.{name}({','.join(json_sql(arg) for arg in args)});"


class InvestmentReconciliationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.token = uuid.uuid4().hex[:12]
        cls.container = "hi-position-test-" + cls.token
        cls.addClassCleanup(cls.cleanup)
        subprocess.run([
            "docker", "run", "--detach", "--pull=never", "--name", cls.container,
            "--label", "codex.position-test=" + cls.token, "--network", getattr(cls, "test_network", "none"),
            "-e", "POSTGRES_PASSWORD=disposable-test-only", IMAGE,
        ], check=True, capture_output=True, text=True, timeout=60)
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            logs = subprocess.run(["docker", "logs", cls.container], capture_output=True, text=True)
            ready = subprocess.run(["docker", "exec", cls.container, "pg_isready", "-U", "supabase_admin", "-d", "postgres"], capture_output=True)
            if ready.returncode == 0 and "init process complete" in logs.stdout + logs.stderr:
                break
            time.sleep(0.2)
        else:
            raise RuntimeError("Disposable PostgreSQL did not become ready")
        cls.sql("""
          ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz;
          CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean);
          CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text);
          CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array($1, '/') $$;
          ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
          GRANT USAGE ON SCHEMA storage TO postgres, authenticated;
          GRANT ALL ON storage.objects, storage.buckets TO postgres;
        """)
        migrations = sorted((ROOT / "supabase/migrations").glob("*.sql"))
        for migration in migrations:
            cls.sql(migration.read_text(encoding="utf-8"))
        # Keep implicit dates in the disposable database aligned with its household.
        cls.sql("ALTER DATABASE postgres SET timezone TO 'America/Argentina/Buenos_Aires';")
        print(f"Replayed {len(migrations)} application migrations in an isolated PostgreSQL 17 container.", flush=True)
        for actor, role in [(ACTOR, "member"), (MEMBER, "member"), (VIEWER, "viewer")]:
            metadata = json_sql({"hi_provisioned": True, "initial_role": role})
            cls.sql(f"INSERT INTO auth.users(id,email,raw_app_meta_data,raw_user_meta_data) VALUES ('{actor}','{actor}@test.invalid',{metadata},'{{}}');")

    @classmethod
    def cleanup(cls):
        check = subprocess.run(["docker", "inspect", "--format", '{{ index .Config.Labels "codex.position-test" }}', cls.container], capture_output=True, text=True)
        if check.returncode == 0 and check.stdout.strip() == cls.token:
            subprocess.run(["docker", "rm", "--force", "--volumes", cls.container], check=True, capture_output=True, timeout=30)

    @classmethod
    def command(cls):
        return ["docker", "exec", "-i", cls.container, "psql", "-U", "supabase_admin", "-d", "postgres", "-XqAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]

    @classmethod
    def sql(cls, statement, actor=None, check=True):
        result = subprocess.run(cls.command(), input=(identity(actor) if actor else "") + statement, capture_output=True, text=True, encoding="utf-8", timeout=25)
        if check and result.returncode:
            raise AssertionError(result.stderr)
        return result

    def setUp(self):
        self.sql("""
          BEGIN;
          SELECT set_config('home_intelligence.operation_edits',coalesce((SELECT jsonb_agg(DISTINCT operation_id::text)::text FROM (SELECT operation_id FROM public.investment_movements UNION SELECT operation_id FROM public.transactions) operations WHERE operation_id IS NOT NULL),'[]'),true);
          DELETE FROM public.investment_history_corrections;
          DELETE FROM public.investment_movements;
          DELETE FROM public.dual_investments;
          DELETE FROM public.transactions;
          DELETE FROM public.assets;
          DELETE FROM public.accounts;
          DELETE FROM public.user_settings;
          DELETE FROM public.member_permissions WHERE user_id IN ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003');
          COMMIT;
        """)
        for account, asset, quantity, coin in [(ACCOUNT, SOURCE, 100, "bitcoin"), (DESTINATION, TARGET, 50, "ethereum")]:
            self.sql(f"""
              INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{account}','Test cartera','investment','USD','{ACTOR}');
              INSERT INTO public.assets(id,account_id,type,name,ticker,coin_id,quantity,cost_basis_usd,created_by,updated_by)
              VALUES ('{asset}','{account}','crypto','{coin}','{coin.upper()}','{coin}',{quantity},{quantity * 10},'{ACTOR}','{ACTOR}');
              INSERT INTO public.investment_movements(account_id,type,asset_id,amount_usd,quantity_delta,created_by)
              VALUES ('{account}','opening',null,2000,null,'{ACTOR}'),('{account}','buy','{asset}',-{quantity * 10},{quantity},'{ACTOR}');
            """)

    def adjusted_buy(self, fees, cashback=None, stale=None):
        row = stale or self.position()
        asset = {"id": SOURCE, "expected_position_version": row["position_version"], "quantity": row["quantity"] + 10, "cost_basis_usd": row["cost_basis_usd"] + 100, "updated_by": ACTOR}
        movement = {"account_id": ACCOUNT, "type": "buy", "amount_usd": -100, "quantity_delta": 10, "created_by": ACTOR}
        positions = [{"id": SOURCE, "expected_position_version": row["position_version"]}]
        for fee in fees:
            if fee.get("asset_id") and fee["asset_id"] != SOURCE:
                payer = self.position(fee["asset_id"])
                positions.append({"id": payer["id"], "expected_position_version": payer["position_version"]})
        return rpc("apply_investment_operation", {"kind": "change", "date": "2026-11-04", "asset": asset, "movement": movement}, fees, cashback, positions)

    def test_unknown_existing_holding_persists_without_cash_or_invented_basis(self):
        before = self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout
        payload = {"account_id": ACCOUNT, "type": "crypto", "name": "Existing unknown holding", "ticker": "OLD", "coin_id": "old-coin", "quantity": 5, "cost_basis_ars": 0, "cost_basis_usd": 0, "cost_basis_known": False, "created_by": ACTOR}
        _, _, command = self.request("apply_asset_change", {"p_asset": payload, "p_movement": None})
        first = self.sql(command, actor=ACTOR).stdout
        self.assertEqual(first, self.sql(command, actor=ACTOR).stdout)
        row = json.loads(self.sql("SELECT row_to_json(a) FROM public.assets a WHERE coin_id='old-coin';").stdout)
        self.assertFalse(row["cost_basis_known"])
        self.assertEqual(row["cost_basis_usd"], 0)
        self.assertEqual(row["quantity"], 5)
        self.assertEqual(before, self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout)

    def test_snapshot_completeness_distinguishes_unknown_values_from_actual_zero(self):
        self.sql(f"INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd,cost_basis_known,valuation_complete) VALUES('{ACCOUNT}','2026-11-04',220000,200,0,0,false,true);")
        row=json.loads(self.sql(f"SELECT row_to_json(s) FROM public.investment_valuation_snapshots s WHERE account_id='{ACCOUNT}';").stdout)
        self.assertEqual(row['value_usd'],200)
        self.assertFalse(row['cost_basis_known'])
        self.assertTrue(row['valuation_complete'])
        self.sql(f"UPDATE public.investment_valuation_snapshots SET valuation_complete=false,value_usd=0,value_ars=0 WHERE account_id='{ACCOUNT}';")
        self.assertEqual(self.sql(f"SELECT valuation_complete FROM public.investment_valuation_snapshots WHERE account_id='{ACCOUNT}';").stdout.strip(),'f')

    def test_unknown_cost_survives_sale_and_fee_even_after_current_cost_is_completed(self):
        self.sql(f"UPDATE public.assets SET cost_basis_known=false WHERE id='{SOURCE}';")
        self.sql(self.change(), actor=ACTOR)
        self.assertFalse(json.loads(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE type='sell';").stdout)["cost_basis_known"])
        row = self.position()
        args = {"asset": {"id": SOURCE, "expected_position_version": row["position_version"], "cost_basis_known": True, "cost_basis_ars": 0, "cost_basis_usd": 500}}
        _, _, command = self.request("valuation", args)
        first = self.sql(command, actor=ACTOR).stdout
        self.assertEqual(first, self.sql(command, actor=ACTOR).stdout)
        self.assertTrue(self.position()["cost_basis_known"])
        self.assertEqual(self.position()["cost_basis_usd"], 500)
        self.assertEqual(self.sql("SELECT cost_basis_known FROM public.investment_movements WHERE type='sell';").stdout.strip(), "f")
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_movements WHERE type='valuation';").stdout.strip(), "1")

    def test_unknown_cost_transfers_and_swaps_do_not_turn_target_basis_known(self):
        for kind in ["apply_asset_move", "apply_asset_swap"]:
            with self.subTest(kind=kind):
                self.setUp()
                self.sql(f"UPDATE public.assets SET cost_basis_known=false WHERE id='{SOURCE}';")
                source,target=self.position(),self.position(TARGET)
                left={"id":SOURCE,"account_id":ACCOUNT,"expected_position_version":source["position_version"],"quantity":90,"cost_basis_ars":0,"cost_basis_usd":900,"updated_by":ACTOR}
                right={"id":TARGET,"account_id":DESTINATION,"expected_position_version":target["position_version"],"quantity":60,"cost_basis_ars":0,"cost_basis_usd":600,"updated_by":ACTOR}
                movement={"account_id":ACCOUNT,"quantity_from":10,"quantity_to":10,"quantity_delta":-10,"counter_quantity_delta":10,"created_by":ACTOR}
                self.sql(rpc(kind,left,right,movement),actor=ACTOR)
                self.assertFalse(self.position()["cost_basis_known"])
                self.assertFalse(self.position(TARGET)["cost_basis_known"])
                self.assertEqual(self.position(TARGET)["cost_basis_usd"],600)

    def test_unknown_dual_principal_survives_cancel_settle_and_compound(self):
        for mode in ["cancel","settle","compound"]:
            with self.subTest(mode=mode):
                self.setUp()
                self.sql(f"UPDATE public.assets SET cost_basis_known=false WHERE id='{SOURCE}';")
                contract=self.sql(self.dual_open(),actor=ACTOR).stdout.strip()
                self.assertEqual(self.sql(f"SELECT cost_basis_known FROM public.dual_investments WHERE id='{contract}';").stdout.strip(),"f")
                self.sql(f"UPDATE public.assets SET cost_basis_known=true WHERE id='{SOURCE}';")
                if mode=='cancel':command=rpc('apply_dual_investment_cancel',{'id':contract})
                else:command=rpc('apply_dual_investment_settle',{'id':contract,'settled_asset':{'id':TARGET,'account_id':DESTINATION},'settled_quantity':11,'exercised':False},{'strike_price':20,'apy':10,'settlement_date':'2027-01-01'} if mode=='compound' else None)
                self.sql(command,actor=ACTOR)
                self.assertFalse(self.position(SOURCE if mode=='cancel' else TARGET)['cost_basis_known'])
                if mode=='compound':self.assertEqual(self.sql("SELECT cost_basis_known FROM public.dual_investments WHERE status='pending';").stdout.strip(),'f')

    def test_cost_completion_rejects_stale_position_and_rolls_back_its_receipt(self):
        self.sql(f"UPDATE public.assets SET cost_basis_known=false WHERE id='{SOURCE}';")
        row=self.position()
        key,_,command=self.request('valuation',{'asset':{'id':SOURCE,'expected_position_version':row['position_version'],'cost_basis_known':True,'cost_basis_ars':0,'cost_basis_usd':500}})
        self.sql(self.change(kind='income',quantity=1),actor=ACTOR)
        before=self.state()
        self.assertIn('40001',self.sql(command,actor=ACTOR,check=False).stderr)
        self.assertEqual(self.state(),before)
        self.assertEqual(self.sql(f"SELECT count(*) FROM home_intelligence_private.investment_request_receipts WHERE request_id='{key}';").stdout.strip(),'0')

    def test_zero_cost_reward_is_known_but_unknown_fee_payer_is_not(self):
        self.sql(f"UPDATE public.assets SET cost_basis_known=false WHERE id='{TARGET}';")
        self.sql(f"UPDATE public.assets SET account_id='{ACCOUNT}' WHERE id='{TARGET}';")
        self.sql(identity()+self.adjusted_buy([{'mode':'asset','asset_id':TARGET,'quantity':1,'currency':'USD','amount':10}]))
        self.assertEqual(self.sql("SELECT cost_basis_known FROM public.investment_movements WHERE type='fee';").stdout.strip(),'f')
        reward={'account_id':ACCOUNT,'coin_id':'free-reward','symbol':'FREE','name':'Reward','quantity':1,'currency':'USD','amount':10}
        command=rpc('apply_investment_operation',{'kind':'cash','date':'2026-11-04','movement':{'account_id':ACCOUNT,'type':'expense','amount_usd':-1,'created_by':ACTOR}},[],reward,[])
        self.sql(command,actor=ACTOR)
        self.assertEqual(self.sql("SELECT cost_basis_known FROM public.assets WHERE coin_id='free-reward';").stdout.strip(),'t')

    def test_adjusted_purchase_cash_commission_is_capitalized_in_native_buckets(self):
        self.sql(identity() + self.adjusted_buy([{"mode": "cash", "currency": "USD", "amount": 2}]))
        self.assertEqual(self.position()["quantity"], 110)
        self.assertEqual(self.position()["cost_basis_usd"], 1102)
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(), "898.00")
        self.assertEqual(self.sql("SELECT count(DISTINCT operation_id) FROM public.investment_movements WHERE operation_id IS NOT NULL;").stdout.strip(), "1")

    def test_adjusted_purchase_received_unit_fee_preserves_gross_acquisition_basis(self):
        self.sql(identity() + self.adjusted_buy([{"mode": "received", "quantity": 1}]))
        self.assertEqual(self.position()["quantity"], 109)
        self.assertEqual(self.position()["cost_basis_usd"], 1100)
        self.assertEqual(self.sql("SELECT quantity_delta FROM public.investment_movements WHERE type='fee';").stdout.strip(), "-1.00000000")

    def test_adjusted_operation_rolls_back_principal_when_fee_exceeds_cash(self):
        before = self.state()
        result = self.sql(identity() + self.adjusted_buy([{"mode": "cash", "currency": "USD", "amount": 1001}]), check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.state(), before)
        self.assertEqual(self.sql("SELECT count(*) FROM home_intelligence_private.investment_cash_checks;").stdout.strip(), "0")

    def test_credited_card_cashback_in_another_crypto_is_atomic_and_has_zero_new_basis(self):
        row = self.position()
        asset = {"id": SOURCE, "expected_position_version": row["position_version"], "quantity": 90, "cost_basis_usd": 900, "updated_by": ACTOR}
        movement = {"account_id": ACCOUNT, "type": "expense", "amount_usd": -100, "quantity_delta": -10, "cost_basis_removed_usd": 100, "created_by": ACTOR}
        reward = {"account_id": ACCOUNT, "coin_id": "reward-bitcoin", "symbol": "BTC", "name": "Card BTC cashback", "quantity": 0.00001, "currency": "USD", "amount": 1}
        command = rpc("apply_investment_operation", {"kind": "change", "date": "2026-11-04", "asset": asset, "movement": movement}, [], reward, [{"id": SOURCE, "expected_position_version": row["position_version"]}])
        self.sql(identity() + command)
        self.assertEqual(self.position()["quantity"], 90)
        reward_row = json.loads(self.sql("SELECT row_to_json(a) FROM public.assets a WHERE coin_id='reward-bitcoin';").stdout)
        self.assertEqual(reward_row["quantity"], 0.00001)
        self.assertEqual(reward_row["cost_basis_usd"], 0)
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(), "1000.00")

    def test_invalid_cashback_rolls_back_the_card_expense_and_commission(self):
        row = self.position()
        operation = {"kind": "cash", "date": "2026-11-04", "movement": {"account_id": ACCOUNT, "type": "expense", "amount_usd": -100, "created_by": ACTOR}}
        reward = {"account_id": DESTINATION, "asset_id": TARGET, "coin_id": "wrong-coin", "quantity": 1, "currency": "USD", "amount": 1}
        before = self.state()
        result = self.sql(identity() + rpc("apply_investment_operation", operation, [{"mode": "cash", "currency": "USD", "amount": 2}], reward, [{"id": TARGET, "expected_position_version": self.position(TARGET)["position_version"]}]), check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.state(), before)

    def test_network_withdrawal_fee_has_one_real_ledger_effect_and_one_linked_fee_record(self):
        source, target = self.position(), self.position(TARGET)
        operation = {"kind": "move", "date": "2026-11-04", "network_fee": 1,
            "from": {"id": SOURCE, "account_id": ACCOUNT, "expected_position_version": source["position_version"], "quantity": 90, "cost_basis_ars": 0, "cost_basis_usd": 900, "updated_by": ACTOR},
            "to": {"id": TARGET, "account_id": DESTINATION, "expected_position_version": target["position_version"], "quantity": 59, "cost_basis_ars": 0, "cost_basis_usd": 590, "updated_by": ACTOR},
            "movement": {"quantity_from": 10, "quantity_to": 9, "created_by": ACTOR}}
        self.sql(identity()+rpc("apply_investment_operation",operation,[],None,[{"id": SOURCE,"expected_position_version": source["position_version"]},{"id": TARGET,"expected_position_version": target["position_version"]}]))
        self.assertEqual(self.position()["quantity"],90)
        self.assertEqual(self.position(TARGET)["quantity"],59)
        self.assertEqual(self.position()["cost_basis_usd"]+self.position(TARGET)["cost_basis_usd"],1490)
        fee = json.loads(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE type='fee';").stdout)
        self.assertEqual(fee["quantity_delta"],-1)
        self.assertEqual(fee["cost_basis_removed_usd"],10)
        self.assertEqual(self.sql(f"SELECT sum(quantity_delta) FROM public.investment_movements WHERE asset_id='{SOURCE}';").stdout.strip(),"90.00000000")
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(),"1000.00")

    def test_received_commissions_cannot_consume_old_holdings_beyond_the_new_purchase(self):
        before = self.state()
        result = self.sql(identity()+self.adjusted_buy([{"mode":"received","quantity":11}]),check=False)
        self.assertNotEqual(result.returncode,0)
        self.assertEqual(self.state(),before)

    def test_stale_fee_asset_revision_rejects_the_entire_purchase(self):
        self.sql(f"UPDATE public.assets SET account_id='{ACCOUNT}' WHERE id='{TARGET}';")
        pending = self.adjusted_buy([{"mode":"asset","asset_id":TARGET,"quantity":1,"currency":"USD","amount":10}])
        self.race(self.change(kind="income",asset=TARGET,quantity=1), pending)
        self.assertEqual(self.position()["quantity"],100)
        self.assertEqual(self.position()["cost_basis_usd"],1000)
        self.assertEqual(self.position(TARGET)["quantity"],51)
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_movements WHERE type='fee';").stdout.strip(),"0")

    def test_member_can_register_a_new_fee_adjusted_purchase_without_existing_asset_edit_rights(self):
        self.sql(f"UPDATE public.accounts SET created_by='{MEMBER}' WHERE id='{ACCOUNT}'; INSERT INTO public.member_permissions(user_id,resource_type,edit_mode) VALUES ('{MEMBER}','asset','block');")
        operation = {"kind":"change","date":"2026-11-04","asset":{"account_id":ACCOUNT,"type":"crypto","name":"New fee token","ticker":"NEW","coin_id":"new-fee-token","quantity":10,"cost_basis_ars":0,"cost_basis_usd":100,"created_by":MEMBER},"movement":{"account_id":ACCOUNT,"type":"buy","amount_usd":-100,"quantity_delta":10,"created_by":MEMBER}}
        self.sql(identity(MEMBER)+rpc("apply_investment_operation",operation,[{"mode":"cash","currency":"USD","amount":1},{"mode":"received","quantity":1}],None,[]))
        row=json.loads(self.sql("SELECT row_to_json(a) FROM public.assets a WHERE coin_id='new-fee-token';").stdout)
        self.assertEqual(row["quantity"],9)
        self.assertEqual(row["cost_basis_usd"],101)
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(),"899.00")
        self.assertEqual(self.sql(identity(MEMBER)+"SELECT public.can_modify_own('asset');").stdout.strip(),"f")

    def test_member_cashback_opens_a_new_lot_without_bypassing_an_existing_edit_restriction(self):
        self.sql(f"UPDATE public.accounts SET created_by='{MEMBER}' WHERE id='{ACCOUNT}'; UPDATE public.assets SET created_by='{MEMBER}' WHERE id='{SOURCE}'; INSERT INTO public.member_permissions(user_id,resource_type,edit_mode) VALUES ('{MEMBER}','asset','block');")
        operation={"kind":"cash","date":"2026-11-04","movement":{"account_id":ACCOUNT,"type":"expense","amount_usd":-10,"created_by":MEMBER}}
        reward={"account_id":ACCOUNT,"coin_id":"bitcoin","symbol":"BTC","name":"Bitcoin cashback","quantity":0.00001,"currency":"USD","amount":1}
        self.sql(identity(MEMBER)+rpc("apply_investment_operation",operation,[],reward,[]))
        self.assertEqual(self.position()["quantity"],100)
        self.assertEqual(self.position()["cost_basis_usd"],1000)
        row=json.loads(self.sql(f"SELECT row_to_json(a) FROM public.assets a WHERE coin_id='bitcoin' AND id<>'{SOURCE}';").stdout)
        self.assertEqual(row["quantity"],0.00001)
        self.assertEqual(row["cost_basis_usd"],0)
        self.assertEqual(self.sql(identity(MEMBER)+"SELECT public.can_modify_own('asset');").stdout.strip(),"f")

    def test_pending_cashback_is_rejected_even_if_its_date_is_omitted(self):
        before=self.state()
        operation={"kind":"cash","date":"2099-01-01","movement":{"account_id":ACCOUNT,"type":"expense","amount_usd":-10,"created_by":ACTOR}}
        reward={"account_id":ACCOUNT,"coin_id":"future-credit","symbol":"NEW","name":"Future credit","quantity":1,"currency":"USD","amount":1}
        self.assertNotEqual(self.sql(identity()+rpc("apply_investment_operation",operation,[],reward,[]),check=False).returncode,0)
        self.assertEqual(self.state(),before)

    def test_free_and_subsidized_purchase_fees_only_apply_the_actual_charge(self):
        cases = [
            ({"mode":"cash","currency":"USD","amount":0,"terms":{"coverage":"free","reported":0,"covered":0}},110,1100,900),
            ({"mode":"cash","currency":"USD","amount":1,"terms":{"coverage":"subsidized","reported":2,"covered":1}},110,1101,899),
            ({"mode":"cash","currency":"USD","amount":0,"terms":{"coverage":"subsidized","reported":2,"covered":2}},110,1100,900),
            ({"mode":"received","quantity":0.5,"terms":{"coverage":"subsidized","reported":1,"covered":0.5}},109.5,1100,900),
            ({"mode":"received","quantity":0,"terms":{"coverage":"subsidized","reported":1,"covered":1}},110,1100,900),
        ]
        for index,(fee,quantity,basis,cash) in enumerate(cases):
            with self.subTest(fee=fee):
                if index:self.setUp()
                self.sql(identity()+self.adjusted_buy([fee]))
                self.assertEqual(self.position()["quantity"],quantity)
                self.assertEqual(self.position()["cost_basis_usd"],basis)
                self.assertEqual(float(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout),cash)
                terms=json.loads(self.sql("SELECT fee_terms FROM public.investment_movements WHERE type='fee';").stdout)
                self.assertEqual(terms["coverage"],fee["terms"]["coverage"])
                self.assertEqual(terms["reported"],fee["terms"]["reported"])
                self.assertEqual(terms["covered"],fee["terms"]["covered"])

    def test_a_fully_covered_asset_fee_needs_no_balance_or_edit_right_on_the_unused_payer(self):
        self.sql(f"UPDATE public.accounts SET created_by='{MEMBER}' WHERE id='{ACCOUNT}'; INSERT INTO public.member_permissions(user_id,resource_type,edit_mode) VALUES ('{MEMBER}','asset','block');")
        operation={"kind":"cash","date":"2026-11-04","movement":{"account_id":ACCOUNT,"type":"expense","amount_usd":-10,"created_by":MEMBER}}
        fee={"mode":"asset","asset_id":TARGET,"quantity":0,"currency":"USD","amount":0,"terms":{"coverage":"subsidized","reported":1,"covered":1,"denomination":"ETH"}}
        before=self.position(TARGET)
        self.sql(identity(MEMBER)+rpc("apply_investment_operation",operation,[fee],None,[]))
        self.assertEqual(self.position(TARGET),before)
        self.assertEqual(self.sql("SELECT asset_id IS NULL FROM public.investment_movements WHERE type='fee';").stdout.strip(),"t")
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(),"990.00")

    def test_fee_status_does_not_create_cashback_when_it_is_omitted(self):
        before=json.loads(self.sql("SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM public.assets a;").stdout)
        operation={"kind":"cash","date":"2026-11-04","movement":{"account_id":ACCOUNT,"type":"expense","amount_usd":-10,"created_by":ACTOR}}
        self.sql(identity()+rpc("apply_investment_operation",operation,[{"mode":"cash","currency":"USD","amount":0,"terms":{"coverage":"free","reported":0,"covered":0}}],None,[]))
        self.assertEqual(json.loads(self.sql("SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM public.assets a;").stdout),before)
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_movements WHERE operation_component='cashback';").stdout.strip(),"0")

    def test_invalid_subsidy_does_not_partially_save_a_purchase(self):
        before=self.state()
        fee={"mode":"cash","currency":"USD","amount":1,"terms":{"coverage":"subsidized","reported":2,"covered":2}}
        self.assertNotEqual(self.sql(identity()+self.adjusted_buy([fee]),check=False).returncode,0)
        self.assertEqual(self.state(),before)

    def test_editing_actual_fee_and_subsidy_keeps_the_recorded_terms_consistent(self):
        self.sql(identity()+self.adjusted_buy([{"mode":"cash","currency":"USD","amount":1,"terms":{"coverage":"subsidized","reported":2,"covered":1}}]))
        main=json.loads(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE operation_component='principal';").stdout)
        row=self.position()
        positions=[{"id":SOURCE,"expectedUpdatedAt":row["updated_at"],"quantity":110,"costBasisArs":0,"costBasisUsd":1101,"status":"open"}]
        correction=self.grouped_correction(main,positions)
        correction["linkedMovements"][0]["feeTerms"]={"coverage":"subsidized","reported":3,"covered":2,"denomination":"USD","mode":"cash"}
        self.sql(identity()+f"SELECT public.correct_investment_movement('{main['id']}',{json_sql(correction)});")
        terms=json.loads(self.sql("SELECT fee_terms FROM public.investment_movements WHERE type='fee';").stdout)
        self.assertEqual(terms["reported"],3)
        self.assertEqual(terms["covered"],2)
        self.assertEqual(self.position()["cost_basis_usd"],1101)
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(),"899.00")

    def grouped_correction(self, main, positions, action="edit", fee_usd=None, transfer=None):
        linked_ids = json.loads(self.sql(f"SELECT to_json(public.investment_movement_dependency_ids('{main['id']}'));").stdout)
        linked = []
        for linked_id in linked_ids:
            row = json.loads(self.sql(f"SELECT row_to_json(m) FROM public.investment_movements m WHERE id='{linked_id}';").stdout)
            linked.append({"id": row["id"], "expectedUpdatedAt": row["updated_at"], "amountArs": row["amount_ars"], "amountUsd": fee_usd if fee_usd is not None and row["type"] == "fee" else row["amount_usd"], "quantityDelta": row["quantity_delta"], "counterQuantityDelta": row["counter_quantity_delta"], "costBasisRemovedArs": row["cost_basis_removed_ars"], "costBasisRemovedUsd": row["cost_basis_removed_usd"], "confirmed": True})
        correction = {"action": action, "expectedUpdatedAt": main["updated_at"], "confirmedPositions": True, "linkedMovements": linked, "positions": positions,
            "movement": {"date": main["movement_date"], "amountArs": main["amount_ars"], "amountUsd": main["amount_usd"], "quantityDelta": main["quantity_delta"], "counterQuantityDelta": main["counter_quantity_delta"], "costBasisRemovedArs": main["cost_basis_removed_ars"], "costBasisRemovedUsd": main["cost_basis_removed_usd"], "categoryId": main["category_id"], "notes": main["notes"]}}
        if transfer is not None:
            correction["transfer"] = transfer
        return correction

    def test_grouped_purchase_fee_correction_and_whole_operation_delete_are_audited(self):
        self.sql(identity() + self.adjusted_buy([{"mode": "cash", "currency": "USD", "amount": 2}]))
        main = json.loads(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE operation_component='principal';").stdout)
        self.assertIn("23514", self.sql(identity()+f"DELETE FROM public.investment_movements WHERE id='{main['id']}';", check=False).stderr)
        row = self.position()
        positions = [{"id": SOURCE, "expectedUpdatedAt": row["updated_at"], "quantity": 110, "costBasisArs": 0, "costBasisUsd": 1103, "status": "open"}]
        correction = self.grouped_correction(main, positions, fee_usd=-3)
        self.sql(identity()+f"SELECT public.correct_investment_movement('{main['id']}',{json_sql(correction)});")
        self.assertEqual(self.position()["cost_basis_usd"], 1103)
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(), "897.00")
        main = json.loads(self.sql(f"SELECT row_to_json(m) FROM public.investment_movements m WHERE id='{main['id']}';").stdout)
        row = self.position()
        positions = [{"id": SOURCE, "expectedUpdatedAt": row["updated_at"], "quantity": 100, "costBasisArs": 0, "costBasisUsd": 1000, "status": "open"}]
        correction = self.grouped_correction(main, positions, action="delete")
        self.sql(identity()+f"SELECT public.correct_investment_movement('{main['id']}',{json_sql(correction)});")
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_movements WHERE operation_id IS NOT NULL;").stdout.strip(), "0")
        self.assertEqual(self.position()["cost_basis_usd"], 1000)
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_history_corrections;").stdout.strip(), "2")

    def test_commission_paid_in_another_asset_uses_cent_conserving_basis_without_cash(self):
        self.sql(f"UPDATE public.assets SET account_id='{ACCOUNT}' WHERE id='{TARGET}';")
        self.sql(identity()+self.adjusted_buy([{"mode": "asset", "asset_id": TARGET, "quantity": 0.5, "currency": "USD", "amount": 7}]))
        self.assertEqual(self.position()["cost_basis_usd"], 1107)
        self.assertEqual(self.position(TARGET)["quantity"], 49.5)
        self.assertEqual(self.position(TARGET)["cost_basis_usd"], 495)
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(), "900.00")

    def test_deleting_a_credited_reward_family_reconciles_both_positions_and_cash(self):
        reward = {"account_id": ACCOUNT, "coin_id": "deletion-reward", "symbol": "BTC", "name": "Credited reward", "quantity": 0.00001, "currency": "USD", "amount": 1}
        row = self.position()
        asset = {"id": SOURCE, "expected_position_version": row["position_version"], "quantity": 90, "cost_basis_usd": 900, "updated_by": ACTOR}
        movement = {"account_id": ACCOUNT, "type": "expense", "amount_usd": -100, "quantity_delta": -10, "cost_basis_removed_usd": 100, "created_by": ACTOR}
        self.sql(identity() + rpc("apply_investment_operation", {"kind": "change", "date": "2026-11-04", "asset": asset, "movement": movement}, [], reward, [{"id": SOURCE, "expected_position_version": row["position_version"]}]))
        main = json.loads(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE operation_component='principal';").stdout)
        reward_row = json.loads(self.sql("SELECT row_to_json(a) FROM public.assets a WHERE coin_id='deletion-reward';").stdout)
        source = self.position()
        positions = [
            {"id": SOURCE, "expectedUpdatedAt": source["updated_at"], "quantity": 100, "costBasisArs": 0, "costBasisUsd": 1000, "status": "open"},
            {"id": reward_row["id"], "expectedUpdatedAt": reward_row["updated_at"], "quantity": 0, "costBasisArs": 0, "costBasisUsd": 0, "status": "closed"},
        ]
        correction = self.grouped_correction(main, positions, action="delete")
        self.sql(identity()+f"SELECT public.correct_investment_movement('{main['id']}',{json_sql(correction)});")
        self.assertEqual(self.position()["quantity"], 100)
        self.assertEqual(self.position()["cost_basis_usd"], 1000)
        self.assertEqual(self.position(reward_row["id"])["quantity"], 0)
        self.assertEqual(self.position(reward_row["id"])["status"], "closed")
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_movements WHERE operation_id IS NOT NULL;").stdout.strip(), "0")
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_history_corrections;").stdout.strip(), "1")
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(), "1000.00")

    def request(self, command, args, key=None, intent=None, actor=ACTOR):
        key = key or str(uuid.uuid4())
        intent = intent or {"actorId": actor, "action": command, "input": args}
        return key, intent, f"SELECT public.apply_investment_request('{key}',{json_sql(intent)},{literal(command)},{json_sql(args)});"

    def request_buy_args(self):
        row = self.position()
        return {"p_asset": {"id": SOURCE, "expected_position_version": row["position_version"], "quantity": row["quantity"] + 10, "cost_basis_usd": row["cost_basis_usd"] + 100, "updated_by": ACTOR},
            "p_movement": {"account_id": ACCOUNT, "type": "buy", "amount_usd": -100, "quantity_delta": 10, "created_by": ACTOR}}

    def test_lost_reply_retry_returns_receipt_before_stale_position_checks(self):
        key, intent, command = self.request("apply_asset_change", self.request_buy_args())
        first = self.sql(command, actor=ACTOR).stdout
        before = self.state()
        self.assertEqual(self.sql(command, actor=ACTOR).stdout, first)
        self.assertEqual(self.state(), before)
        lookup = self.sql(f"SELECT public.get_investment_request('{key}',{json_sql(intent)});", actor=ACTOR).stdout
        self.assertEqual(lookup, first)
        self.assertEqual(self.position()["quantity"], 110)
        self.assert_reconciled()

    def test_concurrent_identical_requests_commit_once_instead_of_returning_a_conflict(self):
        _, _, command = self.request("apply_asset_change", self.request_buy_args())
        self.race(command, command, expect_rejection=False)
        self.assertEqual(self.position()["quantity"], 110)
        self.assertEqual(self.position()["cost_basis_usd"], 1100)
        self.assert_reconciled()

    def test_retry_uses_original_intent_even_if_server_recalculated_a_new_position(self):
        key, intent, command = self.request("apply_asset_change", self.request_buy_args())
        first = self.sql(command, actor=ACTOR).stdout
        _, _, retry = self.request("apply_asset_change", self.request_buy_args(), key, intent)
        self.assertEqual(self.sql(retry, actor=ACTOR).stdout, first)
        self.assertEqual(self.position()["quantity"], 110)

    def test_changed_intent_or_command_cannot_reuse_a_committed_request(self):
        key, intent, command = self.request("apply_asset_change", self.request_buy_args())
        self.sql(command, actor=ACTOR)
        before = self.state()
        changed = {**intent, "input": {"amount": 200}}
        _, _, command = self.request("apply_asset_change", self.request_buy_args(), key, changed)
        self.assertIn("23514", self.sql(command, actor=ACTOR, check=False).stderr)
        _, _, command = self.request("cash", {}, key, intent)
        self.assertIn("23514", self.sql(command, actor=ACTOR, check=False).stderr)
        self.assertEqual(self.state(), before)

    def test_failed_write_rolls_back_receipt_and_can_retry_with_the_same_identity(self):
        args = self.request_buy_args()
        args["p_movement"]["amount_usd"] = -1001
        key, intent, command = self.request("apply_asset_change", args)
        before = self.state()
        self.assertNotEqual(self.sql(command, actor=ACTOR, check=False).returncode, 0)
        self.assertEqual(self.state(), before)
        self.assertEqual(self.sql(f"SELECT count(*) FROM home_intelligence_private.investment_request_receipts WHERE request_id='{key}';").stdout.strip(), "0")
        self.sql(f"UPDATE public.investment_movements SET amount_usd=3000 WHERE account_id='{ACCOUNT}' AND type='opening';")
        self.sql(command, actor=ACTOR)
        self.assertEqual(self.position()["quantity"], 110)

    def test_cancellation_prevents_a_delayed_request_from_ever_committing(self):
        key, intent, command = self.request("apply_asset_change", self.request_buy_args())
        self.sql(f"SELECT public.cancel_investment_request('{key}',{json_sql(intent)});", actor=ACTOR)
        before = self.state()
        result = json.loads(self.sql(command, actor=ACTOR).stdout)
        self.assertTrue(result["reply"]["canceled"])
        self.assertEqual(self.state(), before)

    def test_cancel_waits_for_an_inflight_commit_and_returns_its_original_outcome(self):
        key, intent, command = self.request("apply_asset_change", self.request_buy_args())
        cancel = f"SELECT public.cancel_investment_request('{key}',{json_sql(intent)});"
        self.race(command, cancel, expect_rejection=False)
        reply = json.loads(self.sql(cancel, actor=ACTOR).stdout)
        self.assertTrue(reply["success"])
        self.assertNotIn("canceled", reply)
        self.assertEqual(self.position()["quantity"], 110)

    def test_request_receipts_are_private_actor_bound_and_reject_viewers(self):
        key, intent, command = self.request("apply_asset_change", self.request_buy_args())
        self.sql(command, actor=ACTOR)
        for user in [MEMBER, VIEWER]:
            self.assertNotEqual(self.sql(f"SELECT public.get_investment_request('{key}',{json_sql(intent)});", actor=user, check=False).returncode, 0)
        self.assertNotEqual(self.sql(identity()+"SELECT * FROM home_intelligence_private.investment_request_receipts;", check=False).returncode, 0)
        self.assertNotEqual(self.sql(identity(role="anon")+command, check=False).returncode, 0)

    def test_different_request_ids_record_intentionally_repeated_operations(self):
        _, _, command = self.request("apply_asset_change", self.request_buy_args())
        self.sql(command, actor=ACTOR)
        _, _, command = self.request("apply_asset_change", self.request_buy_args())
        self.sql(command, actor=ACTOR)
        self.assertEqual(self.position()["quantity"], 120)
        self.assert_reconciled()

    def test_cartera_and_opening_cash_retry_share_one_atomic_result(self):
        args = {"name": "Retry cartera", "currency": "USD", "color": "#000000", "notes": None, "date": "2026-11-04", "amountArs": 100, "amountUsd": 200}
        _, _, command = self.request("create_cartera", args)
        first = self.sql(command, actor=ACTOR).stdout
        self.assertEqual(self.sql(command, actor=ACTOR).stdout, first)
        self.assertEqual(self.sql("SELECT count(*) FROM public.accounts WHERE name='Retry cartera';").stdout.strip(), "1")
        self.assertEqual(self.sql("SELECT amount_usd FROM public.investment_movements WHERE account_id=(SELECT id FROM public.accounts WHERE name='Retry cartera');").stdout.strip(), "200.00")

    def test_fee_and_reward_family_are_not_reapplied_after_a_lost_response(self):
        args = self.request_buy_args()
        args["p_asset"].update(quantity=90, cost_basis_usd=900)
        args["p_movement"].update(type="expense", quantity_delta=-10, cost_basis_removed_usd=100)
        operation = {"kind": "change", "date": "2026-11-04", "asset": args["p_asset"], "movement": args["p_movement"]}
        payload = {"p_operation": operation, "p_fees": [{"mode": "cash", "currency": "USD", "amount": 2}],
            "p_cashback": {"account_id": ACCOUNT, "coin_id": "retry-reward", "symbol": "BTC", "name": "Reward", "quantity": 0.00001, "currency": "USD", "amount": 1},
            "p_positions": [{"id": SOURCE, "expected_position_version": self.position()["position_version"]}]}
        _, _, command = self.request("apply_investment_operation", payload)
        first = self.sql(command, actor=ACTOR).stdout
        before = self.state()
        self.assertEqual(self.sql(command, actor=ACTOR).stdout, first)
        self.assertEqual(self.state(), before)
        self.assertEqual(self.position()["quantity"], 90)
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_movements WHERE operation_component='cashback';").stdout.strip(), "1")
        self.assertEqual(self.sql("SELECT quantity FROM public.assets WHERE coin_id='retry-reward';").stdout.strip(), "0.00001000")

    def test_dual_open_and_settlement_replays_do_not_lock_or_credit_twice(self):
        row = self.position()
        args = {"p_source": {"id": SOURCE, "expected_position_version": row["position_version"]}, "p_contract": {"account_id": ACCOUNT, "direction": "sell_high", "principal_quantity": 10,
            "principal_cost_basis_usd": 100, "strike_price": 20, "apy": 10, "settlement_date": "2026-12-01"}}
        _, _, command = self.request("apply_dual_investment_open", args)
        original = json.loads(self.sql(command, actor=ACTOR).stdout)
        self.assertEqual(json.loads(self.sql(command, actor=ACTOR).stdout), original)
        contract = original["result"]
        settlement = {"p_settlement": {"id": contract, "exercised": False, "settled_asset": {"id": SOURCE, "account_id": ACCOUNT}, "settled_quantity": 11, "settled_at": "2026-11-04"}, "p_next": None}
        _, _, command = self.request("apply_dual_investment_settle", settlement)
        self.sql(command, actor=ACTOR)
        before = self.state()
        self.sql(command, actor=ACTOR)
        self.assertEqual(self.state(), before)
        self.assertEqual(self.position()["quantity"], 101)

    def test_withdrawal_transfer_fee_is_atomic_and_correction_cannot_orphan_it(self):
        transaction = {"account_id": ACCOUNT, "destination_account_id": DESTINATION, "category_id": "00000000-0000-0000-0000-000000000012", "transaction_type": "transfer", "amount_usd_oficial": 100, "created_by": ACTOR}
        operation = {"kind": "transfer", "account_id": ACCOUNT, "date": "2026-11-04", "transaction": transaction}
        self.sql(identity()+rpc("apply_investment_operation",operation,[{"mode": "cash", "currency": "USD", "amount": 2}],None,[]))
        main = json.loads(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE type='fee';").stdout)
        tx = json.loads(self.sql("SELECT row_to_json(t) FROM public.transactions t WHERE operation_id IS NOT NULL;").stdout)
        self.assertIn("23514",self.sql(identity()+f"DELETE FROM public.transactions WHERE id='{tx['id']}';",check=False).stderr)
        transfer = {"id": tx["id"], "expectedUpdatedAt": tx["updated_at"], "amount": 110, "currency": "USD", "notes": "reviewed withdrawal"}
        correction = self.grouped_correction(main, [], transfer=transfer)
        correction["movement"]["amountUsd"] = -3
        self.sql(identity()+f"SELECT public.correct_investment_movement('{main['id']}',{json_sql(correction)});")
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(), "887.00")
        main = json.loads(self.sql(f"SELECT row_to_json(m) FROM public.investment_movements m WHERE id='{main['id']}';").stdout)
        tx = json.loads(self.sql(f"SELECT row_to_json(t) FROM public.transactions t WHERE id='{tx['id']}';").stdout)
        transfer["expectedUpdatedAt"] = tx["updated_at"]
        correction = self.grouped_correction(main, [], action="delete", transfer=transfer)
        self.sql(identity()+f"SELECT public.correct_investment_movement('{main['id']}',{json_sql(correction)});")
        self.assertEqual(self.sql("SELECT count(*) FROM public.transactions;").stdout.strip(), "0")
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_movements WHERE type='fee';").stdout.strip(), "0")
        self.assertEqual(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{ACCOUNT}');").stdout.strip(), "1000.00")

    def position(self, asset=SOURCE):
        return json.loads(self.sql(f"SELECT row_to_json(a) FROM public.assets a WHERE id='{asset}';").stdout)

    def state(self):
        return self.sql("SELECT jsonb_build_object('assets',(SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM public.assets a),'movements',(SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM public.investment_movements m),'contracts',(SELECT jsonb_agg(to_jsonb(d) ORDER BY id) FROM public.dual_investments d));").stdout

    def change(self, kind="sell", asset=SOURCE, quantity=30, stale=None):
        row = stale or self.position(asset)
        sign = 1 if kind in ("buy", "income") else -1
        basis = row["cost_basis_usd"]
        removed = basis * quantity / row["quantity"] if sign < 0 else 0
        payload = {"id": asset, "expected_position_version": row["position_version"], "quantity": row["quantity"] + sign * quantity, "updated_by": ACTOR}
        if kind != "income":
            payload["cost_basis_usd"] = basis + quantity * 10 if kind == "buy" else basis - removed
        movement = {"account_id": row["account_id"], "type": kind, "amount_usd": -quantity * 10 if kind in ("buy", "expense") else quantity * 10, "quantity_delta": sign * quantity, "created_by": ACTOR}
        if sign < 0:
            movement["cost_basis_removed_usd"] = removed
        return rpc("apply_asset_change", payload, movement)

    def transfer(self, kind="move", source=SOURCE, target=TARGET, quantity=20, received=18):
        a, b = self.position(source), self.position(target)
        cost = a["cost_basis_usd"] * quantity / a["quantity"]
        arrived = cost * received / quantity if kind == "move" else cost
        left = {"id": source, "account_id": a["account_id"], "expected_position_version": a["position_version"], "quantity": a["quantity"] - quantity, "cost_basis_ars": 0, "cost_basis_usd": a["cost_basis_usd"] - cost, "updated_by": ACTOR}
        right = {"id": target, "account_id": b["account_id"], "expected_position_version": b["position_version"], "quantity": b["quantity"] + received, "cost_basis_usd": b["cost_basis_usd"] + arrived, "updated_by": ACTOR}
        movement = {"created_by": ACTOR, "movement_date": "2026-11-03", "account_id": a["account_id"], "quantity_from": quantity, "quantity_to": received, "quantity_delta": -quantity, "counter_quantity_delta": received}
        return rpc("apply_asset_" + kind, left, right, movement)

    def dual_open(self, stale=None):
        row = stale or self.position()
        return rpc("apply_dual_investment_open", {"id": SOURCE, "expected_position_version": row["position_version"]}, {"account_id": ACCOUNT, "direction": "sell_high", "principal_quantity": 10, "principal_cost_basis_usd": row["cost_basis_usd"] * 10 / row["quantity"], "strike_price": 20, "apy": 10, "settlement_date": "2026-12-01"})

    def race(self, winner, stale, expect_rejection=True, allow_valuation_abort=False):
        """Overlap real transactions; accept only the explicitly requested fast abort."""
        blocker = subprocess.Popen(self.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8")
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
            try:
                blocker_name = "hi_blocker_" + self.token
                blocker.stdin.write(identity(application=blocker_name) + "BEGIN;" + winner + "SELECT 'ready';\n")
                blocker.stdin.flush()
                while True:
                    line = blocker.stdout.readline()
                    if line.strip() == "ready":
                        break
                    if not line:
                        self.fail(blocker.stderr.read())
                waiter_name = "hi_waiter_" + self.token
                future = executor.submit(subprocess.run, self.command(), input=identity(application=waiter_name) + "BEGIN;" + stale + "COMMIT;", text=True, encoding="utf-8", capture_output=True, timeout=20)
                deadline = time.monotonic() + 6
                blocked = False
                while time.monotonic() < deadline and not future.done():
                    blocked = self.sql(f"SELECT EXISTS(SELECT FROM pg_stat_activity w JOIN pg_stat_activity b ON b.pid=ANY(pg_blocking_pids(w.pid)) WHERE w.application_name='{waiter_name}' AND w.wait_event_type='Lock' AND b.application_name='{blocker_name}');").stdout.strip() == "t"
                    if blocked:
                        break
                    time.sleep(0.05)
                if not blocked:
                    self.assertTrue(future.done(), "Second database connection neither waited nor finished")
                    early = future.result()
                    self.assertTrue(allow_valuation_abort and expect_rejection, early.stderr)
                    self.assertNotEqual(early.returncode, 0, early.stdout)
                    self.assertIn("ERROR:  40001: investment valuation contention; retry the entire transaction with a fresh valuation", early.stderr)
                blocker.stdin.write("COMMIT;\n\\q\n")
                blocker.stdin.flush()
                blocker.wait(timeout=10)
                self.assertEqual(blocker.returncode, 0, blocker.stderr.read())
                rejected = future.result(timeout=15)
                if expect_rejection:
                    self.assertNotEqual(rejected.returncode, 0)
                    self.assertIn("40001", rejected.stderr)
                else:
                    self.assertEqual(rejected.returncode, 0, rejected.stderr)
            finally:
                if blocker.poll() is None:
                    blocker.stdin.close()
                    blocker.terminate()
                    blocker.wait(timeout=5)
                blocker.stdout.close()
                blocker.stderr.close()
                if not blocker.stdin.closed:
                    blocker.stdin.close()

    def assert_reconciled(self):
        mismatch = self.sql("""
          SELECT count(*) FROM public.assets a WHERE a.quantity IS DISTINCT FROM (
            SELECT coalesce(sum(CASE WHEN m.asset_id=a.id THEN m.quantity_delta ELSE 0 END),0)
              + coalesce(sum(CASE WHEN m.counter_asset_id=a.id THEN m.counter_quantity_delta ELSE 0 END),0)
            FROM public.investment_movements m WHERE (m.asset_id=a.id OR m.counter_asset_id=a.id)
              -- Cancellation restores units while retaining the original lock history.
              AND NOT (m.type='dual_lock' AND EXISTS (
                SELECT FROM public.dual_investments d WHERE d.id=m.dual_investment_id AND d.status='cancelled')));
        """).stdout.strip()
        self.assertEqual(mismatch, "0", "Position quantities disagree with movement history")

    def test_overlapping_sales_reject_then_fresh_retry_reconciles(self):
        stale = self.change()
        self.race(stale, stale)
        self.assertEqual(self.position()["quantity"], 70)
        self.assertEqual(self.position()["cost_basis_usd"], 700)
        self.sql(self.change(), actor=ACTOR)
        self.assertEqual(self.position()["quantity"], 40)
        self.assertEqual(self.position()["cost_basis_usd"], 400)
        self.assert_reconciled()

    def test_buy_expense_and_income_cannot_overwrite_a_sale(self):
        for kind in ("buy", "expense", "income"):
            with self.subTest(kind=kind):
                self.setUp()
                self.race(self.change(), self.change(kind, quantity=10))
                self.assertEqual(self.position()["quantity"], 70)
                self.sql(self.change(kind, quantity=10), actor=ACTOR)
                self.assert_reconciled()
                self.assertEqual(self.sql(f"SELECT sum(amount_usd) FROM public.investment_movements WHERE account_id='{ACCOUNT}' AND NOT(type IN ('income','expense') AND asset_id IS NOT NULL);").stdout.strip(), "1200.00" if kind == "buy" else "1300.00")

    def test_cross_currency_additions_preserve_both_basis_and_cash_buckets(self):
        self.sql(f"UPDATE public.investment_movements SET amount_ars=50000 WHERE account_id='{ACCOUNT}' AND type='opening';")
        def ars_buy():
            row = self.position()
            return rpc("apply_asset_change", {"id": SOURCE, "expected_position_version": row["position_version"], "quantity": row["quantity"] + 10, "cost_basis_ars": row["cost_basis_ars"] + 15000, "cost_basis_usd": row["cost_basis_usd"], "updated_by": ACTOR}, {"account_id": ACCOUNT, "type": "buy", "quantity_delta": 10, "amount_ars": -15000, "created_by": ACTOR})
        stale = ars_buy()
        self.race(self.change("buy", quantity=10), stale)
        self.sql(ars_buy(), actor=ACTOR)
        row = self.position()
        self.assertEqual((row["quantity"], row["cost_basis_ars"], row["cost_basis_usd"]), (120, 15000, 1100))
        cash = json.loads(self.sql(f"SELECT json_build_array(sum(amount_ars),sum(amount_usd)) FROM public.investment_movements WHERE account_id='{ACCOUNT}';").stdout)
        self.assertEqual(cash, [35000, 900])
        self.assert_reconciled()

    def test_moves_and_swaps_guard_both_positions_and_rollback_history(self):
        for kind in ("move", "swap"):
            for changed in (SOURCE, TARGET):
                with self.subTest(kind=kind, changed=changed):
                    self.setUp()
                    if kind == "swap":
                        self.sql(f"UPDATE public.assets SET account_id='{ACCOUNT}' WHERE id='{TARGET}'; UPDATE public.investment_movements SET account_id='{ACCOUNT}' WHERE asset_id='{TARGET}';")
                    transfer = self.transfer(kind, received=18 if kind == "move" else 40)
                    self.race(self.change("income", asset=changed, quantity=5), transfer)
                    self.assertEqual(self.sql("SELECT count(*) FROM public.investment_movements WHERE type IN ('move','swap');").stdout.strip(), "0")
                    self.sql(self.transfer(kind, received=18 if kind == "move" else 40), actor=ACTOR)
                    self.assert_reconciled()
                    basis = float(self.sql("SELECT sum(cost_basis_usd) FROM public.assets;").stdout)
                    expected = 1500 - (1000 * 20 / 105 * 0.1 if changed == SOURCE else 20) if kind == "move" else 1500
                    self.assertAlmostEqual(basis, expected, places=2)

    def test_reverse_moves_use_a_consistent_lock_order(self):
        first = self.transfer(received=20)
        reverse = self.transfer(source=TARGET, target=SOURCE, quantity=10, received=10)
        self.race(first, reverse)
        self.assert_reconciled()

    def test_dual_open_rejects_stale_basis_and_fresh_retry_preserves_exposure(self):
        stale = self.dual_open()
        self.race(self.change("buy", quantity=10), stale)
        self.assertEqual(self.sql("SELECT count(*) FROM public.dual_investments;").stdout.strip(), "0")
        self.sql(self.dual_open(), actor=ACTOR)
        self.assert_reconciled()
        self.assertEqual(self.sql(f"SELECT a.cost_basis_usd + d.principal_cost_basis_usd FROM public.assets a JOIN public.dual_investments d ON d.source_asset_id=a.id WHERE a.id='{SOURCE}';").stdout.strip(), "1100.00")

    def test_demo_reset_requires_a_fresh_baseline_and_preserves_other_tables(self):
        # Exercise the shipped restore functions without installing their cron job.
        reset_script = (ROOT / "supabase/demo/04-baseline-reset.sql").read_text(encoding="utf-8")
        self.sql(reset_script.split("-- Hourly, replacing", 1)[0])
        self.sql("CREATE TABLE public.blog_reconciliation_probe(id int PRIMARY KEY, value text); INSERT INTO public.blog_reconciliation_probe VALUES (1,'preserved'); SELECT demo.capture_baseline();")
        self.sql("UPDATE demo.baseline_meta SET columns=array_remove(columns,'position_version') WHERE table_name='assets'; UPDATE demo.baseline SET row_data=row_data-'position_version' WHERE table_name='assets';")
        before = self.state()
        rejected = self.sql("SELECT demo.reset_demo_data();", check=False)
        self.assertIn("schema drift", rejected.stderr)
        self.assertEqual(self.state(), before)
        self.sql("SELECT demo.capture_baseline();")
        self.sql(self.change(), actor=ACTOR)
        self.sql("SELECT demo.reset_demo_data();")
        self.assertEqual(self.sql("SELECT count(*) FROM demo.baseline_drift() WHERE NOT matches;").stdout.strip(), "0")
        self.assertEqual(self.sql("SELECT value FROM public.blog_reconciliation_probe;").stdout.strip(), "preserved")
        self.assertEqual(self.position()["position_version"], 0)
        self.sql(self.change(), actor=ACTOR)
        self.assertEqual(self.position()["position_version"], 1)
        self.assert_reconciled()

    def test_settlement_and_cancel_invalidate_older_position_reads(self):
        for mode in ("cancel", "settle", "compound"):
            with self.subTest(mode=mode):
                self.setUp()
                contract = self.sql(self.dual_open(), actor=ACTOR).stdout.strip()
                stale = self.change()
                next_cycle = {"strike_price": 20, "apy": 10, "settlement_date": "2027-01-01"} if mode == "compound" else None
                winning = rpc("apply_dual_investment_settle", {"id": contract, "settled_asset": {"id": SOURCE, "account_id": ACCOUNT}, "settled_quantity": 11, "exercised": False}, next_cycle) if mode != "cancel" else rpc("apply_dual_investment_cancel", {"id": contract})
                self.race(winning, stale)
                self.assertEqual(self.position()["quantity"], {"cancel": 100, "settle": 101, "compound": 90}[mode])
                self.assertEqual(self.position()["cost_basis_usd"], 900 if mode == "compound" else 1000)
                self.assert_reconciled()

    def test_downstream_failure_rolls_back_source_revision_basis_and_history(self):
        before = self.state()
        left = {"id": SOURCE, "account_id": ACCOUNT, "expected_position_version": 0, "quantity": 80, "cost_basis_ars": 0, "cost_basis_usd": 800, "updated_by": ACTOR}
        invalid_target = {"account_id": ACCOUNT, "type": "invalid", "name": "Invalid target", "quantity": 10, "created_by": ACTOR}
        result = self.sql(rpc("apply_asset_swap", left, invalid_target, {"created_by": ACTOR}), actor=ACTOR, check=False)
        self.assertIn("23514", result.stderr)
        self.assertEqual(self.state(), before)

    def test_history_correction_invalidates_a_pending_position_write(self):
        self.sql(self.change(), actor=ACTOR)
        row = self.position()
        movement = json.loads(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE type='sell';").stdout)
        correction = {
            "action": "edit", "expectedUpdatedAt": movement["updated_at"], "confirmedPositions": True,
            "linkedMovements": [],
            "positions": [{"id": SOURCE, "expectedUpdatedAt": row["updated_at"], "quantity": 80, "costBasisArs": 0, "costBasisUsd": 800, "status": "open"}],
            "movement": {"date": "2026-11-03", "amountArs": 0, "amountUsd": 200, "quantityDelta": -20, "costBasisRemovedArs": 0, "costBasisRemovedUsd": 200},
        }
        winning = f"SELECT public.correct_investment_movement('{movement['id']}'::uuid,{json_sql(correction)});"
        self.race(winning, self.change(quantity=10))
        self.assertEqual(self.position()["quantity"], 80)
        self.assertEqual(self.position()["cost_basis_usd"], 800)
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_history_corrections;").stdout.strip(), "1")
        self.assert_reconciled()

    def test_missing_version_and_same_position_transfer_fail_without_mutation(self):
        before = self.state()
        invalid = rpc("apply_asset_change", {"id": SOURCE, "quantity": 1, "updated_by": ACTOR}, None)
        self.assertIn("40001", self.sql(invalid, actor=ACTOR, check=False).stderr)
        self.assertIn("23514", self.sql(self.transfer(source=SOURCE, target=SOURCE), actor=ACTOR, check=False).stderr)
        self.assertEqual(self.state(), before)

    def test_permissions_and_private_helpers_remain_restricted(self):
        before = self.state()
        for actor in (MEMBER, VIEWER):
            self.assertIn("42501", self.sql(self.change(), actor=actor, check=False).stderr)
        self.assertEqual(self.state(), before)
        self.assertEqual(self.sql("SELECT has_function_privilege('authenticated','home_intelligence_private.lock_position_versions(jsonb)','EXECUTE');").stdout.strip(), "f")
        for signature in ("apply_asset_change(jsonb,jsonb)", "apply_asset_move(jsonb,jsonb,jsonb)", "apply_asset_swap(jsonb,jsonb,jsonb)", "apply_dual_investment_open(jsonb,jsonb)"):
            self.assertEqual(self.sql(f"SELECT has_function_privilege('anon','public.{signature}','EXECUTE');").stdout.strip(), "f")

    def test_member_own_grants_allow_a_write_and_request_or_block_prevent_it(self):
        self.sql(f"UPDATE public.accounts SET created_by='{MEMBER}' WHERE id='{ACCOUNT}'; UPDATE public.assets SET created_by='{MEMBER}' WHERE id='{SOURCE}'; INSERT INTO public.member_permissions(user_id,resource_type,edit_mode) VALUES ('{MEMBER}','asset','allow');")
        self.sql(self.change().replace(ACTOR, MEMBER), actor=MEMBER)
        self.assertEqual(self.position()["quantity"], 70)
        self.assert_reconciled()
        before = self.state()
        for mode in ("request", "block"):
            self.sql(f"UPDATE public.member_permissions SET edit_mode='{mode}' WHERE user_id='{MEMBER}' AND resource_type='asset';")
            result = self.sql(self.change().replace(ACTOR, MEMBER), actor=MEMBER, check=False)
            self.assertIn("42501", result.stderr)
            self.assertEqual(self.state(), before)

    def test_revisions_advance_within_one_transaction_and_ignore_supplied_revision(self):
        self.sql(f"BEGIN; UPDATE public.assets SET position_version=-100 WHERE id='{SOURCE}'; UPDATE public.assets SET notes='valuation edit' WHERE id='{SOURCE}'; COMMIT;", actor=ACTOR)
        self.assertEqual(self.position()["position_version"], 2)

    def cash(self, account=ACCOUNT):
        return json.loads(self.sql(f"SELECT row_to_json(c) FROM home_intelligence_private.investment_cash_balance('{account}') c;").stdout)

    def cash_movement(self, usd, ars=0, account=ACCOUNT, kind=None):
        kind = kind or ("income" if usd >= 0 and ars >= 0 else "expense")
        return f"INSERT INTO public.investment_movements(account_id,type,amount_usd,amount_ars,created_by) VALUES ('{account}','{kind}',{usd},{ars},'{ACTOR}');"

    def cash_transfer(self, amount=700, source=ACCOUNT, target=DESTINATION, projected=False):
        return f"INSERT INTO public.transactions(category_id,description,transaction_type,amount_ars,amount_usd_oficial,transaction_date,month,year,account_id,destination_account_id,created_by,updated_by,is_projected) VALUES ('00000000-0000-0000-0000-000000000012','Test cash transfer','transfer',0,{amount},'2026-11-03',11,2026,'{source}','{target}','{ACTOR}','{ACTOR}',{'true' if projected else 'false'});"

    @contextmanager
    def cash_layer_without_valuation_trigger(self, positions=False):
        # Disable only conflicting 0600 statement triggers in the disposable DB.
        tables = ["investment_movements"] + (["assets"] if positions else [])
        for table in tables:
            self.sql(f"ALTER TABLE public.{table} DISABLE TRIGGER valuation_revision;")
        try:
            yield
        finally:
            for table in tables:
                self.sql(f"ALTER TABLE public.{table} ENABLE TRIGGER valuation_revision;")
                self.assertEqual(self.sql(f"SELECT tgenabled FROM pg_trigger WHERE tgrelid='public.{table}'::regclass AND tgname='valuation_revision';").stdout.strip(), "O")

    def test_cash_guard_serializes_purchases_of_different_positions(self):
        for valuation_enabled in (True, False):
            with self.subTest(valuation_enabled=valuation_enabled):
                self.setUp()
                self.sql(f"UPDATE public.investment_movements SET amount_usd=2500 WHERE account_id='{ACCOUNT}' AND type='opening'; UPDATE public.assets SET account_id='{ACCOUNT}' WHERE id='{TARGET}'; UPDATE public.investment_movements SET account_id='{ACCOUNT}' WHERE asset_id='{TARGET}';")
                before_target = self.position(TARGET)
                winner, stale = self.change("buy", quantity=70), self.change("buy", asset=TARGET, quantity=70)
                if valuation_enabled:
                    self.race(winner, stale, allow_valuation_abort=True)
                else:
                    with self.cash_layer_without_valuation_trigger(positions=True):
                        self.race(winner, stale)
                self.assertEqual(self.cash()["usd"], 300)
                self.assertEqual(self.position(TARGET), before_target)
                self.assert_reconciled()

    def test_cash_guard_covers_expenses_conversion_and_transfers(self):
        for second in (self.cash_movement(-700), self.cash_movement(-700, 1000000, kind="conversion"), self.cash_transfer()):
            for valuation_enabled in (True, False):
                with self.subTest(second=second, valuation_enabled=valuation_enabled):
                    self.setUp()
                    if valuation_enabled:
                        self.race(self.cash_movement(-700), second, allow_valuation_abort=True)
                    else:
                        with self.cash_layer_without_valuation_trigger():
                            self.race(self.cash_movement(-700), second)
                    self.assertEqual(self.cash(), {"ars": 0, "usd": 300})
                    self.assertEqual(self.cash(DESTINATION)["usd"], 1500)
                    self.assertEqual(self.sql("SELECT count(*) FROM public.transactions;").stdout.strip(), "0")
                    self.assertEqual(self.sql("SELECT count(*) FROM public.investment_movements WHERE type IN ('expense','conversion');").stdout.strip(), "1")
                    self.assert_reconciled()

    def test_opposite_cash_transfers_serialize_and_both_can_commit(self):
        self.race(self.cash_transfer(200), self.cash_transfer(100, source=DESTINATION, target=ACCOUNT), expect_rejection=False)
        self.assertEqual(self.cash()["usd"], 900)
        self.assertEqual(self.cash(DESTINATION)["usd"], 1600)

    def test_cash_guard_validates_final_transaction_not_intermediate_debt(self):
        self.sql("BEGIN;" + self.cash_movement(-1500) + self.cash_movement(1000) + "COMMIT;", actor=ACTOR)
        self.assertEqual(self.cash()["usd"], 500)
        self.assertEqual(self.sql("SELECT count(*) FROM home_intelligence_private.investment_cash_checks;").stdout.strip(), "0")

    def test_legacy_negative_cash_can_recover_but_not_worsen(self):
        # Stand in for negative balances present before this migration.
        self.sql(f"BEGIN; ALTER TABLE public.investment_movements DISABLE TRIGGER USER; UPDATE public.investment_movements SET amount_usd=500 WHERE account_id='{ACCOUNT}' AND type='opening'; ALTER TABLE public.investment_movements ENABLE TRIGGER USER; COMMIT;")
        self.sql(self.cash_movement(100), actor=ACTOR)
        self.assertEqual(self.cash()["usd"], -400)
        before = self.state()
        self.assertIn("40001", self.sql(self.cash_movement(-50), actor=ACTOR, check=False).stderr)
        self.assertEqual(self.state(), before)
        self.sql("BEGIN;" + self.cash_movement(-100) + self.cash_movement(200) + "COMMIT;", actor=ACTOR)
        self.assertEqual(self.cash()["usd"], -300)

    def test_cash_guard_ignores_projections_and_keeps_self_transfer_rejection(self):
        self.sql(self.cash_transfer(2000, projected=True), actor=ACTOR)
        self.assertEqual(self.cash()["usd"], 1000)
        self.assertIn("40001", self.sql("UPDATE public.transactions SET is_projected=false;", actor=ACTOR, check=False).stderr)
        self.assertIn("23514", self.sql(self.cash_transfer(100000, target=ACCOUNT), actor=ACTOR, check=False).stderr)
        self.assertEqual(self.cash()["usd"], 1000)

    def test_cash_guard_covers_amendment_deletion_and_account_changes(self):
        self.sql(self.cash_movement(100), actor=ACTOR)
        self.sql(self.cash_movement(-1050), actor=ACTOR)
        self.sql(self.cash_movement(-1000, account=DESTINATION), actor=ACTOR)
        before = self.state()
        for statement in ("DELETE FROM public.investment_movements WHERE type='income';", "UPDATE public.investment_movements SET amount_usd=-1150 WHERE type='expense' AND amount_usd=-1050;", f"UPDATE public.investment_movements SET account_id='{DESTINATION}' WHERE type='expense' AND amount_usd=-1050;"):
            self.assertIn("40001", self.sql(statement, actor=ACTOR, check=False).stderr)
            self.assertEqual(self.state(), before)
        self.assertEqual(self.sql("SELECT count(*) FROM home_intelligence_private.investment_cash_checks;").stdout.strip(), "0")

    def test_cash_guard_keeps_ars_and_usd_independent(self):
        self.sql(self.cash_movement(0, 100), actor=ACTOR)
        self.sql(self.cash_movement(-10), actor=ACTOR)
        self.assertIn("40001", self.sql(self.cash_movement(0, -101), actor=ACTOR, check=False).stderr)
        self.assertEqual(self.cash(), {"ars": 100, "usd": 990})

    def tracking_snapshot(self, actor=ACTOR):
        return json.loads(self.sql(f"SELECT home_intelligence_private.crypto_tracking_snapshot('{actor}');").stdout)

    def test_tracking_additions_merge_concurrently_without_dropping_coins(self):
        first = "SELECT public.add_tracked_crypto('coin-a','A','Coin A');"
        second = "SELECT public.add_tracked_crypto('coin-b','B','Coin B');"
        self.race(first, second, expect_rejection=False)
        snapshot = self.tracking_snapshot()
        self.assertIn("coin-a", snapshot["tracked_cryptos"].split(","))
        self.assertIn("coin-b", snapshot["tracked_cryptos"].split(","))
        self.assertEqual({coin["id"] for coin in json.loads(snapshot["custom_cryptos"])}, {"coin-a", "coin-b"})

    def test_stale_settings_replace_cannot_erase_a_concurrent_addition(self):
        old = self.tracking_snapshot()
        entries = [{"key": "tracked_cryptos", "value": "bitcoin"}, {"key": "custom_cryptos", "value": "[]"}, {"key": "rates_refresh_interval", "value": "99"}]
        self.race("SELECT public.add_tracked_crypto('coin-a','A','Coin A');", rpc("save_crypto_tracking", entries, old))
        self.assertIn("coin-a", self.tracking_snapshot()["tracked_cryptos"])
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.user_settings WHERE user_id='{ACTOR}' AND key='rates_refresh_interval';").stdout.strip(), "0")
        self.sql(rpc("save_crypto_tracking", entries, self.tracking_snapshot()), actor=ACTOR)
        self.assertEqual(self.tracking_snapshot()["tracked_cryptos"], "bitcoin")

    def test_tracking_append_sees_a_preceding_full_settings_save(self):
        entries = [{"key": "tracked_cryptos", "value": "coin-a"}, {"key": "custom_cryptos", "value": '[{"id":"coin-a","symbol":"A","name":"Coin A"}]'}]
        self.race(rpc("save_crypto_tracking", entries, self.tracking_snapshot()), "SELECT public.add_tracked_crypto('coin-b','B','Coin B');", expect_rejection=False)
        self.assertEqual(self.tracking_snapshot()["tracked_cryptos"], "coin-a,coin-b")

    def test_tracking_repairs_malformed_metadata_and_deduplicates_ids(self):
        self.sql(f"INSERT INTO public.user_settings(user_id,key,value) VALUES ('{ACTOR}','tracked_cryptos','coin-a,coin-a'),('{ACTOR}','custom_cryptos','not json');")
        self.sql("SELECT public.add_tracked_crypto('coin-a','A','Coin A');", actor=ACTOR)
        self.sql("SELECT public.add_tracked_crypto('coin-a','A','Coin A');", actor=ACTOR)
        snapshot = self.tracking_snapshot()
        self.assertEqual(snapshot["tracked_cryptos"], "coin-a")
        self.assertEqual(json.loads(snapshot["custom_cryptos"]), [{"id": "coin-a", "symbol": "A", "name": "Coin A"}])

    def test_tracking_policies_keep_reads_and_other_preferences_available(self):
        self.sql("SELECT public.add_tracked_crypto('coin-a','A','Coin A');", actor=MEMBER)
        self.assertEqual(self.sql("SELECT value FROM public.user_settings WHERE key='tracked_cryptos';", actor=ACTOR).stdout.strip(), "")
        self.assertIn("coin-a", self.sql("SELECT value FROM public.user_settings WHERE key='tracked_cryptos';", actor=MEMBER).stdout)
        forbidden = f"INSERT INTO public.user_settings(user_id,key,value) VALUES ('{MEMBER}','tracked_cryptos','erase');"
        self.assertIn("42501", self.sql(forbidden, actor=MEMBER, check=False).stderr)
        self.sql(f"INSERT INTO public.user_settings(user_id,key,value) VALUES ('{MEMBER}','theme','dark');", actor=MEMBER)
        self.assertIn("42501", self.sql("SELECT public.add_tracked_crypto('coin-a','A','Coin A');", actor=VIEWER, check=False).stderr)
        entries = [{"key": "tracked_cryptos", "value": "bitcoin"}, {"key": "custom_cryptos", "value": "[]"}]
        self.sql(rpc("save_crypto_tracking", entries, self.tracking_snapshot(VIEWER)), actor=VIEWER)
        self.assertEqual(self.tracking_snapshot(VIEWER)["tracked_cryptos"], "bitcoin")

    def test_tracking_snapshot_respects_explicit_null_personal_overrides(self):
        self.sql(f"INSERT INTO public.settings(key,value) VALUES ('tracked_cryptos','ethereum'),('custom_cryptos','[]') ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value; INSERT INTO public.user_settings(user_id,key,value) VALUES ('{ACTOR}','tracked_cryptos',null),('{ACTOR}','custom_cryptos',null);")
        expected = {"tracked_cryptos": None, "custom_cryptos": None}
        self.assertEqual(self.tracking_snapshot(), expected)
        self.sql(rpc("save_crypto_tracking", [{"key": "tracked_cryptos", "value": "bitcoin"}, {"key": "custom_cryptos", "value": "[]"}], expected), actor=ACTOR)
        self.assertEqual(self.tracking_snapshot()["tracked_cryptos"], "bitcoin")

    def test_an_empty_watchlist_stays_empty_and_a_later_addition_does_not_restore_defaults(self):
        self.sql(rpc("save_crypto_tracking", [{"key": "tracked_cryptos", "value": ""}, {"key": "custom_cryptos", "value": "[]"}], self.tracking_snapshot()), actor=ACTOR)
        self.assertEqual(self.tracking_snapshot()["tracked_cryptos"], "")
        self.sql("SELECT public.add_tracked_crypto('coin-a','A','Coin A');", actor=ACTOR)
        self.assertEqual(self.tracking_snapshot()["tracked_cryptos"], "coin-a")


if __name__ == "__main__":
    unittest.main(verbosity=2)
