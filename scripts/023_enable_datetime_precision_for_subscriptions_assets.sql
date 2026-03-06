-- Migration: Enable hour/minute precision for subscriptions, assets, and Veraz setting
-- Version: 023
-- Description: Adds precise timestamps for renewal/trial events and upgrades asset last_updated to timestamptz

BEGIN;

-- Subscriptions: preserve date columns, add precise datetime columns.
ALTER TABLE subscriptions
ADD COLUMN IF NOT EXISTS renewal_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS trial_end_at TIMESTAMPTZ;

UPDATE subscriptions
SET renewal_at = (renewal_date::timestamp AT TIME ZONE 'UTC') + INTERVAL '12 hours'
WHERE renewal_date IS NOT NULL
  AND renewal_at IS NULL;

UPDATE subscriptions
SET trial_end_at = (trial_end_date::timestamp AT TIME ZONE 'UTC') + INTERVAL '12 hours'
WHERE trial_end_date IS NOT NULL
  AND trial_end_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_subscriptions_renewal_at ON subscriptions(renewal_at);
CREATE INDEX IF NOT EXISTS idx_subscriptions_trial_end_at ON subscriptions(trial_end_at);

COMMENT ON COLUMN subscriptions.renewal_at IS 'Precise renewal timestamp (date+time)';
COMMENT ON COLUMN subscriptions.trial_end_at IS 'Precise trial end timestamp (date+time)';

-- Assets: upgrade last_updated from DATE to TIMESTAMPTZ for precise update timing.
ALTER TABLE assets
ALTER COLUMN last_updated TYPE TIMESTAMPTZ
USING ((last_updated::timestamp AT TIME ZONE 'UTC') + INTERVAL '12 hours');

ALTER TABLE assets
ALTER COLUMN last_updated SET DEFAULT NOW();

COMMENT ON COLUMN assets.last_updated IS 'Precise last update timestamp (date+time)';

COMMIT;
