# Savings, Investment Allocation, and Multi-Currency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the approved savings/investment taxonomy, strict transfer pairs, reversible portfolios, capped asset allocation, and shared bidirectional multi-currency entry.

**Architecture:** Extend account/category schemas with explicit account-type endpoints. Centralize pure account/transfer/conversion rules in tested utilities. Keep concurrent allocation enforcement in PostgreSQL and reuse one React currency component in transaction, asset, and account forms.

**Tech Stack:** Next.js 16, React 19, TypeScript, Vitest, Radix Slider, Supabase PostgreSQL.

## Global Constraints

- Preserve current uncommitted v0.9.1 work.
- Savings default inside the global balance; investment defaults outside.
- Deployment cost is immutable unless the linked portfolio changes.
- All server and database validations mirror UI filtering.
- Use project date-only helpers.

---

### Task 1: Taxonomy and transfer semantics

**Files:**
- Modify: `lib/types.ts`
- Modify: `lib/actions/accounts.ts`
- Modify: `lib/actions/transactions.ts`
- Modify: `lib/actions/import.ts`
- Modify: `components/transactions/transaction-form.tsx`
- Modify: `components/cuentas/account-form.tsx`
- Modify: `components/cuentas/accounts-list.tsx`
- Create: `lib/account-rules.ts`
- Create: `lib/account-rules.test.ts`
- Create: `supabase/migrations/20260619000005_savings_and_investment_transfers.sql`

- [ ] Write failing tests for account defaults, transfer endpoints, and conversion eligibility.
- [ ] Add `savings` to account types and account constraints.
- [ ] Add destination account type to categories and four built-in category rows.
- [ ] Enforce both endpoints in UI, server actions, imports, and DB.
- [ ] Verify focused tests.

### Task 2: Reversible lifecycle and conversion

**Files:**
- Modify: `components/activos/assets-list.tsx`
- Modify: `components/activos/portfolio-card.tsx`
- Modify: `components/activos/portfolio-form.tsx`
- Modify: `lib/actions/accounts.ts`

- [ ] Add confirmation state for close and reopen.
- [ ] Route both through `updateAccount()` and existing approval workflow.
- [ ] Allow type conversion with investment-to-savings eligibility validation.
- [ ] Verify UI and server rule tests.

### Task 3: Atomic allocation cap and slider

**Files:**
- Create: `lib/asset-allocation-utils.ts`
- Create: `lib/asset-allocation-utils.test.ts`
- Modify: `components/activos/asset-form.tsx`
- Modify: `app/(dashboard)/activos/page.tsx`
- Modify: `components/activos/assets-list.tsx`
- Modify: `components/activos/assets-compact-row.tsx`
- Modify: `supabase/migrations/20260619000004_atomic_asset_deployments.sql`

- [ ] Write failing tests for native deployment, cap, and remaining cash.
- [ ] Pass account balances to every asset form.
- [ ] Add synchronized slider/manual allocation UI.
- [ ] Add DB available-cash validation before deployment insert.
- [ ] Verify focused tests.

### Task 4: Shared multi-currency engine and component

**Files:**
- Create: `lib/multi-currency-utils.ts`
- Create: `lib/multi-currency-utils.test.ts`
- Create: `components/financial/multi-currency-amounts.tsx`
- Modify: `components/transactions/transaction-form.tsx`
- Modify: `components/activos/asset-form.tsx`
- Modify: `components/cuentas/account-form.tsx`

- [ ] Write failing conversion/pinning/effective-rate tests.
- [ ] Implement pure conversion state transitions.
- [ ] Build the shared ARS/USD Oficial/USD Crypto component.
- [ ] Replace transaction and asset amount blocks.
- [ ] Use the component for opening-balance informative conversions.
- [ ] Verify focused tests.

### Task 5: Documentation and complete verification

**Files:**
- Modify: `docs/03-database-schema.md`
- Modify: `docs/05-database-migrations.md`
- Modify: `docs/04-development-guide.md`
- Modify: `CHANGELOG.md`
- Modify: `lib/changelog.ts`

- [ ] Document account taxonomy, transfer constraints, allocation cap, and currency behavior.
- [ ] Run tests, TypeScript, lint/date contract, whitespace check, and production build.
