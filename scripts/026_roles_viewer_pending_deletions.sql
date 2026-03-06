-- ============================================================
-- 026: Roles overhaul — add viewer, fix self-escalation,
--      own-data member policies, pending_deletions table
-- ============================================================

-- ============================================================
-- 1. Add 'viewer' to the profiles role constraint
-- ============================================================
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check check (role in ('admin', 'member', 'viewer'));

-- ============================================================
-- 2. Fix self-escalation vulnerability on profiles_update_own
--    The old policy had no WITH CHECK, allowing any user to
--    set their own role to 'admin' directly from the client.
-- ============================================================
drop policy if exists "profiles_update_own" on public.profiles;

create policy "profiles_update_own" on public.profiles
  for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and (
      -- Admins can change their own role (in case of demotion by another admin)
      is_admin()
      -- Non-admins can only update fields other than role;
      -- the role column must stay identical to what it already is.
      or role = (select p.role from public.profiles p where p.id = auth.uid())
    )
  );

-- ============================================================
-- 3. can_write() helper — true for admin and member, false for viewer
-- ============================================================
create or replace function public.can_write()
returns boolean
language plpgsql
security definer
as $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'member')
  );
end;
$$;

-- ============================================================
-- 4. TRANSACTIONS
--    INSERT: admin or member (not viewer)
--    UPDATE: admin on any row; member only on their own rows
--    DELETE: admin only (pending approval flow is app-layer for members)
-- ============================================================
drop policy if exists "transactions_insert_auth" on public.transactions;
create policy "transactions_insert_auth" on public.transactions
  for insert with check (can_write());

drop policy if exists "transactions_update_all" on public.transactions;
create policy "transactions_update_own_or_admin" on public.transactions
  for update using (
    is_admin()
    or (can_write() and created_by = auth.uid())
  );

-- DELETE policy stays admin-only (from migration 015, no change needed)

-- ============================================================
-- 5. CATEGORIES
--    INSERT: admin or member (members can add categories)
--    UPDATE: admin only
--    DELETE: admin only (unchanged from 015)
-- ============================================================
drop policy if exists "categories_insert_admin" on public.categories;
create policy "categories_insert_member" on public.categories
  for insert with check (can_write());

-- UPDATE and DELETE remain admin-only as set in 015

-- ============================================================
-- 6. SUBSCRIPTIONS
--    INSERT: admin or member
--    UPDATE: admin on any; member only on their own
--    DELETE: admin only (unchanged)
-- ============================================================
drop policy if exists "subscriptions_insert_auth" on public.subscriptions;
create policy "subscriptions_insert_auth" on public.subscriptions
  for insert with check (can_write());

drop policy if exists "subscriptions_update_all" on public.subscriptions;
create policy "subscriptions_update_own_or_admin" on public.subscriptions
  for update using (
    is_admin()
    or (can_write() and created_by = auth.uid())
  );

-- ============================================================
-- 7. ASSETS
--    INSERT: admin or member
--    UPDATE: admin on any; member only on their own
--    DELETE: admin only (unchanged)
-- ============================================================
drop policy if exists "assets_insert_auth" on public.assets;
create policy "assets_insert_auth" on public.assets
  for insert with check (can_write());

drop policy if exists "assets_update_all" on public.assets;
create policy "assets_update_own_or_admin" on public.assets
  for update using (
    is_admin()
    or (can_write() and created_by = auth.uid())
  );

-- ============================================================
-- 8. pending_deletions table
--    Members who want to delete a resource create a request here.
--    Admins can approve (which actually deletes) or reject it.
-- ============================================================
create table if not exists public.pending_deletions (
  id            uuid        primary key default gen_random_uuid(),
  resource_type text        not null check (resource_type in ('transaction', 'subscription', 'asset')),
  resource_id   uuid        not null,
  requested_by  uuid        not null references auth.users(id) on delete cascade,
  requested_at  timestamptz not null default now(),
  status        text        not null default 'pending'
                              check (status in ('pending', 'approved', 'rejected')),
  resolved_by   uuid        references auth.users(id),
  resolved_at   timestamptz,
  notes         text
);

create index if not exists pending_deletions_requested_by_idx  on public.pending_deletions(requested_by);
create index if not exists pending_deletions_status_idx        on public.pending_deletions(status);
create index if not exists pending_deletions_resource_type_idx on public.pending_deletions(resource_type, resource_id);

alter table public.pending_deletions enable row level security;

-- Admins see all requests
create policy "pending_deletions_select_admin" on public.pending_deletions
  for select using (is_admin());

-- Members see only their own requests
create policy "pending_deletions_select_own" on public.pending_deletions
  for select using (auth.uid() = requested_by);

-- Any can_write() user can create a request for themselves
create policy "pending_deletions_insert" on public.pending_deletions
  for insert with check (can_write() and auth.uid() = requested_by);

-- Only admins can update (approve/reject)
create policy "pending_deletions_update_admin" on public.pending_deletions
  for update using (is_admin());

-- No DELETE policy — records are permanent audit trail

-- ============================================================
-- 9. Update handle_new_user trigger default remains 'member'
--    First user still auto-promoted to 'admin' (unchanged logic)
-- ============================================================
-- (No change needed; the trigger only sets 'admin' or 'member',
--  both of which are still valid under the new constraint.)
