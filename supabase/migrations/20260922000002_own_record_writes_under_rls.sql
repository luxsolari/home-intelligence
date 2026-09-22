-- ============================================================
-- Own-record writes are permitted by RLS, not by bypassing it
--
-- Background. `member_permissions` lets an admin grant a member direct edit and
-- delete on their own records (`edit_mode = 'allow'`), but RLS did not know about
-- it: UPDATE and DELETE were `is_admin()` on transactions, accounts and
-- categories, and DELETE was `is_admin()` on subscriptions and assets too. The
-- application implemented the grant by routing member writes through the
-- service-role client instead -- `lib/actions/transactions.ts` and four others
-- did `profile.role === "member" ? createAdminClient() : supabase`, and
-- deleteTransaction used the admin client unconditionally, for admins as well.
--
-- Two problems with that.
--
-- 1. It contradicts the project's own security rule: "Use createClient() (server)
--    by default, createAdminClient() only for auth/admin ops". A member editing
--    their own transaction is neither.
-- 2. It makes the service-role key load-bearing for ordinary use. Any deployment
--    where a non-admin writes needs a key that bypasses RLS on every table --
--    which is why the public demo could only ever publish a read-only viewer.
--
-- What changes. A member's own-record UPDATE and DELETE now pass RLS directly
-- when `member_permissions` grants it, so no escalation is needed. The
-- service-role client stays for what it is actually for: cross-user grants, where
-- a member edits someone else's record and RLS should refuse.
--
-- What does NOT change. `can_modify_own()` mirrors resolveEditMode()'s `own`
-- branch exactly, including its default: per-user override, then the global row,
-- then 'request'. So every resolution the application already makes, the database
-- now makes the same way, and nothing is granted by applying this -- it only moves
-- where an existing grant is enforced.
--
-- Checked against the household's live configuration rather than assumed: two
-- global rows set `own = 'request'` for transactions and subscriptions, and one
-- member holds `own = 'allow'` across account, asset, category, subscription and
-- transaction. Under the old code that member's own-record writes went through the
-- service-role client; they now pass RLS directly, because can_modify_own()
-- returns true for exactly the same rows. Members governed by the global
-- 'request' still file an approval request, as before. Their
-- `others_member = 'allow'` grant keeps using the admin client, since that is a
-- cross-user write RLS should refuse.
--
-- The one place the policies are deliberately wider than can_modify_own() is
-- projected transactions, and that is to PRESERVE current behaviour rather than
-- change it. See the transactions block below.
--
-- ASSETS AND THE INVESTMENTS MODULE ARE NOT INCLUDED either. Their writes go
-- through SECURITY DEFINER RPCs (apply_asset_change, _assert_can_mutate_asset and
-- friends) that do their own authorization, so a policy here would enable no code
-- path this change touches. Scope follows the escalations actually being removed.
--
-- CATEGORIES ARE DELIBERATELY NOT INCLUDED, and the reason is worth recording
-- because it looks like an omission. lib/actions/categories.ts does not use
-- resolveEditMode(): it reads member_permissions directly, defaults to **'allow'**
-- rather than 'request', and checks no ownership at all -- so today a member can
-- delete any non-system category, including the 28 the migrations create with
-- `created_by = NULL`. A policy in the shape below would have narrowed that twice
-- over. Categories are admin-managed taxonomy (see AGENTS.md), so they keep their
-- admin-client path; moving that enforcement is a separate change with its own
-- behavioural decision to make, not a side effect of this one.
--
-- On the duplication. The rule now exists in SQL and in TypeScript
-- (lib/permission-utils.ts). That is deliberate rather than accidental: RLS is
-- authoritative and the TypeScript is UX, deciding which flow to offer -- direct
-- write, approval request, or nothing. If the two disagree the database refuses
-- and the action surfaces the error, so the failure is a visible error rather
-- than a silent over-permission.
-- ============================================================

-- Mirrors resolveEditMode(scope = 'own'): per-user override, then the global
-- row (user_id IS NULL), then the 'request' default. STABLE and SECURITY
-- DEFINER because member_permissions is admin-only under RLS and a member must
-- not need to read it to be governed by it.
create or replace function public.can_modify_own(resource text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select mp.edit_mode from public.member_permissions mp
      where mp.user_id = auth.uid() and mp.resource_type = resource limit 1),
    (select mp.edit_mode from public.member_permissions mp
      where mp.user_id is null and mp.resource_type = resource limit 1),
    'request'
  ) = 'allow'
$$;

comment on function public.can_modify_own(text) is
  'True when member_permissions grants the current user direct edit/delete on their OWN records of this resource type. Mirrors resolveEditMode(scope=''own'') in lib/permission-utils.ts, defaulting to ''request'' (i.e. false) when no row exists.';

revoke all on function public.can_modify_own(text) from public, anon;
grant execute on function public.can_modify_own(text) to authenticated;

-- ------------------------------------------------------------
-- transactions
--
-- Two tiers, because the application already has two.
--
-- A PROJECTION (`is_projected = true`) is editable by its author with no grant:
-- lib/actions/projected-transactions.ts checks `existing.created_by !== user.id`
-- and nothing else. They are forecasts, not ledger entries, and they were always
-- member-editable -- the admin client was masking the fact that RLS disagreed.
-- Requiring can_modify_own() here would take away a capability every household
-- has today, since member_permissions is empty everywhere.
--
-- A REAL transaction needs the grant, matching updateTransaction()/
-- deleteTransaction(), which refuse or file a request unless
-- resolveEditMode() returns 'allow'.
--
-- `is_account_opening_balance` is excluded either way, matching the INSERT
-- policy. Those rows belong to their account:
-- protect_account_opening_balance_transaction() only permits the mutation as a
-- cascade from the accounts trigger, so a member reaching one directly would get
-- a trigger error rather than a permission one.
-- ------------------------------------------------------------
drop policy if exists "transactions_update_admin_only" on public.transactions;
create policy "transactions_update_own_or_admin" on public.transactions
  for update using (
    is_admin()
    or (
      created_by = auth.uid()
      and can_write()
      and is_account_opening_balance = false
      and (is_projected = true or can_modify_own('transaction'))
    )
  );

drop policy if exists "transactions_delete_admin" on public.transactions;
create policy "transactions_delete_own_or_admin" on public.transactions
  for delete using (
    is_admin()
    or (
      created_by = auth.uid()
      and can_write()
      and is_account_opening_balance = false
      and (is_projected = true or can_modify_own('transaction'))
    )
  );

-- ------------------------------------------------------------
-- subscriptions -- UPDATE already allowed own records; DELETE did not.
-- ------------------------------------------------------------
drop policy if exists "subscriptions_delete_admin" on public.subscriptions;
create policy "subscriptions_delete_own_or_admin" on public.subscriptions
  for delete using (
    is_admin()
    or (created_by = auth.uid() and can_write() and can_modify_own('subscription'))
  );

-- ------------------------------------------------------------
-- accounts
-- ------------------------------------------------------------
drop policy if exists "accounts_update_admin_only" on public.accounts;
create policy "accounts_update_own_or_admin" on public.accounts
  for update using (
    is_admin()
    or (created_by = auth.uid() and can_write() and can_modify_own('account'))
  );

drop policy if exists "accounts_delete_admin" on public.accounts;
create policy "accounts_delete_own_or_admin" on public.accounts
  for delete using (
    is_admin()
    or (created_by = auth.uid() and can_write() and can_modify_own('account'))
  );
