BEGIN;

CREATE FUNCTION public.investment_event_today() RETURNS date
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT home_intelligence_private.investment_today()
$$;
REVOKE ALL ON FUNCTION public.investment_event_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investment_event_today() TO authenticated, service_role;
ALTER TABLE public.investment_movements ALTER COLUMN movement_date SET DEFAULT public.investment_event_today();

CREATE FUNCTION home_intelligence_private.guard_investment_future_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := home_intelligence_private.investment_today();
BEGIN
  IF NEW.movement_date > today AND
    (TG_OP = 'INSERT' OR ROW(NEW.movement_date, NEW.type, NEW.account_id, NEW.asset_id,
      NEW.counter_asset_id, NEW.amount_ars, NEW.amount_usd, NEW.quantity_delta,
      NEW.counter_quantity_delta, NEW.cost_basis_removed_ars, NEW.cost_basis_removed_usd,
      NEW.category_id, NEW.dual_investment_id, NEW.operation_id, NEW.operation_component, NEW.fee_terms)
      IS DISTINCT FROM ROW(OLD.movement_date, OLD.type, OLD.account_id, OLD.asset_id,
      OLD.counter_asset_id, OLD.amount_ars, OLD.amount_usd, OLD.quantity_delta,
      OLD.counter_quantity_delta, OLD.cost_basis_removed_ars, OLD.cost_basis_removed_usd,
      OLD.category_id, OLD.dual_investment_id, OLD.operation_id, OLD.operation_component, OLD.fee_terms)) THEN
    RAISE EXCEPTION 'La fecha de una operación realizada no puede ser futura' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_investment_future_movement
BEFORE INSERT OR UPDATE ON public.investment_movements
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_investment_future_movement();

CREATE FUNCTION home_intelligence_private.guard_investment_future_asset() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := home_intelligence_private.investment_today();
BEGIN
  IF NEW.opened_at > today AND (TG_OP = 'INSERT' OR NEW.opened_at IS DISTINCT FROM OLD.opened_at) THEN
    RAISE EXCEPTION 'La fecha de una operación realizada no puede ser futura' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_investment_future_asset
BEFORE INSERT OR UPDATE ON public.assets
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_investment_future_asset();

CREATE FUNCTION home_intelligence_private.guard_investment_future_dual() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := home_intelligence_private.investment_today();
BEGIN
  IF (NEW.subscribed_at > today AND (TG_OP = 'INSERT' OR
      ROW(NEW.subscribed_at, NEW.source_asset_id, NEW.principal_quantity, NEW.principal_cost_basis_ars, NEW.principal_cost_basis_usd)
      IS DISTINCT FROM ROW(OLD.subscribed_at, OLD.source_asset_id, OLD.principal_quantity, OLD.principal_cost_basis_ars, OLD.principal_cost_basis_usd)))
    OR (NEW.settled_at > today AND (TG_OP = 'INSERT' OR
      ROW(NEW.settled_at, NEW.settled_asset_id, NEW.settled_quantity, NEW.exercised)
      IS DISTINCT FROM ROW(OLD.settled_at, OLD.settled_asset_id, OLD.settled_quantity, OLD.exercised))) THEN
    RAISE EXCEPTION 'La fecha de una operación realizada no puede ser futura' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_investment_future_dual
BEFORE INSERT OR UPDATE ON public.dual_investments
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_investment_future_dual();

ALTER FUNCTION public.apply_asset_change(jsonb, jsonb) SET SCHEMA home_intelligence_private;
ALTER FUNCTION home_intelligence_private.apply_asset_change(jsonb, jsonb) RENAME TO apply_asset_change_unchecked;
REVOKE ALL ON FUNCTION home_intelligence_private.apply_asset_change_unchecked(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.apply_asset_change(p_asset jsonb, p_movement jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  event_date date;
  today date := home_intelligence_private.investment_today();
  operation_context text := current_setting('home_intelligence.operation_context', true);
BEGIN
  IF p_asset->>'id' IS NOT NULL AND (p_movement IS NULL OR p_movement = 'null'::jsonb)
    AND coalesce(operation_context, '') = '' THEN
    PERFORM home_intelligence_private.lock_position_versions(jsonb_build_array(p_asset));
    event_date := (p_asset->>'event_date')::date;
    IF event_date IS NULL OR event_date::text IS DISTINCT FROM p_asset->>'event_date' OR event_date > today THEN
      RAISE EXCEPTION 'Indicá una fecha válida que no sea futura para la operación realizada' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN home_intelligence_private.apply_asset_change_unchecked(p_asset, p_movement);
END;
$$;
REVOKE ALL ON FUNCTION public.apply_asset_change(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_asset_change(jsonb, jsonb) TO authenticated, service_role;

COMMIT;
