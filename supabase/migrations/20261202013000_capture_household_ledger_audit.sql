BEGIN;

CREATE TABLE home_intelligence_private.financial_audit_context (
  transaction_id xid8 PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES home_intelligence_private.household_audit_events(id)
);

ALTER TABLE home_intelligence_private.financial_audit_context ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.financial_audit_context FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE home_intelligence_private.account_opening_audit_context (
  transaction_id xid8 NOT NULL,
  account_id uuid NOT NULL,
  event_id uuid NOT NULL REFERENCES home_intelligence_private.household_audit_events(id),
  PRIMARY KEY (transaction_id, account_id)
);
ALTER TABLE home_intelligence_private.account_opening_audit_context ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.account_opening_audit_context FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.ledger_audit_values(
  p_row jsonb,
  p_fields text[],
  p_decimal_fields text[]
)
RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_object_agg(field.key,
    CASE
      WHEN field.key IN ('currency', 'budget_currency') AND field.value NOT IN ('"ARS"'::jsonb, '"USD"'::jsonb)
        THEN 'null'::jsonb
      WHEN field.key = 'rate_type' AND field.value NOT IN (
        '"usd_oficial"'::jsonb, '"usd_crypto"'::jsonb, '"usd_mep"'::jsonb, '"usd_tarjeta"'::jsonb
      ) THEN 'null'::jsonb
      WHEN field.key = 'source' AND field.value <> '"manual"'::jsonb
        THEN 'null'::jsonb
      WHEN field.key = ANY(p_decimal_fields) AND field.value <> 'null'::jsonb
        THEN to_jsonb(field.value #>> '{}')
      ELSE field.value
    END), '{}'::jsonb)
  FROM jsonb_each(p_row) AS field
  WHERE field.key = ANY(p_fields);
$$;

CREATE FUNCTION home_intelligence_private.capture_ledger_audit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
SET timezone = 'UTC'
AS $$
DECLARE
  previous_row jsonb;
  next_row jsonb;
  previous_values jsonb;
  next_values jsonb;
  visible_fields text[];
  decimal_fields text[];
  redacted_fields text[];
  changed_fields text[] := '{}';
  subject_id uuid;
  actor uuid;
  resource_key text;
  action_key text;
  new_event_id uuid;
  effect_ordinal integer := 1;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config
    WHERE activated_at <= statement_timestamp()
  ) THEN
    IF TG_WHEN = 'BEFORE' THEN
      RETURN OLD;
    END IF;
    RETURN NULL;
  END IF;

  IF TG_OP <> 'INSERT' THEN
    previous_row := to_jsonb(OLD);
    subject_id := OLD.id;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    next_row := to_jsonb(NEW);
    subject_id := NEW.id;
  END IF;

  IF TG_TABLE_NAME = 'accounts' THEN
    resource_key := 'account';
    action_key := 'account.' || lower(TG_OP);
    decimal_fields := ARRAY['initial_balance'];
    visible_fields := decimal_fields || ARRAY[
      'id', 'created_by', 'currency', 'type', 'initial_balance_date', 'is_active', 'impacts_balance'
    ];
    redacted_fields := ARRAY['name', 'notes', 'currency'];
  ELSIF TG_TABLE_NAME = 'transactions' THEN
    resource_key := 'transaction';
    action_key := CASE
      WHEN TG_OP = 'UPDATE' AND previous_row -> 'is_projected' = 'true'::jsonb
        AND next_row -> 'is_projected' = 'false'::jsonb THEN 'projection.confirm'
      WHEN TG_OP = 'UPDATE' AND previous_row -> 'is_projected' = 'false'::jsonb
        AND next_row -> 'is_projected' = 'true'::jsonb THEN 'projection.schedule'
      WHEN coalesce(next_row, previous_row) -> 'is_projected' = 'true'::jsonb
        THEN 'projection.' || lower(TG_OP)
      WHEN coalesce(next_row, previous_row) -> 'is_account_opening_balance' = 'true'::jsonb
        THEN 'transaction.opening.' || lower(TG_OP)
      ELSE 'transaction.' || lower(TG_OP)
    END;
    decimal_fields := ARRAY['amount_ars', 'amount_usd_oficial', 'amount_usd_crypto'];
    visible_fields := decimal_fields || ARRAY[
      'id', 'created_by', 'account_id', 'destination_account_id', 'category_id', 'transaction_type',
      'transaction_date', 'transaction_occurred_at', 'is_projected', 'transfer_direction', 'is_balance_deducting',
      'is_recurring', 'is_tax_deductible', 'is_gross_amount', 'is_account_opening_balance', 'operation_id'
    ];
    redacted_fields := ARRAY['description', 'notes', 'payment_method', 'debt_name'];
  ELSIF TG_TABLE_NAME = 'categories' THEN
    resource_key := 'category';
    action_key := 'category.' || lower(TG_OP);
    decimal_fields := ARRAY['monthly_budget'];
    visible_fields := decimal_fields || ARRAY[
      'id', 'created_by', 'type', 'balance_deducting_default', 'is_active',
      'is_savings_transfer', 'is_recurring', 'is_tax_deductible', 'budget_currency',
      'default_transfer_direction', 'links_to_account_type', 'is_internal_transfer',
      'is_system', 'links_to_destination_account_type'
    ];
    redacted_fields := ARRAY['name', 'default_payment_method', 'income_source_type', 'budget_currency'];
  ELSIF TG_TABLE_NAME = 'subscription_categories' THEN
    resource_key := 'subscription_category';
    action_key := 'subscription_category.' || lower(TG_OP);
    decimal_fields := '{}';
    visible_fields := ARRAY['id', 'display_order'];
    redacted_fields := ARRAY['name'];
  ELSIF TG_TABLE_NAME = 'exchange_rates' THEN
    IF previous_row ->> 'source' IS DISTINCT FROM 'manual'
      AND next_row ->> 'source' IS DISTINCT FROM 'manual' THEN
      RETURN NULL;
    END IF;
    resource_key := 'exchange_rate';
    action_key := 'exchange_rate.manual.' || lower(TG_OP);
    decimal_fields := ARRAY['buy_rate', 'sell_rate', 'spread'];
    visible_fields := decimal_fields || ARRAY['id', 'rate_type', 'source', 'recorded_at'];
    redacted_fields := ARRAY['rate_type', 'source'];
  ELSIF TG_TABLE_NAME = 'assets' THEN
    resource_key := 'asset';
    action_key := 'asset.' || lower(TG_OP);
    decimal_fields := ARRAY[
      'quantity', 'cost_basis_ars', 'cost_basis_usd', 'stated_value_ars', 'stated_value_usd',
      'current_unit_price_ars', 'current_unit_price_usd', 'cedear_ratio'
    ];
    visible_fields := decimal_fields || ARRAY[
      'id', 'account_id', 'created_by', 'type', 'status', 'opened_at', 'closed_at', 'cost_basis_known'
    ];
    redacted_fields := ARRAY['name', 'ticker', 'coin_id', 'notes'];
  ELSIF TG_TABLE_NAME = 'investment_movements' THEN
    resource_key := 'investment_movement';
    action_key := 'investment_movement.' || lower(TG_OP);
    decimal_fields := ARRAY[
      'amount_ars', 'amount_usd', 'quantity_delta', 'counter_quantity_delta',
      'cost_basis_removed_ars', 'cost_basis_removed_usd'
    ];
    visible_fields := decimal_fields || ARRAY[
      'id', 'account_id', 'type', 'asset_id', 'counter_asset_id', 'group_id', 'occurred_at',
      'movement_date', 'created_by', 'category_id', 'dual_investment_id', 'operation_id', 'operation_component'
    ];
    redacted_fields := ARRAY['notes', 'fee_terms'];
  ELSIF TG_TABLE_NAME = 'dual_investments' THEN
    resource_key := 'dual_investment';
    action_key := 'dual_investment.' || lower(TG_OP);
    decimal_fields := ARRAY[
      'principal_quantity', 'principal_cost_basis_ars', 'principal_cost_basis_usd', 'strike_price', 'apy',
      'settled_quantity'
    ];
    visible_fields := decimal_fields || ARRAY[
      'id', 'account_id', 'source_asset_id', 'direction', 'subscribed_at', 'settlement_date',
      'status', 'exercised', 'settled_asset_id', 'settled_at', 'rolled_from_id', 'created_by'
    ];
    redacted_fields := ARRAY['counter_coin_id', 'counter_ticker', 'counter_name', 'notes'];
  ELSE
    RAISE EXCEPTION 'Unsupported audit resource: %', TG_TABLE_NAME;
  END IF;

  previous_values := home_intelligence_private.ledger_audit_values(previous_row, visible_fields, decimal_fields);
  next_values := home_intelligence_private.ledger_audit_values(next_row, visible_fields, decimal_fields);

  IF TG_OP = 'UPDATE' THEN
    SELECT coalesce(jsonb_object_agg(field.key, previous_values -> field.key), '{}'),
      coalesce(jsonb_object_agg(field.key, field.value), '{}')
    INTO previous_values, next_values
    FROM jsonb_each(next_values) AS field
    WHERE field.value IS DISTINCT FROM previous_values -> field.key;

    SELECT ARRAY(
      SELECT key FROM jsonb_object_keys(next_values) AS keys(key)
      UNION
      SELECT key FROM unnest(redacted_fields) AS keys(key)
      WHERE previous_row -> key IS DISTINCT FROM next_row -> key
      ORDER BY key
    ) INTO changed_fields;

    IF cardinality(changed_fields) = 0 THEN
      RETURN NULL;
    END IF;
  END IF;

  SELECT c.event_id INTO new_event_id
  FROM home_intelligence_private.financial_audit_context AS c
  WHERE c.transaction_id = pg_current_xact_id_if_assigned();

  IF new_event_id IS NULL AND resource_key = 'transaction'
    AND coalesce(next_row, previous_row) -> 'is_account_opening_balance' = 'true'::jsonb THEN
    SELECT c.event_id INTO new_event_id
    FROM home_intelligence_private.account_opening_audit_context AS c
    WHERE c.transaction_id = pg_current_xact_id_if_assigned()
      AND c.account_id = (coalesce(next_row, previous_row) ->> 'account_id')::uuid;
  END IF;

  IF new_event_id IS NULL THEN
    IF auth.role() = 'authenticated' AND home_intelligence_private.has_active_profile() THEN
      actor := auth.uid();
    END IF;
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id)
    VALUES (action_key, actor, CASE WHEN actor IS NULL THEN 'unknown' ELSE 'user' END, resource_key, subject_id)
    RETURNING id INTO new_event_id;
    IF resource_key = 'account' THEN
      INSERT INTO home_intelligence_private.account_opening_audit_context (transaction_id, account_id, event_id)
      VALUES (pg_current_xact_id(), subject_id, new_event_id);
    END IF;
  ELSE
    SELECT coalesce(max(f.ordinal), 0) + 1 INTO effect_ordinal
    FROM home_intelligence_private.household_audit_effects AS f WHERE f.event_id = new_event_id;
  END IF;

  INSERT INTO home_intelligence_private.household_audit_effects
    (event_id, ordinal, resource, record_id, operation, before_values, after_values, changed_fields)
  VALUES (new_event_id, effect_ordinal, resource_key, subject_id, lower(TG_OP), previous_values, next_values, changed_fields);
  IF TG_WHEN = 'BEFORE' THEN
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION home_intelligence_private.clear_account_opening_audit_context()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM home_intelligence_private.account_opening_audit_context
  WHERE transaction_id = pg_current_xact_id_if_assigned()
    AND account_id = CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION
  home_intelligence_private.ledger_audit_values(jsonb, text[], text[]),
  home_intelligence_private.capture_ledger_audit(),
  home_intelligence_private.clear_account_opening_audit_context()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE TRUNCATE ON
  public.accounts, public.transactions, public.categories, public.subscription_categories, public.exchange_rates,
  public.assets, public.investment_movements, public.dual_investments
  FROM PUBLIC, anon, authenticated, service_role;
-- PostgreSQL orders same-kind triggers by name. These bracket the opening sync.
CREATE TRIGGER capture_ledger_audit
  AFTER INSERT OR UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_ledger_audit();
CREATE TRIGGER capture_ledger_audit_before_delete
  BEFORE DELETE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_ledger_audit();
CREATE TRIGGER zz_clear_account_opening_audit_context
  AFTER INSERT OR UPDATE OR DELETE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.clear_account_opening_audit_context();
CREATE TRIGGER capture_ledger_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_ledger_audit();
CREATE TRIGGER capture_ledger_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_ledger_audit();
CREATE TRIGGER capture_ledger_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.subscription_categories
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_ledger_audit();
CREATE TRIGGER capture_ledger_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.exchange_rates
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_ledger_audit();
CREATE TRIGGER capture_ledger_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.assets
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_ledger_audit();
CREATE TRIGGER capture_ledger_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.investment_movements
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_ledger_audit();
CREATE TRIGGER capture_ledger_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.dual_investments
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_ledger_audit();

-- Keep the accounting command intact; the receipt lock also serializes audit grouping.
ALTER FUNCTION public.apply_investment_request(uuid, jsonb, text, jsonb, jsonb)
  SET SCHEMA home_intelligence_private;
REVOKE ALL ON FUNCTION home_intelligence_private.apply_investment_request(uuid, jsonb, text, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.apply_investment_request(
  p_request_id uuid,
  p_intent jsonb,
  p_command text,
  p_args jsonb,
  p_reply jsonb DEFAULT '{"success":true}'
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  event_id uuid;
  tx_id xid8;
  result jsonb;
BEGIN
  IF p_command IS NOT NULL AND EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config
    WHERE activated_at <= statement_timestamp()
  ) THEN
    -- This verifies the actor and intent and holds the existing receipt lock.
    IF public.get_investment_request(p_request_id, p_intent) IS NULL THEN
      tx_id := pg_current_xact_id();
      INSERT INTO home_intelligence_private.household_audit_events
        (action, actor_id, actor_kind, resource, record_id, request_id)
      VALUES ('investment.' || p_command, actor, 'user', 'investment_request', p_request_id, p_request_id)
      RETURNING id INTO event_id;
      INSERT INTO home_intelligence_private.financial_audit_context (transaction_id, event_id)
      VALUES (tx_id, event_id);
    END IF;
  END IF;

  result := home_intelligence_private.apply_investment_request(p_request_id, p_intent, p_command, p_args, p_reply);

  IF event_id IS NOT NULL THEN
    DELETE FROM home_intelligence_private.financial_audit_context WHERE transaction_id = tx_id;
    DELETE FROM home_intelligence_private.household_audit_events AS e
    WHERE e.id = event_id AND NOT EXISTS (
      SELECT 1 FROM home_intelligence_private.household_audit_effects AS f WHERE f.event_id = e.id
    );
  END IF;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_investment_request(uuid, jsonb, text, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_investment_request(uuid, jsonb, text, jsonb, jsonb) TO authenticated;

COMMIT;
