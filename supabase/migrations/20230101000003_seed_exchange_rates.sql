-- Home Intelligence Seed Data: Initial Exchange Rates
-- Version: 003

-- Cotizaciones iniciales (Diciembre 2025)
INSERT INTO exchange_rates (rate_type, buy_rate, sell_rate, spread, source, recorded_at) VALUES
('oficial', 1430.00, 1410.00, 20.00, 'manual', CURRENT_DATE),
('crypto', 1499.30, 1492.60, 6.70, 'manual', CURRENT_DATE),
('tarjeta', 1885.00, 1400.00, 485.00, 'manual', CURRENT_DATE),
('mep', 1460.35, 1460.35, 0.00, 'manual', CURRENT_DATE);
