-- One-time data migration: assign existing un-owned categories to the earliest admin.
-- All categories created before the created_by write was wired in the app have NULL here.
-- Seeded/system categories stay attributed to the admin who first set up the instance.
UPDATE public.categories
SET created_by = (
  SELECT id FROM public.profiles WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1
)
WHERE created_by IS NULL;
