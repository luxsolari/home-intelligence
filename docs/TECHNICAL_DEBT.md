# Technical Debt

Tracked architectural decisions that were deferred in favor of a simpler short-term solution. Each entry includes the current approach, the preferred long-term approach, and the conditions under which upgrading makes sense.

---

## TD-001 — Deleted-User Records: Placeholder vs. Soft-Delete

**Area:** User management / data integrity
**Added:** 2026-03-12
**Current version:** 0.5.5+

### Current approach (implemented)

When a user is deleted, their records (`transactions`, `subscriptions`, `assets`) are reassigned to a system placeholder profile called **"Usuario Eliminado"** (`id = 00000000-0000-0000-0000-000000000001`, `is_system = true`).

- Budget totals remain accurate in "all" scope — orphaned records are attributed to the placeholder and are always included.
- Admins see these records in both "all" and "mine" scopes; the creator badge displays "Usuario Eliminado" as a visual indicator.
- Non-admin members only see orphaned records in "all" scope (not in "mine").
- The placeholder is protected from accidental deletion via an RLS policy that blocks deleting rows where `is_system = true`.

### Preferred long-term approach (Option C)

**Soft-delete profiles.** Instead of hard-deleting from `auth.users`, revoke the user's session and mark their profile row as `deleted_at = now()`. The profile row remains as a valid FK target, so all `created_by`/`updated_by` references stay intact forever.

```sql
ALTER TABLE public.profiles ADD COLUMN deleted_at TIMESTAMPTZ;
-- Remove the CASCADE FK so deleting from auth.users doesn't wipe the profile
ALTER TABLE public.profiles DROP CONSTRAINT profiles_id_fkey;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_auth_user_id_fkey
  FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE SET NULL DEFERRABLE;
```

Additional changes required:
- Every query that reads `profiles` must add `WHERE deleted_at IS NULL` to exclude soft-deleted users from lists, pickers, and permission checks.
- Auth revocation: call `supabase.auth.admin.deleteUser()` (removes login access) but keep the profile row by ensuring the FK no longer cascades.
- The `handle_new_user` trigger must exclude soft-deleted profiles from the first-user admin promotion check.
- User management UI must filter `deleted_at IS NULL` everywhere profiles are listed.
- The `is_system` column and placeholder profile become unnecessary once soft-delete is in place.

### When to upgrade

Upgrade when any of these become true:
- Audit requirements demand a full attribution trail (who created/edited each record, always).
- The household grows large enough that placeholder-attributed records become hard to manage.
- A compliance or legal reason requires knowing the original author of a record even after they leave.

### Migration path

1. Add `deleted_at` column to `profiles`.
2. Change the FK constraint from CASCADE to SET NULL (deferrable).
3. Migrate existing placeholder-owned records back to the original user if any audit log is available; otherwise leave them under the placeholder or reassign to admin.
4. Update all `getAllProfiles()` calls, permission checks, and UI components to filter `deleted_at IS NULL`.
5. Remove the `is_system` placeholder infrastructure (migration + constant + filter logic) once Step 4 is fully in place.
