SET client_encoding = 'UTF8';

-- Agrega pool de efectivo ARS a carteras de inversión.
-- initial_balance sigue representando el presupuesto total en USD (efectivo + desplegado).
-- cash_ars representa el efectivo en pesos disponible en la cartera.
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS cash_ars NUMERIC(20, 4) NOT NULL DEFAULT 0;
