-- Crea la tabla accounts (cuentas financieras: efectivo, banco, billetera, tarjeta, inversión)

CREATE TABLE public.accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  type VARCHAR(50) NOT NULL CHECK (type IN ('cash', 'bank', 'digital_wallet', 'credit_card', 'investment')),
  currency VARCHAR(10) NOT NULL DEFAULT 'ARS',
  initial_balance DECIMAL(14, 2) NOT NULL DEFAULT 0,
  initial_balance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  color VARCHAR(7) NOT NULL DEFAULT '#6B7280',
  icon VARCHAR(50) NOT NULL DEFAULT 'wallet',
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_accounts_type ON public.accounts(type);
CREATE INDEX idx_accounts_created_by ON public.accounts(created_by);
CREATE INDEX idx_accounts_is_active ON public.accounts(is_active);

-- RLS
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "accounts_select_all" ON public.accounts;
CREATE POLICY "accounts_select_all" ON public.accounts
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "accounts_insert_auth" ON public.accounts;
CREATE POLICY "accounts_insert_auth" ON public.accounts
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "accounts_update_own_or_admin" ON public.accounts;
CREATE POLICY "accounts_update_own_or_admin" ON public.accounts
  FOR UPDATE USING (
    auth.uid() = created_by OR is_admin()
  );

DROP POLICY IF EXISTS "accounts_delete_admin" ON public.accounts;
CREATE POLICY "accounts_delete_admin" ON public.accounts
  FOR DELETE USING (is_admin());

-- Cuentas por defecto para migración de datos existentes.
-- UUIDs fijos para que la migración 20260617000001 pueda referenciarlos de forma determinista.
INSERT INTO public.accounts (id, name, type, currency, initial_balance, initial_balance_date, color, icon, created_by)
VALUES
  (
    '00000000-0000-0000-0000-000000000001',
    'MercadoPago',
    'digital_wallet',
    'ARS',
    0,
    CURRENT_DATE,
    '#009EE3',
    'wallet',
    (SELECT id FROM public.profiles WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1)
  ),
  (
    '00000000-0000-0000-0000-000000000002',
    'Activos Generales',
    'investment',
    'ARS',
    0,
    CURRENT_DATE,
    '#10B981',
    'trending-up',
    (SELECT id FROM public.profiles WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1)
  )
ON CONFLICT (id) DO NOTHING;
