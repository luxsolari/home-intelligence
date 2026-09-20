-- Migration 097: gate avatar uploads behind can_write()
--
-- The avatar policies added in migration 028 gate on auth.role(), which is the
-- JWT role ('authenticated') and not the profile role. A viewer satisfies it,
-- so read-only accounts could upload into a bucket that is public:true and
-- world-readable via avatars_select_all — an open image host attached to the
-- app. can_write() is true for admin and member only.
--
-- avatars_select_all is deliberately left alone: the bucket is public so that
-- avatars render without signed URLs, which is the behaviour we want.

DROP POLICY IF EXISTS "avatars_insert_own" ON storage.objects;
CREATE POLICY "avatars_insert_own" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND public.can_write()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_update_own" ON storage.objects;
CREATE POLICY "avatars_update_own" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND public.can_write()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_delete_own" ON storage.objects;
CREATE POLICY "avatars_delete_own" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND public.can_write()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
