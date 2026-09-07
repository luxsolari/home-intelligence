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

> **Functions are not triggers.** The prohibition is specifically on *triggers
> that maintain derived state* and on *trigger-generated rows* — not on stored
> functions. Compound writes that must be atomic (an `assets` row **and** its
> `buy` movement, a sell that closes a position **and** records proceeds) run
> inside an explicit `SECURITY DEFINER` RPC that the server action calls. Such an
> RPC stores no derived state and generates nothing on its own; it only gives two
> related inserts one transaction so a partial failure can't orphan a row. See §6.4.

Three additional principles:

3. **Multi-currency is contained.** Only investment accounts are
   multi-currency. Every other account type stays single-currency exactly as
   today. The dual-balance math lives entirely inside this module and never
   leaks into the global balance, the `/cuentas` page, or the dashboard.
4. **Cost basis is the accounting number; market value is a display overlay.**
   Deployed capital, available cash, and any net-worth contribution are computed
   from cost basis (always known, always stable). Market value (live for crypto,
   stock/cedear/bond/fci — see §4.1 — real estate/hard assets stay manual) is
   shown alongside for P&L but never drives accounting.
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

Investment accounts **do not appear in the `/cuentas` account list at all** —
their home is `/activos`. `/cuentas` filters them out of both the list and the
totals (`a.type !== "investment"`), exactly as the old code did.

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

> **Do not reuse `calculateAccountBalances`.** That shared helper computes a
> *single* balance in `account.currency` (it picks `amount_usd` *or* `amount_ars`
> by the account's one currency). Run over a multi-currency investment account it
> would silently drop the other currency. Investment cash uses a **dedicated
> dual-currency derivation** (the two sums above), separate from the single-
> currency helper the rest of the app uses.

The `accounts.currency` column becomes a **display-primary-currency hint** for
investment accounts (which balance to show first on the card). It keeps its
single-currency meaning for every other account type.

**Single-currency transfers only (key invariant).** A transfer whose origin or
destination is an investment account moves **exactly one currency** — exactly
one of `amount_ars` / `amount_usd` is non-zero. Changing currency on a platform
is never a cross-currency transfer; it is an explicit `conversion` movement
(§5). This keeps the credited bucket unambiguous (so §3.2's sums are provably
correct) and mirrors the real workflow: *send ARS to the platform, then convert
to USD/USDT there.* The app enforces it; the trigger (§3.3) allows it.

### 3.3 The one schema collision: the semantics trigger

`validate_transaction_account_semantics()` currently enforces, for internal
transfers, that the account's single `currency` matches a non-zero amount:

```sql
IF destination_currency = 'USD' AND ABS(COALESCE(NEW.amount_usd_oficial,0)) = 0 THEN
  RAISE EXCEPTION 'Falta el monto USD de la cuenta destino';
```

For a multi-currency investment account this is wrong — depositing ARS into a
`currency='USD'` investment account would fail. **Fix (scoped to investment
accounts):**

- **Per-currency amount checks.** Replace **all four** (origin ARS, origin USD,
  destination ARS, destination USD) so that, when the relevant side is an
  `investment` account, the rule becomes "require *some* non-zero amount" and
  "require *exactly one* currency non-zero" (the single-currency invariant of
  §3.2). Non-investment sides keep the strict per-currency check unchanged.
- **Link-validation branches.** Re-add `'investment'` as a permitted value in the
  link CHECK constraints and the link-match checks (`origin_type <>
  category_origin_link` etc.), so a category can require an investment endpoint.
- **The savings-mislabel guard stays as-is** (the branch that fires only when a
  category link `IS NULL`). Do **not** add `'investment'` to it — that would
  reject legitimate investment→investment transfers. Instead, the dedicated
  transfer categories (§9) carry **explicit** links, so the guard (null-link only)
  never fires for them. This is the precise distinction P1 of the second review
  flagged.

Every other account type behaves exactly as today. Conversions are **not**
transfers (no main `transactions` row), so the trigger never sees them.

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
| `current_unit_price_ars` | decimal(20,8) null | manual unit price for quantity-based manual assets (stock/cedear/fci/bond); value = quantity × price |
| `current_unit_price_usd` | decimal(20,8) null | manual unit price, USD side |
| `cedear_ratio` | decimal(10,4) null | CEDEAR→underlying ratio |
| `metadata` | jsonb null | address, coupon, maturity, category, etc. |
| `status` | varchar CHECK | `open`, `closed` |
| `notes` | text null | |
| `opened_at` | date | acquisition date (DateOnly contract) |
| `closed_at` | date null | |
| `created_by` / `updated_by` | uuid FK → profiles | |
| `created_at` / `updated_at` | timestamptz | |

**One row per (account, asset) — weighted average.** Buying more of an asset you
already hold blends into the existing row: `quantity` and `cost_basis_*` both
increase, so the stored cost basis is always the weighted average. No tax-lot
tracking in Phase 1 (see §13). A partial sell removes a proportional slice of
`quantity` and `cost_basis_*`.

**Current value (display, never stored):**
- `crypto` → `crypto_prices` latest row for the ticker × `quantity` (live, CoinGecko)
- `stock`/`cedear`/`bond`/`fci` → `market_prices` latest row for the ticker
  (stock/cedear/bond, matched by `ticker`) or fund name (fci, matched by
  `name`) × `quantity` — live, synced from data912.com (BYMA) and
  argentinadatos.com (CAFCI FCI quota values) via `/api/sync/all-prices`,
  same ~5-minute cadence as crypto/exchange rates. Only tickers/funds actually
  held are synced (queried fresh each run, no separate tracking-list setting).
  Falls back to the manually-entered `current_unit_price_*` when no live price
  has synced yet for that instrument.
- `real_estate`/`hard_asset` → `stated_value_*` (always manual — no live
  source exists for these)
- **Fallback:** when no price/valuation is set, current value = cost basis.

A daily per-account valuation snapshot (`investment_valuation_snapshots`,
upserted on every price sync) powers a "value over time" chart per account and
portfolio-wide on `/activos`. Forward-looking only — history accumulates from
whenever the snapshot mechanism first ran, no retroactive backfill.

The *valuation itself* is shown from Phase 1 (we already have crypto prices and
manual prices). What lands in **Phase 3** is the **P&L overlay** — comparing
current value to cost basis (unrealized) and proceeds to cost removed (realized),
with % returns and history. All cross-currency aggregation uses the FX
convention in §5.1.

> `bond`/`fci` precision is loose in Phase 1: `quantity` = nominal/cuotapartes,
> `current_unit_price_*` = price per unit. Bond coupon/maturity live in
> `metadata` and are informational only (no accrual math in Phase 1).

### 4.2 `investment_movements` — append-only internal ledger

The single source of truth for cash reshuffles *inside* an account that do
**not** cross the account boundary (so they are not main `transactions`).

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `account_id` | uuid FK → accounts | |
| `type` | varchar CHECK | `opening`, `conversion`, `buy`, `sell`, `swap`, `move`, `valuation`, `expense`, `income` |
| `asset_id` | uuid FK → assets null | set for buy/sell/swap/move/valuation/expense/income |
| `category_id` | uuid FK → categories null | set for `expense`/`income` (reuses the household's expense/income categories) |
| `counter_asset_id` | uuid FK → assets null | the "to" asset (Phase 2 swap / cross-account move) |
| `amount_ars` | decimal(14,2) | signed cash delta, ARS side |
| `amount_usd` | decimal(14,2) | signed cash delta, USD side |
| `quantity_delta` | decimal(28,8) null | position change for `asset_id` (buy/sell/swap) |
| `counter_quantity_delta` | decimal(28,8) null | position change for `counter_asset_id` (Phase 2) |
| `cost_basis_removed_ars` | decimal(14,2) null | on `sell`: cost basis of the sold slice, ARS side (for realized P&L) |
| `cost_basis_removed_usd` | decimal(14,2) null | on `sell`: cost basis of the sold slice, USD side |
| `group_id` | uuid null | links the paired rows of a cross-account asset move (Phase 2) |
| `occurred_at` | timestamptz | DateTime contract |
| `movement_date` | date | DateOnly contract (for monthly grouping) |
| `notes` | text null | |
| `created_by` | uuid FK → profiles | |
| `created_at` / `updated_at` | timestamptz | |

> Deposits/withdrawals are **not** in this table — they are real
> `transactions` (transfers) because the other side is a regular account whose
> balance must change. This table only holds movements internal to one
> investment account.

**Realized P&L (captured Phase 1, displayed Phase 3).** A `sell` records both
the cash received (`amount_*`) and the cost basis removed (`cost_basis_removed_*`),
so realized P&L = proceeds − cost basis removed is computable from movement
history without re-deriving anything. The data is captured from day one even
though the P&L *view* is Phase 3.

**Movement types by phase.** Phase 1 writes `opening`, `buy`, `sell`. Phase 2
writes `conversion`, `swap`, and `move` (the last via paired rows / `group_id`).
`valuation` is reserved for Phase 3 (valuation history) — Phase 1 `revalue`
updates the `assets` valuation columns directly and writes **no** movement.
Phase 4 adds `expense`/`income` (§14). The CHECK lists all types up front so
later phases need no schema change.

**`expense`/`income` (Phase 4 — virtual cards).** Model a crypto-broker virtual
card (Nexo, Binance) spending down or crediting **either** a specific position
**or** the cartera's undeployed cash directly: asset-linked (`asset_id` set)
`expense` decreases `quantity`/cost basis like a `sell` (same
proportional-fraction math), `income` increases `quantity` at **zero added
cost basis** (cashback is "free" units); cash-linked (`asset_id` null) `expense`/
`income` simply debit/credit `cash_ars`/`cash_usd` like a `buy`/`sell` would.
Both shapes tag `category_id` with a regular household expense/income category.
Asset-linked rows are **excluded** from the `cash_ars`/`cash_usd` sum (the value
leaves to/arrives from an external merchant/card network, not the cartera's own
cash pool); cash-linked rows are **included** (there is no position to spend
down — it's the cartera's own cash being spent/credited). An asset-linked
`expense` **does** contribute to the realized-P&L bucket (using the magnitude
of its amount, since it's stored signed for timeline coloring) — spending an
asset at its current value is a disposal, same accounting as a sale. `income`
never does (it's an acquisition, like `buy`), and neither does a cash-linked
`expense` (no asset is disposed of). See §14 for the full rationale.

**Phase 2 shapes (not built in Phase 1):** asset-to-asset `swap` (one account,
uses `counter_asset_id` + `counter_quantity_delta`) and cross-account asset
`move` (two paired rows linked by `group_id`, one per account). Their exact
encoding is finalized when Phase 2 is designed; the columns are reserved now so
the table is forward-compatible.

**Deletion & integrity.** `amount_ars`/`amount_usd` are `NOT NULL DEFAULT 0`.
`asset_id` is `ON DELETE CASCADE`: deleting an asset removes its `buy`/`sell`
rows, and because cash is *derived*, their contribution simply disappears and the
balance re-derives correctly. The ledger is therefore append-only **in normal
operation** but not immutable — an admin asset/account deletion prunes the
related rows by design (deletes are rare and admin-only; closed positions are
kept for history per §13).

---

## 5. Operation → storage mapping

Every user operation reduces to plain row writes done by one server action.
**No triggers, no auto-generated rows.**

| Operation | Phase | Main `transactions` | `investment_movements` | `assets` |
|---|---|---|---|---|
| **Open account** with pre-existing free cash | 1 | — | `opening` (starting ars/usd) | — |
| **Add existing holding** (already held / external) | 1 | — | — | insert position + cost basis; **no `buy`** |
| **Deposit** one currency, account → platform | 1 | `transfer` (origin → investment) | — | — |
| **Withdraw** one currency, platform → account | 1 | `transfer` (investment → dest) | — | — |
| **Buy** asset with platform cash | 1 | — | `buy` (−cash, +qty) | insert/increase position, add cost basis |
| **Sell** asset for platform cash | 1 | — | `sell` (+cash, −qty, cost basis removed) | decrease/close position |
| **Revalue** an asset | 1 | — | — | update `stated_value_*` / `current_unit_price_*` |
| **Convert** ARS↔USD inside platform | 2 | — | `conversion` (−ars / +usd) | — |
| **Swap** asset → asset, same platform (USDT→BTC) | 2 | — | `swap` (two qty deltas) | decrease A, increase/open B |
| **Move asset** between platforms (USDT Binance→Nexo) | 2 | — | paired `move` rows (`group_id`) | decrease in A, increase/open in B; net of network fee (§14) |
| **Gasto** with a virtual card (spend a position) | 4 | — | `expense` (−qty, cost basis removed, `category_id`) | decrease/close position |
| **Ingreso** (cashback) into a position | 4 | — | `income` (+qty, `category_id`, no cash) | increase position, cost basis unchanged |
| **Gasto** with a virtual card (undeployed cash) | 4 | — | `expense` (−cash, `asset_id` null, `category_id`) | — |
| **Ingreso** (cashback) as undeployed cash | 4 | — | `income` (+cash, `asset_id` null, `category_id`) | — |

> A cash transfer **between two investment accounts** (e.g. moving USD from
> Binance to Nexo) is the same `transfer` mechanism as deposit/withdraw, but it
> must use the dedicated **"Transf. entre carteras"** category (§9) whose origin
> *and* destination links are both `investment`. Those explicit links satisfy the
> trigger's link checks and bypass the savings-mislabel guard (which fires only on
> null-link categories) — see §3.3. Single-currency invariant still applies.

The **buy** vs **add existing holding** distinction is the *funding source* of an
acquisition, chosen at creation time: funded-from-cash writes a `buy` movement
(and validates sufficient derived cash); already-held/external writes no
movement. It is not stored on the asset — afterwards the rows are identical.

**Global-balance interaction (intended, already handled by existing logic).**
Because investment accounts have `impacts_balance = false`, a deposit from a
bank (`impacts_balance = true`) **reduces** the global balance and a withdrawal
**increases** it — exactly like moving money to/from a reserva. This falls out
of the existing perimeter-transfer factor; no new code. It is the intended
behavior, not a bug.

Derived numbers for a card (all in one read action, pure arithmetic):

```
cash_ars       = Σ(transfer ars deltas) + Σ(movement amount_ars)   ← opening cash is a movement
cash_usd       = Σ(transfer usd deltas) + Σ(movement amount_usd)
deployed       = Σ(open positions: cost basis)        ← capital deployed; stable; FX-normalized via §5.1
total_value    = cash + Σ(open positions: current value)  ← Phase-1 headline ("Total valorizado"); §4.1
unrealized_pnl = total_value − (cash + deployed)      ← = Σ(current value − cost basis); Phase-3 overlay
```

`deployed` (cost) and `total_value` (cash + current value) are **distinct**:
they coincide only while prices haven't moved (as in the reference screenshot).
The gap between them is unrealized P&L — surfaced as an explicit overlay in
Phase 3, but visible implicitly from Phase 1 as the difference between the two
numbers.

### 5.1 Valuation & FX convention

Cost basis and cash are stored in the currency they actually occurred in
(`*_ars` / `*_usd` columns) and are **never re-converted at rest**. Conversion
happens **only at display time**, when aggregating a single headline number
(e.g. "Total valorizado en USD", or ARS cash shown inside a USD total).

- **Configurable rate, default `crypto`.** A per-view toggle picks the rate used
  for ARS↔USD display aggregation: `crypto` (default — the rate a crypto
  investor actually realizes in Argentina), `oficial`, or `mep`. Sourced from
  the latest `exchange_rates` row of that kind.
- **Crypto ARS values** come from `crypto_prices.price_ars` directly (already
  the market ARS price); only non-crypto ARS↔USD aggregation uses the toggle.
- The chosen rate is a **display preference**, persisted like other view prefs
  (a `settings` key, e.g. `investments_display_rate`); it changes no stored data
  and no accounting.

Because nothing derived is stored, switching the rate re-renders instantly and
can never desync.

---

## 6. Server action surface (`lib/actions/investments.ts`)

Follows the standard pattern (auth → role check → Zod → mutate → revalidate →
`{ success, error?, data? }`).

> **Every read respects `getDataScope()` and privacy mode**, exactly like the
> other modules: `"mine"` filters by `created_by` (with the admin orphaned-record
> rule), `"all"` shows household data; sensitive figures carry
> `privacy-sensitive` classes. This is not optional plumbing — it is part of each
> read's contract.

### 6.1 Reads
- `getInvestmentAccounts()` → investment accounts with derived `cash_ars`,
  `cash_usd`, `deployed`, `total_value`, `asset_count` (scope-filtered)
- `getInvestmentAccountDetail(accountId)` → account + open/closed positions +
  **unified history** (see below)
- `getInvestmentOverview()` → dashboard totals (Total USD / Total ARS / # assets / # accounts)

> **Unified history.** A platform's activity lives in *two* sources: deposits and
> withdrawals are `transactions` (transfers touching the account); conversions,
> buys, sells live in `investment_movements`. The detail read **unions both** and
> sorts chronologically into one timeline. The card derivations sum both sources.

### 6.2 Mutations — Phase 1
- Account create/edit → reuse `lib/actions/accounts.ts` (`createAccount`,
  `updateAccount`) with `type='investment'`. The create form also captures
  opening cash → written as the `opening` movement (§10).
- `depositToInvestment({ fromAccountId, investmentAccountId, currency, amount, date })`
  → one single-currency `transfer` transaction (reuses `createTransaction`
  semantics). Validates the single-currency invariant (§3.2).
- `withdrawFromInvestment({ investmentAccountId, toAccountId, currency, amount, date })`
  → validates the platform holds enough of that currency (derived).
- `createAsset(...)` → **buy** (funded from cash) or **add existing holding**
  (external). Buy runs the atomic RPC (§6.4) and validates sufficient cash; if
  crypto with an untracked ticker, runs the cotizaciones tracking path (§7).
- `updateAsset(...)`, `revalueAsset(...)` (updates valuation columns only),
  `sellAsset(...)` (atomic RPC: mutate position + write `sell` with
  `cost_basis_removed_*`).
- `deleteAsset(...)` / `deleteInvestmentAccount(...)`: admin direct; member →
  `requestDeletion('asset' | 'account', id)`.

### 6.3 Mutations — Phase 2
- `convertCash(...)` → one `conversion` movement
- `swapAsset(...)` → asset-to-asset within one platform
- `moveAssetBetweenAccounts(...)` → paired `move` rows (`group_id`)

### 6.4 Atomicity (RPC)
Compound operations that must not half-apply use one `SECURITY DEFINER` RPC each
(`buy_asset`, `sell_asset`, later `swap_asset`, `move_asset`). Each does its two
inserts/updates inside a single DB transaction and returns the new state. These
are **plain transactional functions, not triggers** — they store no derived
state and fire nothing on their own (§2). Single-row operations
(deposit/withdraw/convert/revalue) need no RPC.

### 6.5 Account deletion semantics
Deleting an investment account:
- **Cascades** its `assets` and `investment_movements` (FK `ON DELETE CASCADE`) —
  and because balances are derived, this cleanly removes their contribution.
- **Deposits/withdrawals** are normal `transactions`; they follow the existing
  account-deletion behavior — **confirm at build time** whether that path blocks
  deletion while transfers reference the account or nulls `account_id`. If it
  nulls, the orphaned transfers stop contributing to the (now-deleted) account's
  derivation, which is correct; the counterpart account is unaffected. An account
  with movement history is admin-deletable only, and the UI warns about the
  positions/history that will be removed.

---

## 7. Crypto auto-tracking (leverage Cotizaciones)

When a crypto asset is created with a ticker not yet in `crypto_prices`:

1. **Resolve ticker → `coin_id`.** A ticker (`BTC`) is not a CoinGecko id
   (`bitcoin`). The form uses the existing search route
   (`/api/cotizaciones/crypto/search`) so the user **picks the exact coin** from
   suggestions (disambiguating tickers shared by multiple coins). The chosen
   `{ coin_id, symbol, name }` is what gets stored on the asset and tracked.
2. **Track it** via the existing path used by the Cotizaciones page:

```
addCryptoToTracked(coinId, symbol, name)   // lib/actions/crypto-prices.ts
  → upsertSetting('tracked_cryptos', ...)
  → upsertSetting('custom_cryptos', ...)
```

The existing sync job (`/api/sync/crypto-prices`) then picks it up on its next
run. No new pricing infrastructure. Until the first sync lands a price, the
asset shows its cost basis with market value pending.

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
  view toggles: by-type / by-account, table / card density (kept from old UI)

Modals (shadcn Dialog, established pattern):
  - Nueva/Editar Cartera (reuse account-form fields + opening cash ARS/USD)   [P1]
  - Nuevo/Editar Activo (type-aware fields; account selector; funding source)  [P1]
  - Depósito / Retiro (cash operations, single-currency)                       [P1]
  - Comprar / Vender (asset operations)                                        [P1]
  - Detalle de Activo / Detalle de Cartera (unified history)                   [P1]
  - Conversión / Swap / Mover activo                                           [P2]
```

The dashboard view from the screenshot is the target layout — kept, but
reconstructed on standard components. The FX toggle (§5.1) lives in the header
near the privacy toggle.

---

## 9. Cross-cutting integration

- **`pending_deletions` + `pending_edits`**: re-add `'asset'` to **both**
  `resource_type` unions (TS) + the notifications label/route maps +
  `pending-deletions.ts` / `pending-edits.ts`. Member edits and deletes on assets
  flow through the same request/approve machinery as transactions. **Verify at
  build** whether these tables (and `member_permissions`) constrain
  `resource_type` with a DB CHECK; if so, alter it to include `'asset'`.
- **Member permissions**: add `'asset'` to the `member_permissions.resource_type`
  set (DB seed + the permission-config UI), so assets get their own
  own/others edit-mode rules like accounts and transactions.
- **Transfer categories** (re-seed three, all `is_internal_transfer = true`):
  - `Transf. a Cta. Inversión` — `links_to_destination_account_type='investment'`
    (deposit: any → investment)
  - `Transf. desde Cta. Inversión` — `links_to_account_type='investment'`
    (withdraw: investment → any)
  - `Transf. entre carteras` — **both** links `='investment'` (move between two
    investment accounts; explicit links bypass the savings-mislabel guard, §3.3)
- **Export**: add assets + movements to `/api/export`.
- **Sidebar**: re-add the `Activos` nav entry.
- **Settings / data stats**: re-add assets count; include `assets` **and**
  `investment_movements` in `clearAllData` (delete movements → assets → accounts,
  or rely on FK cascade ordering).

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
one movement. "At most one `opening` per account" is enforced by a **partial
unique index** on `investment_movements (account_id) WHERE type = 'opening'` (a
plain constraint, not a trigger).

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
   `accounts_type_check`; rewrite the semantics trigger per §3.3 (all four
   per-currency checks relaxed for investment sides + single-currency
   enforcement + re-add `investment` to the type-compat branches); re-seed the
   three internal-transfer categories (hacia inversión, desde inversión y entre
   carteras).
2. `..._create_assets_table.sql` — `assets` (incl. `current_unit_price_*`,
   `cedear_ratio`, `stated_value_*`) + indexes + RLS.
3. `..._create_investment_movements.sql` — `investment_movements` (incl.
   `cost_basis_removed_*`, `counter_quantity_delta`, `group_id`) + indexes + RLS.
4. `..._asset_permissions_plumbing.sql` — DB-side `resource_type` constraints
   for `asset` in `member_permissions` and `pending_edits`.
5. `..._investment_rpcs.sql` — `apply_asset_change` `SECURITY DEFINER`
   transactional function (§6.4), plus DB-side actor/account/asset guards.
6. `..._investment_phase2_rpcs.sql` — `apply_asset_swap` and
   `apply_asset_move` transactional functions for swaps and cross-cartera moves.

Each is independently reversible by a later additive migration. The DB
constraints carry **no business logic beyond shape validation** — all
accounting lives in server actions and the thin transactional RPCs.

---

## 12. Phased rollout

Methodical, each phase shippable on its own.

**Phase 1 — Foundation (MVP).**
Investment account type, `assets` + `investment_movements` tables, dashboard
(cards + grouped list), asset CRUD for all 7 types, crypto auto-pricing,
deposits/withdrawals as regular transfers, buy (create/increase) and sell
(decrease/close) writing movements, current-value display (crypto live + manual
prices, cost fallback). **Onboarding of pre-existing holdings (§10): opening cash
via `opening` movement + already-held assets with no buy movement.** Derived
cash, deployed (cost) & total value. Delivers a usable module on solid ground.

**Phase 2 — Internal movements.**
Explicit `convertCash` (ARS↔USD inside a platform), asset-to-asset swaps
(USDT→BTC), and cross-account asset moves (USDT Binance→Nexo). Fulfils the
explicit-conversion requirement and the asset-mobility workflows. (Buy/sell and
their realized-P&L *data* already landed in Phase 1; the P&L *view* is Phase 3.)

**Phase 3 — P&L & Net Worth.** ✅ Implemented.
The **P&L overlay** (current value vs. cost basis — unrealized; proceeds vs. cost
removed — realized; % returns) on cards, the asset detail, and the cartera
summary; valuation **history** via `valuation` movements (amount 0, cash
unaffected); and a **Patrimonio neto** card on `/activos` = liquid global balance
+ investments value (FX-normalized).

**Phase 4 — Virtual card income/expense & network fees.** ✅ Implemented.
`expense`/`income` movements for spending down or crediting a position directly
(Nexo/Binance-style virtual cards), and a network fee on cross-cartera asset
`move`s so the destination receives the net amount. See §14.

**Phase 5 — Dual Investments.** ✅ Implemented.
Binance-style structured product: lock a slice of a crypto position into a
fixed-term contract, settle manually (principal + yield stay put or convert
to a counter currency at the strike price), optionally auto-compound into a
new cycle. See §15.

> **Decision change:** the originally-listed *opt-in `impacts_balance` for
> investment accounts* was **dropped**. It doesn't integrate cleanly with the
> transaction-based global balance — flipping a cartera to `impacts_balance=true`
> would only stop deposits from reducing the balance, without adding asset value
> (holdings aren't transactions). Net worth is instead a **dedicated computation**
> (liquid + investments value), which is correct and avoids double-counting since
> deposits already leave the liquid perimeter. A full Net-Worth card on the main
> dashboard remains a separate future feature.

---

## 13. Decisions (locked)

1. **Asset close vs. delete** → **Keep as `status='closed'`.** Fully-sold
   positions are retained to preserve realized P&L and holding history; the
   active view filters them out but reports can include them.
2. **CEDEAR modelling depth** → **`cedear_ratio` + manual current price** for
   Phase 1. No underlying-instrument link in Phase 1.
3. **Movement granularity in Phase 1** → **Build `investment_movements` in
   Phase 1** and write `buy`/`sell` rows from day one, so cash-vs-deployed
   derivation is correct immediately. `conversion`/`swap`/`move` land in Phase 2.
4. **Net Worth card** → **Phase 3.** Out of scope until then; tracked here for
   continuity.
5. **Cost-basis method** → **Weighted average** (one row per account+asset). No
   tax-lot/FIFO tracking; a partial sell removes a proportional slice of
   quantity and cost basis.
6. **Display FX rate** → **Configurable per view, default `crypto`.** Toggle
   `crypto` / `oficial` / `mep`; a display preference only, stored in `settings`,
   affecting no accounting (§5.1).
7. **Asset-mobility ops** (cross-account move + same-platform swap) → **Phase 2.**
8. **Investment transfers are single-currency** (§3.2); currency changes are
   explicit `conversion` movements, never cross-currency transfers.
9. **Atomicity** → compound writes use `SECURITY DEFINER` **RPCs**, not triggers
   (§2, §6.4).
10. **Headline value** → `deployed` = Σ cost basis (capital deployed, stable);
    `total_value` = cash + Σ current value (shown from Phase 1, FX-normalized).
    Their difference is unrealized P&L, surfaced as an explicit overlay in
    Phase 3.
11. **Investment↔investment transfers** → allowed, routed through a dedicated
    `Transf. entre carteras` category with both links `='investment'`; the
    semantics-trigger savings-mislabel guard is **not** modified (§3.3, §9).

---

## 14. Phase 4 — Virtual card income/expense & network fees

**Motivation.** Crypto brokers like Nexo and Binance issue virtual pre-paid
cards that spend directly from a user's fiat/crypto balances and pay cashback.
This requires recording a purchase or a cashback credit against a specific
*position*, something no existing operation modeled (buy/sell/swap/move all
either add/remove cash-for-asset or move an asset unchanged between accounts).

**`expense` (Gasto).** `registerAssetExpense` (`lib/actions/investments.ts`)
reduces `quantity`/`cost_basis_*` proportionally — identical math to `sellAsset`
(fraction of quantity spent, proportional cost basis removed, closes the
position if fully spent) — and writes an `expense` movement via the same
`apply_asset_change` RPC `sellAsset`/`createAsset` already use. `amount_ars`/
`amount_usd` is stored **negative** (so the existing sign-based timeline
coloring shows it like an expense) and `category_id` tags it with a regular
household expense category.

**`income` (Ingreso).** `registerAssetIncome` increases `quantity` only —
`cost_basis_*` is left untouched (the RPC's `COALESCE` keeps the existing
value when the payload omits it), meaning cashback is "free" units at $0 added
cost. `amount_ars`/`amount_usd` is stored **positive** and tagged with a
household income category.

**Why an asset-linked expense/income doesn't touch cash.**
`deriveInvestmentData`'s movement-aggregation loop excludes `expense`/`income`
rows **that have an `asset_id`** from the `cash_ars`/`cash_usd` sum: the value
leaves to/arrives from an external merchant or card network, never the
cartera's own cash pool — unlike `buy`/`sell`, which do move the cartera's
cash. Both operations are restricted to `QUANTITY_ASSET_TYPES` positions only
(real_estate/hard_asset are stated-value, not spendable) and to an
**already-held** position — there is no "create a new asset via cashback" path
(a future extension if cashback ever arrives in a token not already held).

**Realized P&L.** An asset-linked `expense` **is** folded into the existing
`sell` realized-P&L branch (using `Math.abs()` since the stored amount is
negative) — spending an asset at its current value is a disposal, economically
identical to a sale, just paid to a merchant instead of cash. `income` is not
(it's an acquisition, like `buy`).

**Cash-level variant (undeployed fiat).** A virtual card doesn't only spend
specific positions — it can also debit/credit a cartera's **undeployed**
fiat balance (e.g. ARS sitting in a Binance cartera that hasn't been converted
to crypto). `registerCashExpense`/`registerCashIncome` cover this: they insert
an `expense`/`income` movement with **`asset_id = null`** and no
`cost_basis_removed_*` — a plain insert (no RPC needed, there's no compound
asset+movement write to keep atomic, same reasoning as `revalueAsset`'s direct
update). Because `asset_id` is null, `deriveInvestmentData` treats these like
any other cash movement (`buy`/`sell`/`conversion`) and **does** include them
in `cash_ars`/`cash_usd` — `registerCashExpense` checks sufficient cash first,
via the same `getAccountCash` helper `withdrawFromInvestment` uses. Neither
touches the realized-P&L bucket (no asset is disposed of). UI-wise these are
cartera-level actions (`CarteraCardDialog`, alongside Depositar/Retirar/
Convertir in the toolbar), not per-position dropdown items, since there's no
specific asset row to attach them to.

**Network fee on `move`.** Real crypto withdrawals (e.g. USDT via the BSC
network) deduct a network fee, so the destination cartera receives less than
what left the source. `apply_asset_move` was widened to accept independent
`quantity_from` (deducted at the source, unchanged) and `quantity_to` (credited
at the destination = `quantity_from − networkFee`) instead of one shared
quantity for both legs of the paired `move` rows. The destination's cost basis
is scaled by `quantity_to / quantity_from` of the moved cost basis — the
fee's share of cost basis is quietly dropped (an implicit small loss), the same
simplification already used for `swap`/`move` not tracking realized P&L today.

## 15. Phase 5 — Dual Investments

A Binance-style structured product: you lock a slice of a held crypto
position into a fixed-term contract. At settlement (**always a manual
entry** — no automated settlement-price source exists or is planned), the
principal + yield either stay in the original currency or convert to a
counter currency at the strike price, depending on whether the settlement
price crossed the strike. Optionally, the proceeds can be re-locked into a
new cycle at settle time (auto-compound), same pair only.

**Schema.** A new `dual_investments` table, one row per contract:
`source_asset_id` (the position being locked), `direction`
(`buy_low`/`sell_high`), `principal_quantity` +
`principal_cost_basis_ars/usd` (carried out of the source asset at lock
time — stable, never recomputed from live price), `strike_price`, `apy`
(display-only), `counter_coin_id/ticker/name` (display-only, what you'd
receive if exercised), `status` (`pending`/`settling`/`settled`/`cancelled`
— `settling` is a transient value the settle RPC's guarded transition
writes mid-transaction, never externally visible), `exercised`,
`settled_asset_id`/`settled_quantity`/`settled_at`, `rolled_from_id`
(self-FK linking an auto-compound chain). `source_asset_id`/
`settled_asset_id`/`rolled_from_id` are `ON DELETE RESTRICT` — the one
deliberate exception to this module's cascade-everywhere convention, so
deleting a still-referenced asset or a mid-chain contract fails loudly
instead of silently destroying the audit trail.
`investment_movements` gets two new types, `dual_lock`/`dual_settle`
(always `amount_ars = amount_usd = 0` — locking/settling moves quantity and
cost basis between a position and a contract, never cash, same as
`swap`/`move`) and a nullable `dual_investment_id` FK so the unified
Historial timeline can link a movement back to its contract.

**RPCs depart from the blind-absolute-write idiom on purpose.**
`apply_asset_change`/`swap`/`move` all receive an already-computed absolute
value from the TS server action and persist it verbatim, with no
server-side re-derivation. The three new RPCs
(`apply_dual_investment_open/settle/cancel`) do something different: each
takes `SELECT ... FOR UPDATE` on the asset row it's about to write, then
computes the post-write quantity/cost_basis as a plain delta **against that
freshly-locked row itself** (`new_quantity = locked_row.quantity ±
principal`), not against a value the caller read before the lock existed.
This isn't the RPC "deriving business math" in the sense the
[root-cause table](#2-what-broke-last-time-and-the-principles-that-follow)
warns against — no derived state is stored outside this one write, no rows
are generated as a side effect — it's a narrow, deliberate exception that
structurally removes the lost-update window a
precompute-then-compare-and-swap design would otherwise leave open between
the caller's read and the lock being acquired. It also sidesteps a design
dead-end the auto-compound re-lock step would otherwise hit: that step
reduces the *same* asset row the settle merge/create step just wrote,
inside the same transaction, so there is no "value read before the call"
for it to compare against in the first place — computing from the
FOR-UPDATE-locked row itself needs no such prior read.
Every write to an asset row in these three RPCs is preceded, unconditionally
regardless of which side (source, settled/destination, or the restore
target on cancel), by `_assert_can_mutate_asset` +
`_assert_can_mutate_investment_account` — mirroring `apply_asset_swap`'s
symmetric from+to treatment. `created_by`/`updated_by` on every row these
RPCs write is always `auth.uid()` itself, never trusted from a
client-supplied JSONB field (the sibling RPCs are only accidentally safe
from a forged-attribution vector today, because the server action happens
to always pass the same value everywhere — these three enforce it).

**Settlement.** `apply_dual_investment_settle` opens with an atomic guarded
transition (`UPDATE ... SET status='settling' WHERE status='pending'`,
raising if zero rows affected) — mutually exclusive with cancel and with a
double-submit of settle itself, at the DB level. It then merges the
settlement proceeds into the target asset (existing or newly created) and
finalizes `status` to `settled`. Auto-compound (`p_next`) re-locks those
same proceeds into a new `dual_investments` row in the same transaction:
`principal_quantity`/`principal_cost_basis_*` for the new cycle are just
this settlement's own `settled_quantity` and the old row's own
`principal_cost_basis_*` carried forward unchanged (a 100%, same-pair roll
of only this contract's own proceeds — never the target asset's full
post-merge balance, which could include an unrelated pre-existing holding).
`source_asset_id`/`direction`/`counter_*` for the new cycle are
server-derived from the old row + the `exercised` outcome; only
`strike_price`/`apy`/`settlement_date` (genuinely new terms each cycle) come
from the client.

**Cancel reopens a closed asset — the first path in the codebase that does.**
Locking 100% of a source asset's quantity closes it (same as any other
full-fraction reduction). `cancelDualInvestment`'s restore therefore
recomputes `status`/`closed_at` unconditionally from the restored quantity
(`status = 'open'` whenever the restored total is `> 0`) rather than relying
on any "preserve existing status" default — there's no prior convention to
inherit here, since nothing else in this module ever reopens a closed
position.

**Read path.** `deriveInvestmentData` folds each pending contract's
locked value/cost into the same account-summary buckets every other open
position feeds — **symmetrically**: the strike-clamped live estimate goes
into `value_ars/usd`, and the stored `principal_cost_basis_ars/usd` goes
into `cost_ars/usd`, so `pnl()` and `hasDeployed` stay correct across the
contract's whole lifecycle (including auto-compound chains, where the same
principal stays perpetually locked). The value estimate is clamped by the
contract's own `strike_price` and `direction` so it never overstates net
worth past what the contract could actually pay out — using the raw live
price uncapped would look "conservative" (no assumed yield) right up until
the price crosses the strike, at which point it would silently start
overstating. **The two directions are not symmetric**, and treating them as
if they were was the 0.26.2 bug:

- `sell_high` locks the base asset and the strike quotes *that same asset*,
  so the clamp applies directly to its price: `min(live_price, strike)`.
- `buy_low` locks the quote currency (USDT) while the strike quotes the
  **counterparty** you would be assigned (BTC) — a different asset, in
  different units. The locked principal is therefore worth its own spot,
  scaled by the exercise ratio: `principal × source_spot × min(1,
  counter_spot / strike)`. Below the strike you are assigned at the strike,
  so what you receive is worth `counter_spot / strike` of what you locked;
  above it the contract does not exercise and the principal survives intact.
  The earlier `max(live_price, strike)` clamped a ~$1 USDT price against a
  five-figure BTC strike and valued every locked USDT at the strike itself.

`counter_coin_id`/`counter_ticker` are display-only for every other purpose,
but the `buy_low` ratio reads their synced price; when no price is available
(the counterparty field is optional on the form) the ratio is skipped and the
principal is valued at its own spot — exactly the not-exercised case. The
math is a pure function, `resolveDualInvestmentLockedValue` in
`lib/asset-valuation-utils.ts`, unit-tested there rather than living inline
in the `"use server"` module. Both buckets are also exposed separately
as `locked_ars/usd`/`locked_cost_ars/usd` on the account summary — purely
informational breakdowns, **never** re-summed into a total (the existing
`cash_ars + value_ars` total already includes them via the fold). Because
this all happens inside `deriveInvestmentData` itself — not as
post-processing layered onto `getInvestmentOverview`/
`getInvestmentAccountDetail` — the daily valuation snapshot job
(`snapshotInvestmentValuations`, called from every `/api/sync/all-prices`
run) sees the identical number, so the stored snapshot can never diverge
from the live dashboard total. `AssetView` additionally carries
`locked_quantity` (sum of principal across pending contracts referencing
that asset) as a unit-count annotation, distinct from the value-bucket
fields.

**Permissions.** Direct mutations (open/settle/cancel/update) are gated by
`canDirectlyMutateAsset`/`canMutateInvestmentAccount` keyed off the
**source asset's** ownership — never `dual_investments.created_by`, which
is audit metadata only (who clicked the button, not who's allowed to).
`updateDualInvestment` is a direct action mirroring `updateAsset`'s
raw-write pattern exactly, `pending` status only. `deleteDualInvestment`
only allows deleting `settled`/`cancelled` contracts — a still-`pending`
one has real locked value only `cancelDualInvestment`'s atomic restore
knows how to unwind; members go through `requestDeletion`, which
special-cases `dual_investment` to resolve scope via
`source_asset_id → assets.created_by` rather than the generic
resource-table lookup every other resource type uses.
`member_permissions` deliberately does **not** get a `dual_investment`
resource type (it would be a dead enum value — gating always resolves
through the source asset's existing `asset` permission row); neither does
`pending_edits` (no code path ever calls `requestEdit('dual_investment',
…)`, since `updateDualInvestment` never routes through it). Four
independent hardcoded resource-type dispatch tables in this codebase
(admin approval list, member request history, resolved-request
notifications, `resolveDeletion`'s delete-target lookup) are each wired
with a `dual_investment` case; `deleteUser`'s `created_by`/`updated_by`
reassignment list also includes `dual_investments`, matching the
already-shipped treatment of `assets`.

**UI.** `dual-investment-form.tsx` (subscribe — source asset restricted to
held crypto, live "disponible" quantity, direction/strike/APY/counter/
dates), `dual-investment-card.tsx` (pending contracts — clamped estimate,
P&L-estimado line, chain breadcrumb when `rolled_from_id` is set, cancel/
edit affordances; also exports a read-only `DualInvestmentClosedRow` for
settled/cancelled contracts, mirroring the closed-assets `<details>`
pattern), `dual-investment-settle-dialog.tsx` (manual final amount +
currency + asset as ground truth, optional auto-compound toggle). Both
`/activos` and the per-cartera detail page show a "Bloqueado en
inversiones duales" stat next to Efectivo/Desplegado, and a "Nueva
inversión dual" trigger alongside the other cartera-level actions.
