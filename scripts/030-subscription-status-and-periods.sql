-- Migración 030: Columna status en suscripciones
-- Reemplaza el par is_active + is_trial con un único campo status
-- Los campos originales se mantienen y se sincronizan desde status en las acciones

-- Agregar columna status con validación de valores permitidos
ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'activo'
  CHECK (status IN ('activo','cancelado_pagado','inactivo','en_prueba','gratis','exploracion'));

-- Migrar datos existentes derivando status desde is_active + is_trial
UPDATE subscriptions SET status =
  CASE
    WHEN is_trial = true  THEN 'en_prueba'
    WHEN is_active = false THEN 'inactivo'
    ELSE                       'activo'
  END
WHERE status = 'activo';  -- solo filas no migradas (seguridad idempotente)
