-- Veraz tracking is personal (individual credit report check) and must be per-user.
-- Remove the legacy global seeds from the shared settings table so they no longer
-- bleed through to users who haven't explicitly saved their own values.
-- The user_settings table (with RLS) is the correct home for these keys;
-- settings-veraz.tsx already writes there via upsertMultipleSettings.

DELETE FROM public.settings
WHERE key IN ('ultimo_veraz', 'veraz_interval_days', 'proximo_veraz_dias');
