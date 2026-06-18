-- Agrega account_id a transactions y assets, links_to_account_type a categories,
-- y extiende los CHECK constraints de member_permissions y pending_deletions para incluir 'account'.

-- transactions: cuenta de origen (o única cuenta asociada)
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL;

-- transactions: cuenta de destino (solo para "Transf. entre cuentas propias")
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS destination_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_account_id ON public.transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_transactions_destination_account_id ON public.transactions(destination_account_id);

-- assets: cuenta de inversión contenedora
ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_assets_account_id ON public.assets(account_id);

-- categories: tipo de cuenta asociada (activa el selector de cuenta en el formulario de tx)
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS links_to_account_type VARCHAR(50);

-- Extiende member_permissions para incluir 'account'
ALTER TABLE public.member_permissions
  DROP CONSTRAINT IF EXISTS member_permissions_resource_type_check;
ALTER TABLE public.member_permissions
  ADD CONSTRAINT member_permissions_resource_type_check
    CHECK (resource_type IN ('transaction', 'subscription', 'category', 'account'));

-- Extiende pending_deletions para incluir 'account'
ALTER TABLE public.pending_deletions
  DROP CONSTRAINT IF EXISTS pending_deletions_resource_type_check;
ALTER TABLE public.pending_deletions
  ADD CONSTRAINT pending_deletions_resource_type_check
    CHECK (resource_type IN ('transaction', 'subscription', 'asset', 'category', 'account'));

-- Migración de datos: asigna las transacciones existentes a la cuenta MercadoPago por defecto
UPDATE public.transactions
  SET account_id = '00000000-0000-0000-0000-000000000001'
  WHERE account_id IS NULL;

-- Migración de datos: asigna los activos existentes a la cuenta de inversión por defecto
UPDATE public.assets
  SET account_id = '00000000-0000-0000-0000-000000000002'
  WHERE account_id IS NULL;
