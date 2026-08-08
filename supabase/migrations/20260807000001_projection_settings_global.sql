-- Move projection settings from per-user to admin-global scope, and collapse the
-- previously independent per-card (savings/expense) keys into one unified config.
-- Clear any user overrides so the global settings table becomes the single source of truth.
DELETE FROM public.user_settings
WHERE key IN (
  'savings_projection_model',
  'savings_projection_income_model',
  'expense_projection_model',
  'expense_projection_include_transfers',
  'savings_projection_include_transfers',
  'projection_sensitivity'
);

-- Ensure sensible global defaults exist (INSERT only — don't overwrite if admin already set them).
INSERT INTO public.settings (key, value, updated_at)
VALUES
  ('projection_model',                      'prorated_current', now()),
  ('projection_sensitivity',                'normal',           now()),
  ('projection_include_transfers',          'true',             now()),
  ('projection_include_scheduled_expenses', 'true',             now())
ON CONFLICT (key) DO NOTHING;
