# Activos module redesign — spec

**Date**: 2026-06-19
**Branch**: feat/v0.9.1
**Status**: Approved — ready for implementation

---

## Problem statement

The current `/activos` page has three critical failures:

1. **Investment accounts never appear in the UI** — `AssetsList` has an early return at `assets.length === 0` that hides every portfolio section when there are no assets yet.
2. **Transfers to investment accounts have no effect on system** — `/cuentas` and the global balance correctly exclude investment accounts, but the investment account balances are never fetched or surfaced in `/activos`.
3. **Deployment transactions are wrong-signed** — `manageDeploymentTransaction()` creates an INCOME transaction when an asset is linked to a portfolio. This double-counts the capital (the transfer in already added it; the income adds it again).

---

## Design decisions (all confirmed)

| # | Decision | Choice |
|---|----------|--------|
| 1 | Investment account model | **Hybrid** — cash (transfers) + deployed positions (assets) |
| 2 | Page layout | **Portfolio strip + unified asset list** |
| 3 | Portfolio card density | **Rich** — total, cash/deployed split, progress bar, asset count, quick actions |
| 4 | Empty portfolio section | **Cash row first + dashed placeholder** when no assets; cash row hidden when balance = 0 |
| 5 | Deployment accounting | **Explicit conversion** — linking asset creates an EXPENSE on the portfolio account |
| 6 | Unlinked assets | **Kept** — "Sin cartera asignada" section below all portfolio sections; no cash row |

---

## Architecture

### Data model (schema changes in migration 20260619000002)

- `accounts` where `type = 'investment'` → portfolios
- `assets` where `account_id IS NOT NULL` → linked to a portfolio
- `assets` where `account_id IS NULL` → unlinked ("Sin cartera asignada")
- Portfolio total = uninvested cash (from account tx balance) + sum of linked asset values

New columns on `assets`:
- `quantity NUMERIC` — position size (e.g., 0.05 BTC). Nullable; manual-value assets leave this null.
- `ticker TEXT` — crypto symbol to look up (e.g., `"BTC"`, `"ETH"`). Nullable; matches `crypto_prices.symbol`.

When `ticker` + `quantity` are both set, `amount_usd` and `amount_ars` are **computed** at save time from `quantity × latest crypto_prices[ticker].price_usd/price_ars` — they are NOT manually entered. When either is null, the user enters `amount_usd`/`amount_ars` directly (existing behaviour).

### Accounting model fix

**Before**: linking an asset calls `manageDeploymentTransaction()` which creates `transaction_type = 'income'` → inflates portfolio balance (double-count with the original transfer)

**After**: `manageDeploymentTransaction()` creates `transaction_type = 'expense'` with `is_asset_deployment = true` → reduces uninvested cash by the asset cost

**Invariant**: updating an asset's value must NOT modify the deployment transaction. Cost is historical; market value changes independently.

Deployment synchronization must be atomic with the asset mutation. A database
trigger owns creation/removal of the system transaction so an asset cannot be
saved in a linked state without its matching deployment transaction.

Deployment transactions affect the investment account's available cash, but
must be excluded from global income, expense, savings, and balance aggregates.

### Balance calculation

Portfolio total displayed = account tx balance (uninvested cash) + Σ asset values linked to that account.

This requires fetching `getAccountBalances()` (already exists in `lib/actions/accounts.ts`) for investment accounts in the `/activos` page, which currently only fetches assets.

---

## Page layout

```
/activos
├── KPI strip (unchanged — total USD, total ARS, asset count, portfolio count)
├── Portfolio strip (horizontal scroll)
│   ├── PortfolioCard × N (one per investment account)
│   └── "Nueva cartera" dashed button
└── Asset list (vertical, grouped)
    ├── Portfolio section × N (one per investment account, always rendered)
    │   ├── Section header (name, dot, total, edit btn, + Activo btn)
    │   ├── Cash row (shown when cash balance > 0; links to account's tx list)
    │   ├── Asset rows × N
    │   └── Dashed placeholder (shown when no assets)
    └── "Sin cartera asignada" section (shown when unlinked assets exist)
        └── Asset rows × N (no cash row)
```

---

## Component changes

### `app/(dashboard)/activos/page.tsx`
- Add `getAccountBalances()` call alongside existing `getAssets()` and `getAccounts()` fetches
- Pass investment account balances down to `AssetsList`

### `components/activos/assets-list.tsx`
- Fix early return: `assets.length === 0 && investmentAccounts.length === 0` (currently just `assets.length === 0`)
- Add portfolio strip above asset list
- Render one section per investment account (always, even if empty)
- Each section: cash row (conditional) + asset rows + dashed placeholder
- "Sin cartera asignada" section below all portfolio sections
- Accept `accountBalances` prop to show uninvested cash per portfolio

### `components/activos/portfolio-card.tsx` (new component)
- Props: `account`, `cashBalance`, `deployedBalance`, `assetCount`, `onAddAsset`, `onViewTransactions`
- Shows: name + color dot, total, cash/deployed split, progress bar, quick actions

### `components/activos/asset-form.tsx`
- Add `defaultAccountId?: string` prop — pre-selects the portfolio when opened from a section's "+ Activo" button
- Add `cryptoPrices?: CryptoPrice[]` prop — list of latest prices per coin for the ticker dropdown
- When `asset_type === "crypto"`: show `ticker` (Select from known tickers) and `quantity` (number input) fields
- When `ticker` + `quantity` are set: show computed `amount_usd` / `amount_ars` as read-only with a "calculado automáticamente" hint; hide manual amount inputs
- When no ticker: show manual `amount_usd` / `amount_ars` inputs as before

### `lib/actions/crypto-prices.ts` — new export `getLatestCryptoPrices()`
- Returns one `CryptoPrice` record per coin (most recent `created_at` per `symbol`)
- Used by the `/activos` page to populate the ticker dropdown in `AssetForm`

### `lib/actions/assets.ts` — `manageDeploymentTransaction()`
- Change `transaction_type` from `'income'` to `'expense'`
- Do NOT update the deployment transaction when asset value changes (only create on first link, delete on unlink)
- In `createAsset` / `updateAsset`: when `ticker` + `quantity` are provided, look up latest price from `crypto_prices` and overwrite `amount_usd` / `amount_ars` before persisting
- Extend Zod schema to accept optional `quantity` (positive number) and `ticker` (string)

---

## Bootstrap guard

When the user links an asset to a portfolio that has zero recorded cash balance, show an inline warning in the asset form (not a blocking error):

> "Esta cartera no tiene efectivo registrado. Si el activo fue adquirido antes de comenzar a usar el sistema, ajustá el saldo inicial de la cuenta para reflejar el capital original."

The link is still allowed — the user may be bootstrapping historical data and will fix the initial balance separately.

## Portfolio defaults and edits

- New investment portfolios default to `impacts_balance = false`, because they
  usually represent positions externalized from the liquid balance perimeter.
- Editing a portfolio preserves `initial_balance`, `initial_balance_date`,
  `icon`, and `is_active` unless the user explicitly changes the corresponding
  control.
- Financial date-only values use the configured user timezone and never derive
  `YYYY-MM-DD` through UTC string slicing.

## Release safety corrections

- Category cleanup migrations may delete only the exact legacy seed rows they
  are replacing. User-created categories must never be selected by a broad
  "not a system UUID" predicate.
- Deployment transaction dates, months, and years are calculated from the same
  timezone-aware local date.

---

## Out of scope

- Changes to `/cuentas` page (investment accounts stay filtered out there)
- Changes to global dashboard balance calculation (a follow-up; investment accounts already route through `impacts_balance` logic)
- Cost-basis tracking (separate from current market value) — deferred to a future release
- Sorting/filtering assets within a section

---

## Files touched

| File | Change type |
|------|-------------|
| `supabase/migrations/20260619000002_assets_quantity_ticker.sql` | New — add `quantity` + `ticker` columns |
| `lib/types.ts` | Edit — add `quantity` + `ticker` to `Asset` interface |
| `lib/actions/crypto-prices.ts` | Edit — add `getLatestCryptoPrices()` |
| `lib/actions/assets.ts` | Edit — fix deployment tx sign, auto-price from ticker, extend schema |
| `app/(dashboard)/activos/page.tsx` | Edit — fetch balances + crypto prices, pass down |
| `components/activos/assets-list.tsx` | Major edit — portfolio strip + section redesign |
| `components/activos/portfolio-card.tsx` | New component |
| `components/activos/asset-form.tsx` | Edit — `defaultAccountId`, ticker/quantity fields, auto-price display |
