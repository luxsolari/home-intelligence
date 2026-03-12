-- Migration 010: Add monthly budget limits to categories
-- Allows setting monthly spending limits per category for budget alerting

-- Add monthly_budget column to categories table
ALTER TABLE categories
ADD COLUMN monthly_budget NUMERIC(12, 2) DEFAULT NULL,
ADD COLUMN budget_currency VARCHAR(10) DEFAULT 'ARS';

-- Add index for efficient queries
CREATE INDEX IF NOT EXISTS idx_categories_monthly_budget
ON categories(id, monthly_budget)
WHERE monthly_budget IS NOT NULL;

-- Add comment for documentation
COMMENT ON COLUMN categories.monthly_budget IS 'Monthly spending limit for this category. NULL means no limit.';
COMMENT ON COLUMN categories.budget_currency IS 'Currency for the monthly budget (ARS, USD, etc)';
