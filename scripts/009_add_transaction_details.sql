-- Migration: Add transaction detail fields and category defaults
-- Version: 009
-- Description: Add support for recurring, payment method, tax deductible, and other detail badges

-- Categories table: Add default values
ALTER TABLE categories 
  ADD COLUMN is_recurring BOOLEAN DEFAULT false,
  ADD COLUMN default_payment_method VARCHAR(100),
  ADD COLUMN is_tax_deductible BOOLEAN DEFAULT false,
  ADD COLUMN income_source_type VARCHAR(50); -- 'employment', 'freelance', 'investment', 'bonus', 'other'

-- Transactions table: Add detail fields
ALTER TABLE transactions
  ADD COLUMN is_recurring BOOLEAN DEFAULT false,
  ADD COLUMN payment_method VARCHAR(100),
  ADD COLUMN is_tax_deductible BOOLEAN,
  ADD COLUMN debt_name VARCHAR(255),
  ADD COLUMN is_gross_amount BOOLEAN DEFAULT false; -- For income transactions

-- Create indexes for filtering
CREATE INDEX idx_transactions_is_recurring ON transactions(is_recurring) WHERE is_recurring = true;
CREATE INDEX idx_transactions_is_tax_deductible ON transactions(is_tax_deductible) WHERE is_tax_deductible = true;

-- Add comments for clarity
COMMENT ON COLUMN categories.is_recurring IS 'Default: true if most transactions in this category are recurring';
COMMENT ON COLUMN categories.default_payment_method IS 'Default payment method for this category (Cash, Credit Card, Wire, etc.)';
COMMENT ON COLUMN categories.is_tax_deductible IS 'Default: true if transactions in this category are typically tax deductible';
COMMENT ON COLUMN categories.income_source_type IS 'For income categories: employment, freelance, investment, bonus, other';
COMMENT ON COLUMN transactions.is_recurring IS 'True if this is a recurring transaction (can override category default)';
COMMENT ON COLUMN transactions.payment_method IS 'Specific payment method for this transaction (overrides category default)';
COMMENT ON COLUMN transactions.is_tax_deductible IS 'True if this specific transaction is tax deductible (overrides category default)';
COMMENT ON COLUMN transactions.debt_name IS 'Name of debt being paid (e.g., "Préstamo Personal", "Tarjeta AMEX")';
COMMENT ON COLUMN transactions.is_gross_amount IS 'For income: true if amount is gross (before tax), false if net (after tax)';
