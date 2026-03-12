-- Home Intelligence Database Schema
-- Version: 001
-- Description: Initial schema for personal finance tracking app

-- ===========================================
-- ENUM TYPES
-- ===========================================

CREATE TYPE transaction_type AS ENUM ('expense', 'income', 'transfer');
CREATE TYPE currency_type AS ENUM ('ARS', 'USD');
CREATE TYPE subscription_period AS ENUM ('monthly', 'annual');

-- ===========================================
-- CATEGORIES TABLE
-- ===========================================

CREATE TABLE categories (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  type transaction_type NOT NULL,
  balance_deducting_default BOOLEAN NOT NULL DEFAULT false,
  color VARCHAR(7) DEFAULT '#6B7280', -- hex color for UI
  icon VARCHAR(50) DEFAULT 'circle',
  sort_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ===========================================
-- EXCHANGE RATES TABLE
-- ===========================================

CREATE TABLE exchange_rates (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  rate_type VARCHAR(50) NOT NULL, -- 'oficial', 'crypto', 'tarjeta', 'mep'
  buy_rate DECIMAL(12, 2) NOT NULL,
  sell_rate DECIMAL(12, 2) NOT NULL,
  spread DECIMAL(8, 2) DEFAULT 0,
  source VARCHAR(100) DEFAULT 'manual', -- 'api' or 'manual'
  recorded_at DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(rate_type, recorded_at)
);

-- ===========================================
-- TRANSACTIONS TABLE
-- ===========================================

CREATE TABLE transactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  description VARCHAR(255),
  amount_ars DECIMAL(14, 2) DEFAULT 0,
  amount_usd_oficial DECIMAL(14, 2) DEFAULT 0,
  amount_usd_crypto DECIMAL(14, 2) DEFAULT 0,
  transaction_type transaction_type NOT NULL,
  is_balance_deducting BOOLEAN NOT NULL DEFAULT false,
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  month INTEGER NOT NULL, -- 1-12
  year INTEGER NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ===========================================
-- SUBSCRIPTIONS TABLE
-- ===========================================

CREATE TABLE subscriptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  service_name VARCHAR(100) NOT NULL,
  category VARCHAR(50), -- 'streaming', 'storage', 'programming', etc.
  description TEXT,
  cost_usd DECIMAL(10, 2) DEFAULT 0,
  cost_ars DECIMAL(14, 2) DEFAULT 0,
  period subscription_period DEFAULT 'monthly',
  payment_method VARCHAR(100), -- 'VISA-0944', 'AMEX-2007', etc.
  renewal_date DATE,
  is_active BOOLEAN DEFAULT true,
  is_trial BOOLEAN DEFAULT false,
  trial_end_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ===========================================
-- ASSETS TABLE (Tenencias)
-- ===========================================

CREATE TABLE assets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name VARCHAR(100) NOT NULL, -- 'Activos en BINANCE', 'Activos en IOL', etc.
  amount_usd DECIMAL(14, 2) DEFAULT 0,
  amount_ars DECIMAL(14, 2) DEFAULT 0,
  asset_type VARCHAR(50), -- 'crypto', 'stocks', 'savings'
  platform VARCHAR(100), -- 'Binance', 'IOL', 'Bank'
  notes TEXT,
  last_updated DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ===========================================
-- SETTINGS TABLE
-- ===========================================

CREATE TABLE settings (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  key VARCHAR(100) UNIQUE NOT NULL,
  value TEXT,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ===========================================
-- INDEXES FOR PERFORMANCE
-- ===========================================

CREATE INDEX idx_transactions_date ON transactions(transaction_date);
CREATE INDEX idx_transactions_year_month ON transactions(year, month);
CREATE INDEX idx_transactions_type ON transactions(transaction_type);
CREATE INDEX idx_transactions_category ON transactions(category_id);
CREATE INDEX idx_exchange_rates_date ON exchange_rates(recorded_at);
CREATE INDEX idx_subscriptions_renewal ON subscriptions(renewal_date);

-- ===========================================
-- UPDATED_AT TRIGGER FUNCTION
-- ===========================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply trigger to tables with updated_at
CREATE TRIGGER update_categories_updated_at BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_transactions_updated_at BEFORE UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_subscriptions_updated_at BEFORE UPDATE ON subscriptions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_assets_updated_at BEFORE UPDATE ON assets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_settings_updated_at BEFORE UPDATE ON settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
