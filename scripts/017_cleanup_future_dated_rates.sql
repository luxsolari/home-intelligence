-- Delete exchange rates with future dates (timezone bug cleanup)
-- This removes entries recorded with tomorrow's date due to UTC timezone conversion
DELETE FROM exchange_rates 
WHERE recorded_at > CURRENT_DATE;

-- Verify cleanup
SELECT COUNT(*) as remaining_records FROM exchange_rates;
SELECT DISTINCT recorded_at FROM exchange_rates ORDER BY recorded_at DESC LIMIT 5;
