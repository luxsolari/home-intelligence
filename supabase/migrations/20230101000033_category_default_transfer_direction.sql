ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS default_transfer_direction TEXT
    CHECK (default_transfer_direction IN ('entrada', 'salida'));

-- Seed sensible defaults for existing categories that impact balance
UPDATE categories
SET default_transfer_direction = 'salida'
WHERE type = 'transfer'
  AND balance_deducting_default = true
  AND default_transfer_direction IS NULL;
