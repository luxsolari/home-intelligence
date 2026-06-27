-- Seed crypto prices for testing
-- Dates as of 2026-06-27

INSERT INTO crypto_prices (coin_id, symbol, name, price_usd, price_ars, change_24h_usd, change_24h_ars, recorded_at, created_at, updated_at)
VALUES
  ('bitcoin', 'BTC', 'Bitcoin', 59500.00, 2388000.00, 2.5, 2.1, CURRENT_DATE, NOW(), NOW()),
  ('ethereum', 'ETH', 'Ethereum', 3250.00, 130500.00, 1.8, 1.5, CURRENT_DATE, NOW(), NOW()),
  ('tether', 'USDT', 'Tether', 1.02, 40.80, 0.1, 0.1, CURRENT_DATE, NOW(), NOW()),
  ('usd-coin', 'USDC', 'USD Coin', 1.02, 40.80, 0.1, 0.1, CURRENT_DATE, NOW(), NOW()),
  ('solana', 'SOL', 'Solana', 145.50, 5840.00, 3.2, 2.8, CURRENT_DATE, NOW(), NOW()),
  ('ripple', 'XRP', 'XRP', 2.45, 98.00, 1.5, 1.2, CURRENT_DATE, NOW(), NOW())
ON CONFLICT DO NOTHING;
