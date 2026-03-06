-- Migration: Normalize Veraz and subscription datetimes to local midnight
-- Version: 024
-- Description: Keeps internal timestamp precision while using implicit 00:00 for date-driven UX fields

BEGIN;

-- Align subscription precise timestamps with their canonical date columns at local midnight.
UPDATE subscriptions
SET renewal_at = (renewal_date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')
WHERE renewal_date IS NOT NULL;

UPDATE subscriptions
SET trial_end_at = (trial_end_date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')
WHERE trial_end_date IS NOT NULL;

-- Normalize Veraz setting to local midnight based on calendar date.
UPDATE settings
SET value = to_char(((value::timestamptz AT TIME ZONE 'America/Argentina/Buenos_Aires')::date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'), 'YYYY-MM-DD"T"HH24:MI:SSOF')
WHERE key = 'ultimo_veraz'
  AND value IS NOT NULL
  AND value <> '';

COMMIT;
