# Investments Module — Design Document (Rework)

> Status: **Draft for review** · Branch: `feat/investments-rework` · Target: v0.15.0+
>
> This document specifies the ground-up rebuild of the Activos (investments &
> net-worth) module after the v0.14.0 removal. It captures the lessons from the
> first iteration and defines a model designed to avoid them.

---

## 1. Goals

Track two things that the rest of the app does not:

1. **Investment cash flow** — money moving in/out of investment platforms
   (Binance, Nexo, IOL, brokers), conversions between currencies inside a
   platform (ARS↔USD), and conversions between cash and assets (buy/sell).
2. **Asset portfolio** — positions held: crypto, stocks, CEDEARs, bonds, FCIs,
   plus stated-value assets like real estate, gold, and other hard assets.

Investment accounts are **excluded from the global balance by default** (like
reservas and credit cards), with an opt-in to include them for a future
**Net Worth** view.

---

## 2. What broke last time, and the principles that follow

The first iteration required **five consecutive hotfix PRs (#80–#84)** before
being removed. Every bug traced back to the same two root causes:

| Root cause | Symptom | Principle going forward |
|---|---|---|
| **DB triggers maintained derived state** (`initial_balance` USD pool + `cash_ars` ARS pool) on insert/update/delete | Ordering bugs (BEFORE vs AFTER DELETE), FK-cascade races, double-counting | **Derive, never store.** No trigger maintains a running balance. All balances are computed in server actions from immutable source rows. |
| **Auto-generated `is_asset_deployment` transactions** kept in sync with `assets` rows via triggers | Deployment rows out of sync with positions; had to be filtered from every query | **No trigger-generated rows.** A server action writes every row it needs explicitly, in one call. The only cross-row coupling is an FK, never a trigger. |

Three additional principles:

3. **Multi-currency is contained.** Only investment accounts are
   multi-currency. Every other account type stays single-currency exactly as
   today. The dual-balance math lives entirely inside this module and never
   leaks into the global balance, the `/cuentas` page, or the dashboard.
4. **Cost basis is the accounting number; market value is a display overlay.**
   Deployed capital, available cash, and any net-worth contribution are computed
   from cost basis (always known, always stable). Market value (live for crypto,
   manual for everything else) is shown alongside for P&L but never drives
   accounting.
5. **Reuse the established patterns.** Cards + grouped list like `/suscripciones`,
   modal/inline forms (not a bespoke right-hand sidebar), Server Actions
   returning `{ success, error?, data? }`, `pending_deletions` for member
   deletes, `revalidatePath` after mutations. No new UI paradigms.

---

## 3. Account model

### 3.1 Re-add the `investment` account type

`investment` returns to the `accounts.type` CHECK constraint and the
`AccountType` union. Defaults: `impacts_balance = false`, excluded from
`/cuentas` liquid totals and the dashboard accounts widget (same exclusions the
old code had for `legacy`).

### 3.2 Multi-currency: derived, not stored

An investment account holds **both ARS and USD cash simultaneously**. We do
**not** add balance columns. Both balances are derived:

```
account.cash_ars = Σ(amount_ars of transfers INTO this account)
                 − Σ(amount_ars of transfers OUT of this account)
                 + Σ(amount_ars deltas from investment_movements)   ← includes the `opening` movement

account.cash_usd = (same, with amount_usd_oficial)
```

The existing `transactions` table **already stores `amount_ars` AND
`amount_usd_oficial` on every row** — so a transfer carries whichever currency
actually moved. The dual balance is just two sums over data we already record.
`accounts.initial_balance` stays `0`/unused for investment accounts; their
opening cash lives in a single `opening` movement (see §10).

The `accounts.currency` column becomes a **display-primary-currency hint** for
investment accounts (which balance to show first on the card). It keeps its
single-currency meaning for every other account type.

### 3.3 The one schema collision: the semantics trigger

`validate_transaction_account_semantics()` currently enforces, for internal
transfers, that the account's single `currency` matches a non-zero amount:

```sql
IF destination_currency = 'USD' AND ABS(COALESCE(NEW.amount_usd_oficial,0)) = 0 THEN
  RAISE EXCEPTION 'Falta el monto USD de la cuenta destino';
```

For a multi-currency investment account this is wrong — depositing ARS into a
`currency='USD'` investment account would fail. **Surgical fix:** when the
origin or destination account is type `investment`, skip the per-currency
requirement and instead require only that *some* amount is present. Every other
account type keeps the strict check. This is the only change to the trigger.

---

## 4. Data model

Two new tables. Both are plain tables with RLS and **no triggers maintaining
derived state**.

### 4.1 `assets` — current position state (authoritative for display)

One row per position (open or closed).

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `account_id` | uuid FK → accounts | the investment account holding it |
| `type` | varchar CHECK | `crypto`, `stock`, `cedear`, `bond`, `fci`, `real_estate`, `hard_asset` |
| `name` | varchar | display name ("BTC en spot", "Depto Palermo") |
| `ticker` | varchar null | crypto/stock/cedear/fci symbol; drives auto-pricing |
| `quantity` | decimal(28,8) null | null for stated-value assets |
| `cost_basis_ars` | decimal(14,2) | what was paid, ARS side (0 if bought in USD) |
| `cost_basis_usd` | decimal(14,2) | what was paid, USD side (0 if bought in ARS) |
| `stated_value_ars` | decimal(14,2) null | manual valuation (real_estate/hard_asset) |
| `stated_value_usd` | decimal(14,2) null | manual valuation |
| `cedear_ratio` | decimal(10,4) null | CEDEAR→underlying ratio |
| `metadata` | jsonb null | address, coupon, maturity, category, etc. |
| `status` | varchar CHECK | `open`, `closed` |
| `notes` | text null | |
| `opened_at` | date | acquisition date (DateOnly contract) |
| `closed_at` | date null | |
| `created_by` / `updated_by` | uuid FK → profiles | |
| `created_at` / `updated_at` | timestamptz | |

**Market value (display only, never stored):**
- `crypto` → `crypto_prices` latest row for the ticker × quantity
- `stock`/`cedear`/`fci` → manual current price (a `metadata.current_price`,
  refreshed by the user; Phase 3 may add feeds)
- `bond` → manual valuation
- `real_estate`/`hard_asset` → `stated_value_*`

### 4.2 `investment_movements` — append-only internal ledger

The single source of truth for cash reshuffles *inside* an account that do
**not** cross the account boundary (so they are not main `transactions`).

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `account_id` | uuid FK → accounts | |
| `type` | varchar CHECK | `opening`, `conversion`, `buy`, `sell`, `swap`, `valuation` |
| `asset_id` | uuid FK → assets null | set for buy/sell/swap/valuation |
| `counter_asset_id` | uuid FK → assets null | the "to" asset in a swap |
| `amount_ars` | decimal(14,2) | signed cash delta, ARS side |
| `amount_usd` | decimal(14,2) | signed cash delta, USD side |
| `quantity_delta` | decimal(28,8) null | position change for buy/sell/swap |
| `occurred_at` | timestamptz | DateTime contract |
| `movement_date` | date | DateOnly contract (for monthly grouping) |
| `notes` | text null | |
| `created_by` | uuid FK → profiles | |
| `created_at` / `updated_at` | timestamptz | |

> Deposits/withdrawals are **not** in this table — they are real
> `transactions` (transfers) because the other side is a regular account whose
> balance must change. This table only holds movements internal to one
> investment account.

---

## 5. Operation → storage mapping

Every user operation reduces to plain row writes done by one server action.
**No triggers, no auto-generated rows.**

| Operation | Main `transactions` | `investment_movements` | `assets` |
|---|---|---|---|
| **Open account** with pre-existing free cash | — | `opening` (starting ars/usd) | — |
| **Add existing holding** (already held / external) | — | — | insert position with cost basis; **no `buy`** (cash untouched) |
| **Deposit** ARS/USD from bank → platform | `transfer` (bank → investment) | — | — |
| **Withdraw** ARS/USD platform → bank | `transfer` (investment → bank) | — | — |
| **Convert** ARS↔USD inside platform | — | `conversion` (−ars / +usd or vice-versa) | — |
| **Buy** asset with platform cash | — | `buy` (−cash) | insert/increase position, add cost basis |
| **Sell** asset for platform cash | — | `sell` (+cash) | decrease/close position, realize P&L |
| **Swap** asset → asset (USDT→BTC) | — | `swap` (cash ≈ 0) | decrease A, increase/open B |
| **Revalue** stated-value asset | — | `valuation` (optional audit) | update `stated_value_*` |

The **buy** vs **add existing holding** distinction is the *funding source* of an
acquisition, chosen at creation time: funded-from-cash writes a `buy` movement
(and validates sufficient derived cash); already-held/external writes no
movement. It is not stored on the asset — afterwards the rows are identical.

Derived numbers for a card (all in one read action, pure arithmetic):

```
cash_ars  = initial_ars + Σ(transfer ars deltas) + Σ(movement amount_ars)
cash_usd  = initial_usd + Σ(transfer usd deltas) + Σ(movement amount_usd)
deployed  = Σ(open positions: cost_basis_ars converted + cost_basis_usd)
total_valued = cash + Σ(open positions: market value)   ← display overlay
```

---

## 6. Server action surface (`lib/actions/investments.ts`)

Follows the standard pattern (auth → role check → Zod → mutate → revalidate →
`{ success, error?, data? }`).

**Reads**
- `getInvestmentAccounts()` → accounts of type `investment` with derived
  `cash_ars`, `cash_usd`, `deployed`, `total_valued`, `asset_count`
- `getInvestmentAccountDetail(accountId)` → account + positions + movement history
- `getInvestmentOverview()` → totals for the dashboard cards (Total USD / Total ARS / # assets / # accounts)

**Account mutations** — reuse `lib/actions/accounts.ts` (`createAccount`,
`updateAccount`) with `type='investment'`. No new account action needed.

**Cash flow**
- `depositToInvestment({ fromAccountId, investmentAccountId, amountArs, amountUsd, date })`
  → creates a `transfer` transaction (reuses `createTransaction` semantics)
- `withdrawFromInvestment({ investmentAccountId, toAccountId, amountArs, amountUsd, date })`
- `convertCash({ accountId, fromCurrency, toCurrency, amountFrom, amountTo, date })`
  → one `conversion` movement

**Assets**
- `createAsset(...)` (buy): insert `assets` row + `buy` movement; if crypto and
  ticker untracked, call the cotizaciones tracking path (§7)
- `updateAsset(...)`, `revalueAsset(...)`, `sellAsset(...)`, `swapAsset(...)`
- `deleteAsset(...)`: admin direct; member → `requestDeletion('asset', id)`

---

## 7. Crypto auto-tracking (leverage Cotizaciones)

When an asset is created with `type='crypto'` and a ticker not present in
`crypto_prices`, the action resolves the coin and calls the **existing**
tracking path used by the Cotizaciones page:

```
addCryptoToTracked(coinId, symbol, name)   // lib/actions/crypto-prices.ts
  → upsertSetting('tracked_cryptos', ...)
  → upsertSetting('custom_cryptos', ...)
```

The existing sync job (`/api/sync/crypto-prices`) then picks it up on its next
run. No new pricing infrastructure. The form surfaces a "this coin will be added
to your tracked list" hint when the ticker is unknown.

---

## 8. UI structure (`/activos`)

Rebuilt from the patterns in `/suscripciones` and the dashboard — **no
right-hand sidebar form.**

```
Header: "Activos" · "Carteras de inversión y patrimonio"
  actions: [Privacidad] [+ Nueva Cartera] [+ Nuevo Activo]

Summary cards (grid, like /cuentas):  Total USD · Total ARS · # Activos · # Carteras

Account cards (grid, like /suscripciones items):
  per investment account → name, badges (excluida del balance),
  total valued (USD), cash breakdown (USD/ARS), deployed, % cash, # assets

Assets section (grouped list, collapsible per account):
  per account → "Efectivo disponible" row + asset rows
  (Tipo · Nombre/cantidad · Plataforma · USD · ARS · ⋯ menu)
  view toggles: by-tag / by-account, table / card density (kept from old UI)

Modals (shadcn Dialog, established pattern):
  - Nueva/Editar Cartera (reuse account-form fields)
  - Nuevo/Editar Activo (type-aware fields)
  - Depósito / Retiro / Conversión (cash operations)
  - Comprar / Vender / Swap (asset operations)
  - Detalle de Activo / Detalle de Cartera
```

The dashboard view from the screenshot is the target layout — kept, but
reconstructed on standard components.

---

## 9. Cross-cutting integration

- **`pending_deletions`**: re-add `'asset'` to `resource_type` (TS union + the
  notifications label map + `pending-deletions.ts`).
- **Member permissions**: assets participate in the `resource_type='asset'`
  permission/edit flow (mirror how accounts/transactions do it).
- **Internal-transfer categories**: re-seed `Transf. a Cta. Inversión` /
  `Transf. desde Cta. Inversión` (or generalize) so deposits/withdrawals route
  correctly under the semantics trigger.
- **Export**: add assets + movements to `/api/export`.
- **Sidebar**: re-add the `Activos` nav entry.
- **Settings / data stats**: re-add assets count and include in `clearAllData`.

---

## 10. Initialization & onboarding of pre-existing holdings

The hardest case the v1 module never handled cleanly: you already hold cash and
positions on a platform before tracking begins. That state never flowed through
a tracked transaction, so it must be **declared**, not reconstructed as fake
flows. Modeling pre-existing USDT as a "buy" would deduct cash that was never in
the tracked balance — the v1 double-counting bug.

### 10.1 The unifying idea — funding source, not a special path

Onboarding needs no wizard or special table. It falls out of one permanent
property of *every* asset acquisition: its **funding source**.

- **Funded from this account's cash** → writes a `buy` movement that deducts
  cost basis from derived cash (and validates cash is sufficient). Normal case.
- **Already held / external** → establishes the position with its cost basis and
  **no movement** (cash untouched). Covers pre-existing holdings, in-kind
  transfers from another platform, gifts, and airdrops alike.

Because the funding source is a creation-time decision (write a `buy` row or
don't), it is **not stored on the asset** — a bought position and an
externally-acquired one are identical rows afterward. Provenance, if ever
needed, is readable from movement history.

### 10.2 Opening cash

Free cash already sitting on the platform is recorded as a single **`opening`
movement** carrying `amount_ars` + `amount_usd`. It is a movement, not a
transfer, because it has no tracked source account. `accounts.initial_balance`
stays `0` for investment accounts. Editing the opening cash later = editing that
one movement (the action enforces at most one `opening` movement per account).

### 10.3 Cost basis for opening positions

- **Default = current market value** at the tracking-start date (auto-filled
  from `crypto_prices` for crypto; manual for everything else). P&L is then
  measured from tracking-start, which is the honest default when original
  purchase records are unavailable.
- **Override** with the real historical cost when known, for accurate
  lifetime P&L.

### 10.4 The onboarding flow (no special UI)

Two ordinary steps using the standard forms:

1. **Create the investment account** (e.g. "Binance") and enter its opening free
   cash (ARS + USD) → writes the `opening` movement.
2. **Add each existing holding** as an asset with funding source = *already
   held* → inserts the position with its cost basis, no `buy` movement.

The invariant `total_at_cost = cash + deployed` holds from the first moment:
opening cash establishes `cash`, opening positions establish `deployed`, and
every later buy/sell keeps the two in lockstep.

---

## 11. Migration plan

Forward-only, additive migrations (no triggers for derived state):

1. `..._readd_investment_account_type.sql` — add `investment` back to
   `accounts_type_check`; relax the semantics trigger for investment accounts
   (§3.3); re-seed the two internal-transfer categories.
2. `..._create_assets_table.sql` — `assets` table + indexes + RLS.
3. `..._create_investment_movements.sql` — `investment_movements` + indexes + RLS.
4. `..._readd_asset_pending_deletions.sql` — permission/label plumbing.

Each is independently reversible by a later additive migration. The DB
constraints carry **no business logic beyond shape validation** — all
accounting lives in server actions.

---

## 12. Phased rollout

Methodical, each phase shippable on its own.

**Phase 1 — Foundation (MVP).**
Investment account type, `assets` + `investment_movements` tables, dashboard
(cards + grouped list), asset CRUD for all 7 types, crypto auto-pricing,
deposits/withdrawals as regular transfers, buy/sell baked into asset
create/close (writes a movement). **Onboarding of pre-existing holdings (§10):
opening cash via `opening` movement + already-held assets with no buy movement.**
Derived cash & deployed. Delivers a usable module on solid ground.

**Phase 2 — Internal movements.**
Explicit `convertCash` (ARS↔USD), standalone buy/sell with realized P&L,
asset-to-asset swaps, movement history view per account. Fulfils the
explicit-conversion requirement.

**Phase 3 — Valuation & Net Worth.**
Market-value overlay and P&L (cost basis vs. current), manual valuation history
for illiquid assets, opt-in `impacts_balance` for investment accounts, and the
**Net Worth** dashboard card (separate feature request — tracked here for
continuity).

---

## 13. Decisions (locked)

1. **Asset close vs. delete** → **Keep as `status='closed'`.** Fully-sold
   positions are retained to preserve realized P&L and holding history; the
   active view filters them out but reports can include them.
2. **CEDEAR modelling depth** → **`cedear_ratio` + manual current price** for
   Phase 1. No underlying-instrument link in Phase 1.
3. **Movement granularity in Phase 1** → **Build `investment_movements` in
   Phase 1** and write `buy`/`sell` rows from day one, so cash-vs-deployed
   derivation is correct immediately. `conversion`/`swap` land in Phase 2.
4. **Net Worth card** → **Phase 3.** Out of scope until then; tracked here for
   continuity.
```
