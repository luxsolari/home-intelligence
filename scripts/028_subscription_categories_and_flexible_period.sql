-- ============================================================
-- Migration 028: subscription_categories table + flexible period
-- ============================================================

-- 1. Create subscription_categories table
CREATE TABLE IF NOT EXISTS public.subscription_categories (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  display_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Seed default categories
INSERT INTO public.subscription_categories (name, display_order) VALUES
  ('Streaming',     1),
  ('Storage / AI',  2),
  ('Programación',  3),
  ('Productividad', 4),
  ('Fotos',         5),
  ('Música',        6),
  ('Juegos',        7),
  ('Noticias',      8),
  ('Otro',          99)
ON CONFLICT (name) DO NOTHING;

-- 3. Enable RLS on subscription_categories
ALTER TABLE public.subscription_categories ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read categories
DROP POLICY IF EXISTS "sub_categories_select_auth" ON public.subscription_categories;
CREATE POLICY "sub_categories_select_auth" ON public.subscription_categories
  FOR SELECT USING (auth.role() = 'authenticated');

-- Only admins can insert categories
DROP POLICY IF EXISTS "sub_categories_insert_admin" ON public.subscription_categories;
CREATE POLICY "sub_categories_insert_admin" ON public.subscription_categories
  FOR INSERT WITH CHECK (public.is_admin());

-- Only admins can delete categories
DROP POLICY IF EXISTS "sub_categories_delete_admin" ON public.subscription_categories;
CREATE POLICY "sub_categories_delete_admin" ON public.subscription_categories
  FOR DELETE USING (public.is_admin());

-- 4. Change subscriptions.period from enum to TEXT so any period value is accepted
ALTER TABLE public.subscriptions
  ALTER COLUMN period TYPE TEXT USING period::TEXT;

-- Keep default consistent
ALTER TABLE public.subscriptions
  ALTER COLUMN period SET DEFAULT 'monthly';

-- 5. Now the subscription_period enum is no longer used by any column.
--    Leave it in place to avoid errors if any other objects still reference it.
--    You can manually DROP TYPE subscription_period later if desired.
