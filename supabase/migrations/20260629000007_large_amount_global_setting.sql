-- Move large_amount threshold config from per-user to global scope.
-- Clear any user overrides so the global settings table becomes the single source of truth.
DELETE FROM public.user_settings
WHERE key IN ('large_amount_multiplier', 'large_amount_window_months');

-- Ensure sensible global defaults exist (INSERT only — don't overwrite if admin already set them).
INSERT INTO public.settings (key, value, updated_at)
VALUES
  ('large_amount_multiplier',    '3',  now()),
  ('large_amount_window_months', '6',  now())
ON CONFLICT (key) DO NOTHING;
