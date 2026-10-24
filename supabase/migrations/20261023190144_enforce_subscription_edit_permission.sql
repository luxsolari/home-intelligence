BEGIN;

-- Direct member edits require the same effective grant as the application.
ALTER POLICY subscriptions_update_own_or_admin ON public.subscriptions
USING (
  public.is_admin()
  OR (
    public.can_write()
    AND created_by = auth.uid()
    AND public.can_modify_own('subscription')
  )
)
WITH CHECK (
  public.is_admin()
  OR (
    public.can_write()
    AND created_by = auth.uid()
    AND public.can_modify_own('subscription')
  )
);

COMMIT;
