# Activos Shipping Blockers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the five release blockers found in the Activos audit and default new investment portfolios outside the global balance perimeter.

**Architecture:** Keep portfolio form behavior testable through a small pure mutation builder. Move deployment transaction synchronization into PostgreSQL triggers so asset and ledger writes share one transaction. Mark deployment rows explicitly in balance inputs and exclude them only from global aggregates, while retaining them in per-account cash balances.

**Tech Stack:** Next.js 16, React 19, TypeScript, Vitest, Supabase PostgreSQL migrations.

## Global Constraints

- Preserve the user's current uncommitted overhaul.
- Follow the date-only contract in `docs/14-date-handling-contract.md`.
- New investment portfolios default to `impacts_balance = false`.
- Asset value changes do not rewrite historical deployment cost.
- No user-created category may be deleted by cleanup migrations.

---

### Task 1: Safe category cleanup

**Files:**
- Modify: `supabase/migrations/20260619000001_remove_seeded_categories.sql`

- [ ] Replace the broad UUID exclusion delete with an exact match on the known
  legacy seed category names and `is_system = false`.
- [ ] Verify the migration no longer contains `DELETE ... WHERE id NOT IN`.

### Task 2: Portfolio mutation preservation and defaults

**Files:**
- Create: `lib/portfolio-utils.ts`
- Create: `lib/portfolio-utils.test.ts`
- Modify: `components/activos/portfolio-form.tsx`

- [ ] Write failing tests proving new portfolios default `impacts_balance` off
  and edits preserve opening balance metadata, active state, and icon.
- [ ] Run `pnpm test lib/portfolio-utils.test.ts` and confirm the tests fail.
- [ ] Implement `buildPortfolioMutationInput()` and use it from the form.
- [ ] Use `getDateOnlyInTZ()` with the current timezone for new portfolio dates.
- [ ] Run the focused tests and confirm they pass.

### Task 3: Atomic deployment synchronization

**Files:**
- Create: `supabase/migrations/20260619000004_atomic_asset_deployments.sql`
- Modify: `lib/actions/assets.ts`

- [ ] Add a PostgreSQL trigger that deletes/recreates deployment rows only when
  `account_id` changes, using one timezone-aware local date for date/month/year.
- [ ] Let trigger failures abort the asset mutation.
- [ ] Remove the non-atomic TypeScript `manageDeploymentTransaction()` calls.
- [ ] Verify updates that leave `account_id` unchanged do not alter deployment cost.

### Task 4: Exclude deployments from global aggregates

**Files:**
- Modify: `lib/account-balance-utils.ts`
- Modify: `lib/account-balance-utils.test.ts`
- Modify: `lib/actions/transactions.ts`

- [ ] Write a failing test proving deployment expenses change account cash but
  not global income, expenses, transfers, or balance.
- [ ] Run the focused test and confirm it fails.
- [ ] Add `is_asset_deployment` to the balance transaction contract and filter
  those rows inside `aggregateGlobalTotals()`.
- [ ] Select and type the flag in monthly/yearly transaction queries.
- [ ] Run the focused tests and confirm they pass.

### Task 5: Date regression coverage and complete verification

**Files:**
- Modify: `lib/date-utils.test.ts`
- Modify: `docs/03-database-schema.md`
- Modify: `docs/05-database-migrations.md`

- [ ] Add a regression test for a UTC instant that is still the previous
  calendar day in Buenos Aires.
- [ ] Document atomic deployment triggers and the new migration.
- [ ] Run `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm lint`,
  `git diff --check`, and `pnpm build`.
