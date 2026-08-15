# Activos: dialog keydown leak + derived movement amounts — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the Activos asset-row keydown handler that swallows Space/Enter inside its nested dialogs, and stop requiring a manual ARS/USD amount when registering a Gasto or Ingreso against a quantity-based position that already has a live price.

**Architecture:** Two independent changes.
(1) The row in `assets-list.tsx` is `role="button"` with an `onKeyDown` that intercepts `" "`/`"Enter"`; `AssetActions` renders seven Radix dialogs inside that row's React subtree. Radix portals them to `document.body`, but React synthetic events propagate along the **React tree**, so every keystroke in those dialogs reaches the row handler. Fix: scope the handler to events that originated on the row itself, plus a `stopPropagation` barrier on the actions cell.
(2) Extract the unit-price precedence already implemented inside `computeAssetCurrentValue` into a pure, tested `lib/asset-valuation-utils.ts`, surface the resolved price on `AssetView.live_unit_price`, and let `registerAssetExpense`/`registerAssetIncome` derive `amount_ars`/`amount_usd` from `quantity × live price` when the caller omits an explicit amount. The client hides the amount fields behind an "override" toggle when a live price exists, and shows them required when it doesn't.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, Radix UI (shadcn), Zod, Supabase, Vitest.

## Global Constraints

- Comments in **Spanish** (team language). Code identifiers stay English.
- No `any` types. Use types from `lib/types.ts`.
- Server Actions validate with Zod and return `{ success, error?, data? }`.
- Pure logic goes in `lib/*-utils.ts` with a colocated `*.test.ts` — the existing pattern (`lib/investment-transfer-utils.ts`, `lib/account-balance-utils.ts`). Server actions in `lib/actions/` stay untested (Supabase-coupled).
- Date-only fields are `YYYY-MM-DD` strings; never `new Date()` on them. Run `pnpm lint:dates` after touching date code.
- Version bump: `0.24.0` → **`0.25.0`** (minor — contains a `feat:`). Bump `APP_VERSION` in `lib/changelog.ts`, `version` in `package.json`, and add entries to `lib/changelog.ts` `CHANGELOG` **and** root `CHANGELOG.md`.
- Responsive-first: any new dialog markup must hold up from large desktop down to mobile.
- **Behavior-preservation constraint for Task 2:** `computeAssetCurrentValue` must return byte-identical results after refactoring. The precedence it encodes today, per type:
  - `crypto` → synced crypto price (USD) → else cost basis. **Never** falls back to `current_unit_price_*`.
  - `real_estate` / `hard_asset` → `stated_value_*` → else cost basis. No unit price at all.
  - `stock` / `cedear` / `fci` / `bond` → `market_prices` row (ARS) → `current_unit_price_usd` (USD) → `current_unit_price_ars` (ARS) → else cost basis.
  - `fci` looks its market price up by `asset.name`; the others by `asset.ticker`.

---

## File Structure

| File | Responsibility |
|---|---|
| `lib/asset-valuation-utils.ts` (**create**) | Canonical `QUANTITY_ASSET_TYPES`; pure `resolveAssetUnitPrice()` (precedence table above) and `resolveMovementAmount()` (override-or-derive). No Supabase, no React. |
| `lib/asset-valuation-utils.test.ts` (**create**) | Vitest coverage for both pure functions, including the `unit price × quantity === current value` invariant. |
| `lib/types.ts` | Add `LiveUnitPrice` interface; add `live_unit_price` to `AssetView`. |
| `lib/actions/investments.ts` | Delegate unit-price resolution to the new util; populate `live_unit_price` on every `AssetView`; make amount fields optional in the two Zod schemas; derive amounts server-side. |
| `components/activos/constants.ts` | Re-export `QUANTITY_ASSET_TYPES` from the util instead of redefining it. |
| `components/activos/assets-list.tsx` | Bug #1: scope the row `onKeyDown`; add a keydown barrier on the actions cell. |
| `components/activos/asset-actions.tsx` | Gasto/Ingreso dialogs: derived-value preview + override toggle; manual fields when no live price. |
| `lib/changelog.ts`, `CHANGELOG.md`, `package.json` | Version 0.25.0 + release notes. |

---

### Task 1: Fix the Space/Enter leak from portaled dialogs

Standalone and shippable on its own. No test infrastructure exists for React components in this repo (no jsdom, no `@testing-library/react`), and adding it is out of scope — this task is verified in the browser.

**Files:**
- Modify: `components/activos/assets-list.tsx:79-91` (row handler) and `:106` (actions cell)

**Interfaces:**
- Consumes: nothing from other tasks.
- Produces: nothing other tasks rely on.

- [ ] **Step 1: Reproduce in the browser (proves the bug is real before touching it)**

Start the local stack and dev server, then log in:

```bash
pnpm dev
```

Navigate to `/activos`, open a cartera with at least one crypto/stock position, click the `⋯` menu on a position row → **Gasto**. Click into "Cantidad gastada" and press the space bar.

Expected (buggy): no space character is typed, and the asset detail modal opens over the Gasto dialog. Also press Enter in that field — expected (buggy): the form does not submit and the detail modal opens instead.

If the local Supabase stack is not running, start it first (see CLAUDE.md → Local Development Setup; on Colima the `DOCKER_HOST` prefix is required).

- [ ] **Step 2: Scope the row handler to its own element**

In `components/activos/assets-list.tsx`, replace the `onKeyDown` prop on the `<TableRow>` (currently lines 85-90) with:

```tsx
                        onKeyDown={(event) => {
                          // Los diálogos de AssetActions se renderizan dentro de esta fila.
                          // Aunque Radix los portalea al <body>, los eventos de React siguen
                          // burbujeando por el árbol de componentes, no por el DOM: sin este
                          // guard, un espacio tipeado en cualquier input del diálogo abriría
                          // el detalle del activo y se comería la tecla.
                          if (event.target !== event.currentTarget) return
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault()
                            onSelect(asset)
                          }
                        }}
```

- [ ] **Step 3: Add a keydown barrier on the actions cell**

Same file, line 106. The cell already stops click propagation; extend it to keydown so anything re-nested there in the future is insulated too (defensa en profundidad):

```tsx
                        <TableCell
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
```

- [ ] **Step 4: Verify in the browser**

Reload `/activos`, reopen the **Gasto** dialog from a position's `⋯` menu.

Expected, all of which must hold:
1. Space types a space in the "Notas" field and does nothing harmful in the numeric fields.
2. Enter in a text field submits the form instead of opening the detail modal.
3. The asset detail modal does **not** open while a dialog is up.
4. Clicking a row (not the `⋯` cell) still opens the asset detail modal.
5. Focusing a row with Tab and pressing Space/Enter still opens the detail modal — the keyboard affordance must survive the fix.

Repeat check 1 for the **Ingreso**, **Vender**, and **Comprar más** dialogs.

- [ ] **Step 5: Run lint and tests**

```bash
pnpm lint && pnpm test
```

Expected: both pass.

- [ ] **Step 6: Commit**

```bash
git add components/activos/assets-list.tsx
git commit -m "fix: stop dialog keystrokes from triggering the asset row handler"
```

---

### Task 2: Extract a pure, tested unit-price resolver

Pure refactor plus new logic. No behavior change ships in this task — `computeAssetCurrentValue` must produce identical output.

**Files:**
- Create: `lib/asset-valuation-utils.ts`
- Create: `lib/asset-valuation-utils.test.ts`
- Modify: `lib/types.ts` (add `LiveUnitPrice`)
- Modify: `lib/actions/investments.ts:51` (drop the local `QUANTITY_ASSET_TYPES`), `:246-284` (`computeAssetCurrentValue`)
- Modify: `components/activos/constants.ts:36` (re-export instead of redefine)

**Interfaces:**
- Consumes: `AssetType` from `lib/types.ts`.
- Produces, for Tasks 3 and 4:
  - `LiveUnitPrice` = `{ currency: "ARS" | "USD"; price: number }` (exported from `lib/types.ts`)
  - `QUANTITY_ASSET_TYPES: AssetType[]`
  - `resolveAssetUnitPrice(type: AssetType, candidates: UnitPriceCandidates): LiveUnitPrice | null`
  - `UnitPriceCandidates` = `{ cryptoPriceUsd?: number | null; marketPriceArs?: number | null; manualUnitPriceUsd?: number | null; manualUnitPriceArs?: number | null }`
  - `resolveMovementAmount(quantity: number, livePrice: LiveUnitPrice | null, override?: MovementAmount | null): MovementAmount | null`
  - `MovementAmount` = `{ currency: "ARS" | "USD"; amount: number }`

- [ ] **Step 1: Add the `LiveUnitPrice` type**

In `lib/types.ts`, immediately above the `AssetView` interface (currently line 402):

```ts
/** Precio unitario vigente de un activo, en la moneda en que se cotiza. */
export interface LiveUnitPrice {
  currency: "ARS" | "USD"
  price: number
}
```

- [ ] **Step 2: Write the failing tests**

Create `lib/asset-valuation-utils.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import {
  QUANTITY_ASSET_TYPES,
  resolveAssetUnitPrice,
  resolveMovementAmount,
} from "./asset-valuation-utils"
import type { LiveUnitPrice } from "./types"

describe("QUANTITY_ASSET_TYPES", () => {
  it("incluye solo los tipos que se miden por cantidad", () => {
    expect(QUANTITY_ASSET_TYPES).toEqual(["crypto", "stock", "cedear", "fci", "bond"])
  })
})

describe("resolveAssetUnitPrice", () => {
  it("usa el precio cripto sincronizado, en USD", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: 65000 })).toEqual({
      currency: "USD",
      price: 65000,
    })
  })

  it("no cae al precio manual para cripto (espeja computeAssetCurrentValue)", () => {
    expect(
      resolveAssetUnitPrice("crypto", { manualUnitPriceUsd: 100, manualUnitPriceArs: 200 }),
    ).toBeNull()
  })

  it("devuelve null para cripto sin precio sincronizado", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: null })).toBeNull()
  })

  it("ignora precios no positivos", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: 0 })).toBeNull()
    expect(resolveAssetUnitPrice("stock", { marketPriceArs: -5 })).toBeNull()
  })

  it("prioriza el precio de mercado en ARS para activos bursátiles", () => {
    expect(
      resolveAssetUnitPrice("stock", { marketPriceArs: 1500, manualUnitPriceUsd: 9 }),
    ).toEqual({ currency: "ARS", price: 1500 })
  })

  it("cae al precio manual en USD cuando no hay precio de mercado", () => {
    expect(
      resolveAssetUnitPrice("cedear", { manualUnitPriceUsd: 9, manualUnitPriceArs: 8000 }),
    ).toEqual({ currency: "USD", price: 9 })
  })

  it("cae al precio manual en ARS como última opción", () => {
    expect(resolveAssetUnitPrice("bond", { manualUnitPriceArs: 8000 })).toEqual({
      currency: "ARS",
      price: 8000,
    })
  })

  it("devuelve null para tipos de valor declarado", () => {
    expect(resolveAssetUnitPrice("real_estate", { marketPriceArs: 1000 })).toBeNull()
    expect(resolveAssetUnitPrice("hard_asset", { manualUnitPriceUsd: 1000 })).toBeNull()
  })
})

describe("resolveMovementAmount", () => {
  const price: LiveUnitPrice = { currency: "USD", price: 2 }

  it("deriva cantidad × precio cuando no hay override", () => {
    expect(resolveMovementAmount(3, price)).toEqual({ currency: "USD", amount: 6 })
  })

  it("respeta el override manual por encima del precio en vivo", () => {
    expect(resolveMovementAmount(3, price, { currency: "ARS", amount: 5000 })).toEqual({
      currency: "ARS",
      amount: 5000,
    })
  })

  it("acepta un override en cero (gasto sin valor fiat)", () => {
    expect(resolveMovementAmount(3, price, { currency: "USD", amount: 0 })).toEqual({
      currency: "USD",
      amount: 0,
    })
  })

  it("devuelve null sin precio en vivo ni override", () => {
    expect(resolveMovementAmount(3, null)).toBeNull()
  })

  it("acepta un override cuando no hay precio en vivo", () => {
    expect(resolveMovementAmount(3, null, { currency: "ARS", amount: 100 })).toEqual({
      currency: "ARS",
      amount: 100,
    })
  })
})
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
pnpm test lib/asset-valuation-utils.test.ts
```

Expected: FAIL — `Failed to resolve import "./asset-valuation-utils"`.

- [ ] **Step 4: Write the implementation**

Create `lib/asset-valuation-utils.ts`:

```ts
import type { AssetType, LiveUnitPrice } from "@/lib/types"

/** Tipos que se miden por cantidad × precio unitario (vs. valor declarado). */
export const QUANTITY_ASSET_TYPES: AssetType[] = ["crypto", "stock", "cedear", "fci", "bond"]

/** Precios candidatos para un activo, ya resueltos por el llamador. */
export interface UnitPriceCandidates {
  /** Precio cripto sincronizado (crypto_prices), en USD. */
  cryptoPriceUsd?: number | null
  /** Precio de mercado sincronizado (market_prices), en ARS. */
  marketPriceArs?: number | null
  /** Precio cargado a mano en el activo vía Revaluar. */
  manualUnitPriceUsd?: number | null
  manualUnitPriceArs?: number | null
}

/** Monto fiat de un movimiento sobre una posición. */
export interface MovementAmount {
  currency: "ARS" | "USD"
  amount: number
}

function positive(value: number | null | undefined): number | null {
  return value != null && value > 0 ? value : null
}

/**
 * Precio unitario vigente de un activo, o null si no hay ninguno disponible.
 *
 * Espeja exactamente la precedencia de computeAssetCurrentValue en
 * lib/actions/investments.ts, de modo que se cumpla la invariante
 * `precio × cantidad === valor actual` siempre que el resultado no sea null:
 * - cripto → solo el precio sincronizado; nunca el precio manual.
 * - inmuebles / activos físicos → sin precio unitario (usan valor declarado).
 * - bursátiles → precio de mercado (ARS) → manual USD → manual ARS.
 */
export function resolveAssetUnitPrice(
  type: AssetType,
  candidates: UnitPriceCandidates,
): LiveUnitPrice | null {
  if (type === "crypto") {
    const usd = positive(candidates.cryptoPriceUsd)
    return usd != null ? { currency: "USD", price: usd } : null
  }

  if (!QUANTITY_ASSET_TYPES.includes(type)) return null

  const marketArs = positive(candidates.marketPriceArs)
  if (marketArs != null) return { currency: "ARS", price: marketArs }

  const manualUsd = positive(candidates.manualUnitPriceUsd)
  if (manualUsd != null) return { currency: "USD", price: manualUsd }

  const manualArs = positive(candidates.manualUnitPriceArs)
  if (manualArs != null) return { currency: "ARS", price: manualArs }

  return null
}

/**
 * Monto fiat de un movimiento: el override manual si existe, si no la
 * derivación cantidad × precio en vivo. Null cuando no hay ninguno de los dos
 * — el llamador debe rechazar la operación y pedir el monto a mano.
 */
export function resolveMovementAmount(
  quantity: number,
  livePrice: LiveUnitPrice | null,
  override?: MovementAmount | null,
): MovementAmount | null {
  if (override) return override
  if (!livePrice) return null
  return { currency: livePrice.currency, amount: quantity * livePrice.price }
}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
pnpm test lib/asset-valuation-utils.test.ts
```

Expected: PASS, 14 tests.

- [ ] **Step 6: Refactor `computeAssetCurrentValue` to use the resolver**

In `lib/actions/investments.ts`, delete the local constant on line 51:

```ts
const QUANTITY_ASSET_TYPES: AssetType[] = ["crypto", "stock", "cedear", "fci", "bond"]
```

and import from the util instead, alongside the existing imports (after line 23):

```ts
import {
  QUANTITY_ASSET_TYPES,
  resolveAssetUnitPrice,
  resolveMovementAmount,
} from "@/lib/asset-valuation-utils"
```

Add `LiveUnitPrice` to the existing `import type { ... } from "@/lib/types"` block (lines 24-42).

Then replace the whole body of `computeAssetCurrentValue` (lines 246-284) with:

```ts
/** Precio de mercado sincronizado de un activo bursátil, en ARS. */
function getMarketUnitPriceArs(asset: Asset, marketPrices: MarketPriceMaps): number | null {
  // Los FCI se buscan por nombre de fondo; el resto, por ticker.
  const symbol = asset.type === "fci" ? asset.name : asset.ticker
  if (!symbol) return null
  const live = marketPrices.get(marketPriceKey(asset.type, symbol))
  return live ? Number(live.price_ars) : null
}

/** Precio unitario vigente de un activo, o null si cotiza por valor declarado o no hay precio. */
function getAssetUnitPrice(
  asset: Asset,
  prices: CryptoPriceMaps,
  marketPrices: MarketPriceMaps,
): LiveUnitPrice | null {
  return resolveAssetUnitPrice(asset.type, {
    cryptoPriceUsd: getCryptoUnitPriceUsd(asset, prices),
    marketPriceArs: getMarketUnitPriceArs(asset, marketPrices),
    manualUnitPriceUsd: asset.current_unit_price_usd,
    manualUnitPriceArs: asset.current_unit_price_ars,
  })
}

/** Current value of an open position, placed in its native currency bucket. */
function computeAssetCurrentValue(
  asset: Asset,
  prices: CryptoPriceMaps,
  marketPrices: MarketPriceMaps,
): { value_ars: number; value_usd: number } {
  const costFallback = {
    value_ars: Number(asset.cost_basis_ars),
    value_usd: Number(asset.cost_basis_usd),
  }

  if (asset.type === "real_estate" || asset.type === "hard_asset") {
    const ars = Number(asset.stated_value_ars ?? 0)
    const usd = Number(asset.stated_value_usd ?? 0)
    if (ars || usd) return { value_ars: ars, value_usd: usd }
    return costFallback
  }

  const qty = Number(asset.quantity ?? 0)
  const unit = getAssetUnitPrice(asset, prices, marketPrices)
  if (unit && qty) {
    return unit.currency === "USD"
      ? { value_ars: 0, value_usd: unit.price * qty }
      : { value_ars: unit.price * qty, value_usd: 0 }
  }
  return costFallback
}
```

Note `getMarketUnitPriceArs` and `getAssetUnitPrice` must be declared **after** `getCryptoUnitPriceUsd` (line 236) and `marketPriceKey` (line 231), both of which already exist above.

- [ ] **Step 7: Point `components/activos/constants.ts` at the shared list**

Replace line 36 of `components/activos/constants.ts`:

```ts
/** Tipos con cantidad × precio (vs. valor declarado). */
export const QUANTITY_ASSET_TYPES: AssetType[] = ["crypto", "stock", "cedear", "fci", "bond"]
```

with a re-export, so there is one definition in the codebase:

```ts
/** Tipos con cantidad × precio (vs. valor declarado). Definición única en lib/asset-valuation-utils. */
export { QUANTITY_ASSET_TYPES } from "@/lib/asset-valuation-utils"
```

If `AssetType` becomes an unused import in that file after the change, remove it from the import on line 1.

- [ ] **Step 8: Verify nothing regressed**

```bash
pnpm test && pnpm lint && pnpm build
```

Expected: all pass. Then load `/activos` in the browser and confirm every position's USD/ARS column shows the same figures as before the refactor — spot-check one crypto position, one stock/CEDEAR, and one inmueble.

- [ ] **Step 9: Commit**

```bash
git add lib/asset-valuation-utils.ts lib/asset-valuation-utils.test.ts lib/types.ts lib/actions/investments.ts components/activos/constants.ts
git commit -m "refactor: extract asset unit-price resolution into a tested util"
```

---

### Task 3: Surface the live price and derive movement amounts server-side

**Files:**
- Modify: `lib/types.ts` (`AssetView`, currently lines 402-407)
- Modify: `lib/actions/investments.ts:477-483` (`AssetView` construction), `:1381-1389` + `:1396-1468` (`registerAssetExpense`), `:1470-1478` + `:1485-1540` (`registerAssetIncome`)

**Interfaces:**
- Consumes: `resolveAssetUnitPrice`, `resolveMovementAmount`, `LiveUnitPrice`, `getAssetUnitPrice` from Task 2.
- Produces, for Task 4:
  - `AssetView.live_unit_price: LiveUnitPrice | null`
  - `registerAssetExpense({ assetId, quantitySpent, spendCurrency?, spendAmount?, categoryId, date, notes })` — `spendCurrency`/`spendAmount` now optional/nullable, supplied together or not at all.
  - `registerAssetIncome({ assetId, quantityReceived, valueCurrency?, valueAmount?, categoryId, date, notes })` — same.

- [ ] **Step 1: Add `live_unit_price` to `AssetView`**

In `lib/types.ts`, inside the `AssetView` interface (lines 402-407):

```ts
export interface AssetView extends Asset {
  current_value_ars: number
  current_value_usd: number
  /** Precio unitario vigente, o null si cotiza por valor declarado o no hay precio sincronizado. Cumple `price × quantity === current_value_*`. */
  live_unit_price: LiveUnitPrice | null
  /** Sum of principal_quantity across this asset's pending dual investments — a unit-count annotation, distinct from the value-bucket locked_ars/usd fields on the account summary. */
  locked_quantity: number
}
```

- [ ] **Step 2: Populate it wherever an `AssetView` is built**

`lib/actions/investments.ts` builds `AssetView` in exactly one place (line 477). Update it:

```ts
  for (const raw of assetById.values()) {
    const value = computeAssetCurrentValue(raw, prices, marketPrices)
    const view: AssetView = {
      ...raw,
      current_value_ars: value.value_ars,
      current_value_usd: value.value_usd,
      live_unit_price: getAssetUnitPrice(raw, prices, marketPrices),
      locked_quantity: lockedQuantityByAsset.get(raw.id) ?? 0,
    }
```

- [ ] **Step 3: Run the build to catch any other construction site**

```bash
pnpm build
```

Expected: PASS. If TypeScript reports a missing `live_unit_price` anywhere else, add it there with the same `getAssetUnitPrice(...)` call. (Note `next.config` ignores TS errors during build — so also run `pnpm exec tsc --noEmit` and treat *new* errors mentioning `live_unit_price` as blocking.)

- [ ] **Step 4: Make the amount optional in both Zod schemas**

`lib/actions/investments.ts`, replace `assetExpenseSchema` (lines 1381-1389):

```ts
const assetExpenseSchema = z.object({
  assetId: z.string().uuid(),
  quantitySpent: z.number().positive(),
  // Opcionales: si no vienen, el monto se deriva de cantidad × precio en vivo.
  // Sirven como override cuando la operación se liquidó a un precio distinto al spot.
  spendCurrency: z.enum(["ARS", "USD"]).nullable().optional(),
  spendAmount: z.number().nonnegative().nullable().optional(),
  categoryId: z.string().uuid(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})
```

and `assetIncomeSchema` (lines 1470-1478):

```ts
const assetIncomeSchema = z.object({
  assetId: z.string().uuid(),
  quantityReceived: z.number().positive(),
  // Opcionales: si no vienen, el valor se deriva de cantidad × precio en vivo.
  valueCurrency: z.enum(["ARS", "USD"]).nullable().optional(),
  valueAmount: z.number().nonnegative().nullable().optional(),
  categoryId: z.string().uuid(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})
```

- [ ] **Step 5: Derive the amount inside `registerAssetExpense`**

In `registerAssetExpense`, after the quantity check (currently line 1424, right after the `"No podés gastar más cantidad de la que tenés"` guard), insert:

```ts
    // Monto fiat: override manual si vino, si no cantidad × precio en vivo.
    const [prices, marketPrices] = await Promise.all([getCryptoPriceMaps(), getMarketPriceMaps()])
    const override =
      d.spendCurrency != null && d.spendAmount != null
        ? { currency: d.spendCurrency, amount: d.spendAmount }
        : null
    const spend = resolveMovementAmount(
      d.quantitySpent,
      getAssetUnitPrice(a, prices, marketPrices),
      override,
    )
    if (!spend) {
      return {
        success: false,
        error: "Sin precio sincronizado para este activo: ingresá el monto del gasto a mano",
      }
    }
```

Then replace the two amount lines in the `movement` object (currently lines 1445-1446):

```ts
      amount_ars: spend.currency === "ARS" ? -spend.amount : 0,
      amount_usd: spend.currency === "USD" ? -spend.amount : 0,
```

- [ ] **Step 6: Derive the amount inside `registerAssetIncome`**

In `registerAssetIncome`, after the account permission check (currently line 1508), insert:

```ts
    // Valor fiat acreditado: override manual si vino, si no cantidad × precio en vivo.
    const [prices, marketPrices] = await Promise.all([getCryptoPriceMaps(), getMarketPriceMaps()])
    const override =
      d.valueCurrency != null && d.valueAmount != null
        ? { currency: d.valueCurrency, amount: d.valueAmount }
        : null
    const value = resolveMovementAmount(
      d.quantityReceived,
      getAssetUnitPrice(a, prices, marketPrices),
      override,
    )
    if (!value) {
      return {
        success: false,
        error: "Sin precio sincronizado para este activo: ingresá el valor recibido a mano",
      }
    }
```

Then replace the two amount lines in the `movement` object (currently lines 1519-1520):

```ts
      amount_ars: value.currency === "ARS" ? value.amount : 0,
      amount_usd: value.currency === "USD" ? value.amount : 0,
```

- [ ] **Step 7: Verify**

```bash
pnpm test && pnpm lint && pnpm build
```

Expected: all pass. The existing UI still sends explicit amounts, so this task must not change any observable behavior yet — confirm by registering one Gasto through the current UI and checking the Historial row shows the same amount you typed.

- [ ] **Step 8: Commit**

```bash
git add lib/types.ts lib/actions/investments.ts
git commit -m "feat: derive asset movement amounts from the live unit price"
```

---

### Task 4: Quantity-only Gasto/Ingreso with an override escape hatch

**Files:**
- Modify: `components/activos/asset-actions.tsx` — state (lines 136-150), `handleExpense` (267-283), `handleIncome` (285-301), Gasto dialog (552-586), Ingreso dialog (588-622)

**Interfaces:**
- Consumes: `AssetView.live_unit_price`, and the now-optional amount arguments on `registerAssetExpense` / `registerAssetIncome` (Task 3).
- Produces: nothing other tasks rely on.

- [ ] **Step 1: Replace the amount state with override state**

In `components/activos/asset-actions.tsx`, replace the Gasto and Ingreso state blocks (lines 136-150) with:

```tsx
  // Precio unitario vigente del activo. Si existe, el monto fiat se deriva de
  // la cantidad y los campos de monto quedan detrás de un override opcional.
  const livePrice = asset.live_unit_price
  const priceCurrency = livePrice?.currency ?? "USD"

  // Gasto (tarjeta virtual)
  const [expenseQty, setExpenseQty] = useState("")
  const [expenseOverride, setExpenseOverride] = useState(false)
  const [expenseCurrency, setExpenseCurrency] = useState<"ARS" | "USD">(priceCurrency)
  const [expenseAmount, setExpenseAmount] = useState("")
  const [expenseCategoryId, setExpenseCategoryId] = useState(expenseCategories[0]?.id ?? "")
  const [expenseDate, setExpenseDate] = useState(todayDateOnly())
  const [expenseNotes, setExpenseNotes] = useState("")

  // Ingreso (cashback tarjeta virtual)
  const [incomeQty, setIncomeQty] = useState("")
  const [incomeOverride, setIncomeOverride] = useState(false)
  const [incomeCurrency, setIncomeCurrency] = useState<"ARS" | "USD">(priceCurrency)
  const [incomeAmount, setIncomeAmount] = useState("")
  const [incomeCategoryId, setIncomeCategoryId] = useState(incomeCategories[0]?.id ?? "")
  const [incomeDate, setIncomeDate] = useState(todayDateOnly())
  const [incomeNotes, setIncomeNotes] = useState("")

  // Sin precio en vivo el monto es obligatorio: no hay de dónde derivarlo.
  const expenseNeedsAmount = livePrice == null || expenseOverride
  const incomeNeedsAmount = livePrice == null || incomeOverride
  const expenseDerived = livePrice != null ? (Number.parseFloat(expenseQty) || 0) * livePrice.price : null
  const incomeDerived = livePrice != null ? (Number.parseFloat(incomeQty) || 0) * livePrice.price : null
```

- [ ] **Step 2: Add a shared formatter for the derived preview**

Still in `asset-actions.tsx`, add this helper just below the `CoinResult` type (line 61):

```tsx
function fmtByCurrency(currency: "ARS" | "USD", amount: number): string {
  return currency === "ARS" ? fmtArs(amount) : fmtUsd(amount)
}
```

- [ ] **Step 3: Send the amount only when it is an override**

Replace the `registerAssetExpense` call inside `handleExpense` (lines 271-279):

```tsx
      const result = await registerAssetExpense({
        assetId: asset.id,
        quantitySpent: Number.parseFloat(expenseQty) || 0,
        spendCurrency: expenseNeedsAmount ? expenseCurrency : null,
        spendAmount: expenseNeedsAmount ? Number.parseFloat(expenseAmount) || 0 : null,
        categoryId: expenseCategoryId,
        date: expenseDate,
        notes: expenseNotes.trim() || null,
      })
```

and the `registerAssetIncome` call inside `handleIncome` (lines 289-297):

```tsx
      const result = await registerAssetIncome({
        assetId: asset.id,
        quantityReceived: Number.parseFloat(incomeQty) || 0,
        valueCurrency: incomeNeedsAmount ? incomeCurrency : null,
        valueAmount: incomeNeedsAmount ? Number.parseFloat(incomeAmount) || 0 : null,
        categoryId: incomeCategoryId,
        date: incomeDate,
        notes: incomeNotes.trim() || null,
      })
```

- [ ] **Step 4: Rework the Gasto dialog body**

Replace the quantity block and the amount/currency grid in the Gasto dialog (lines 557-573) with:

```tsx
            <div className="space-y-2">
              <Label className="text-xs">Cantidad gastada (de {asset.quantity}{asset.ticker ? ` ${asset.ticker}` : ""})</Label>
              <Input type="number" step="0.00000001" min="0" value={expenseQty} onChange={(e) => setExpenseQty(e.target.value)} required />
              {livePrice != null && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-muted-foreground">
                    Valor estimado: {fmtByCurrency(livePrice.currency, expenseDerived ?? 0)}
                    <span className="hidden sm:inline"> · {fmtByCurrency(livePrice.currency, livePrice.price)} por unidad</span>
                  </p>
                  <button
                    type="button"
                    className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    onClick={() => setExpenseOverride((v) => !v)}
                  >
                    {expenseOverride ? "Usar el precio actual" : "Especificar el valor real"}
                  </button>
                </div>
              )}
            </div>
            {expenseNeedsAmount && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs">Moneda del gasto</Label>
                  <Select value={expenseCurrency} onValueChange={(v) => setExpenseCurrency(v as "ARS" | "USD")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="ARS">ARS</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Monto gastado</Label>
                  <Input type="number" step="0.01" min="0" value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} required />
                </div>
                {livePrice == null && (
                  <p className="col-span-2 text-[11px] text-muted-foreground">
                    Sin cotización sincronizada para este activo: ingresá el monto a mano.
                  </p>
                )}
              </div>
            )}
```

- [ ] **Step 5: Rework the Ingreso dialog body**

Replace the quantity block and amount/currency grid in the Ingreso dialog (lines 593-609) with the same structure, wired to the income state:

```tsx
            <div className="space-y-2">
              <Label className="text-xs">Cantidad recibida</Label>
              <Input type="number" step="0.00000001" min="0" value={incomeQty} onChange={(e) => setIncomeQty(e.target.value)} required />
              {livePrice != null && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-muted-foreground">
                    Valor estimado: {fmtByCurrency(livePrice.currency, incomeDerived ?? 0)}
                    <span className="hidden sm:inline"> · {fmtByCurrency(livePrice.currency, livePrice.price)} por unidad</span>
                  </p>
                  <button
                    type="button"
                    className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    onClick={() => setIncomeOverride((v) => !v)}
                  >
                    {incomeOverride ? "Usar el precio actual" : "Especificar el valor real"}
                  </button>
                </div>
              )}
            </div>
            {incomeNeedsAmount && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs">Moneda del valor</Label>
                  <Select value={incomeCurrency} onValueChange={(v) => setIncomeCurrency(v as "ARS" | "USD")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="ARS">ARS</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Valor recibido</Label>
                  <Input type="number" step="0.01" min="0" value={incomeAmount} onChange={(e) => setIncomeAmount(e.target.value)} required />
                </div>
                {livePrice == null && (
                  <p className="col-span-2 text-[11px] text-muted-foreground">
                    Sin cotización sincronizada para este activo: ingresá el valor a mano.
                  </p>
                )}
              </div>
            )}
```

- [ ] **Step 6: Verify in the browser**

```bash
pnpm lint && pnpm test && pnpm build
```

Then, on `/activos/<cartera>`:
1. Open **Gasto** on a crypto position that has a synced price. Confirm there is no amount field, and that typing a quantity updates the "Valor estimado" line live.
2. Submit it. Confirm the Historial row shows `cantidad × precio` as the amount, and the position's quantity dropped by what you entered.
3. Reopen **Gasto**, click **Especificar el valor real**, enter a different amount, submit. Confirm the Historial shows *your* amount, not the derived one.
4. Repeat 1-3 for **Ingreso** on a stock/CEDEAR position — its estimate must be in **ARS**, not USD.
5. Open **Gasto** on a position with no synced price (e.g. a freshly added coin before a sync). Confirm the amount fields are visible, required, and the "Sin cotización sincronizada" note shows.
6. Resize to mobile width (375px) and confirm the dialog and the estimate/override row wrap without overflowing.

- [ ] **Step 7: Commit**

```bash
git add components/activos/asset-actions.tsx
git commit -m "feat: register asset gastos/ingresos by quantity alone when a live price exists"
```

---

### Task 5: Release notes and version bump

**Files:**
- Modify: `package.json:3`, `lib/changelog.ts:15` and the top of its `CHANGELOG` array, `CHANGELOG.md`

**Interfaces:**
- Consumes: the user-visible behavior from Tasks 1 and 4.
- Produces: nothing.

- [ ] **Step 1: Bump the version in both manifests**

`package.json` line 3 → `"version": "0.25.0",`
`lib/changelog.ts` line 15 → `export const APP_VERSION = "0.25.0";`

- [ ] **Step 2: Add the in-app changelog entry**

Insert this object at the **top** of the `CHANGELOG` array in `lib/changelog.ts` (before the `0.24.0` entry, i.e. right after line 19's `[`). User-facing Spanish, no file paths — matching the house style of the surrounding entries:

```ts
  {
    version: "0.25.0",
    date: "2026-08-15",
    title: "Cantidad Justa",
    changes: [
      {
        type: "new",
        title: "Gastos e ingresos sobre una posición se cargan solo con la cantidad",
        description:
          "Al registrar un gasto o un ingreso sobre una posición (por ejemplo, pagar con la tarjeta de una cripto o recibir cashback), ya no hace falta calcular a mano el equivalente en pesos o dólares: alcanza con la cantidad, y el valor se deriva de la cotización vigente del activo. Si la operación se liquidó a un precio distinto al de mercado, “Especificar el valor real” permite cargarlo igual que antes. Los activos que todavía no tienen cotización sincronizada siguen pidiendo el monto a mano.",
      },
      {
        type: "fixed",
        title: "La barra espaciadora cerraba los diálogos de una posición",
        description:
          "En Activos, escribir un espacio dentro de cualquier diálogo de una posición (Gasto, Ingreso, Vender, Comprar más, Swap, Mover, Revaluar) se comía la tecla y abría el detalle del activo por encima. Enter tampoco enviaba el formulario. Los diálogos ahora ignoran las teclas de la fila que los contiene.",
      },
    ],
  },
```

- [ ] **Step 3: Add the developer changelog entry**

In root `CHANGELOG.md`, insert this immediately after the `## [Unreleased]` line (line 13):

```markdown
## [0.25.0] "Cantidad Justa" - 2026-08-15

### New
- **Montos derivados en gastos/ingresos sobre activos** — `registerAssetExpense`/`registerAssetIncome` (`lib/actions/investments.ts`) pasan a tener `spendCurrency`/`spendAmount` y `valueCurrency`/`valueAmount` opcionales: cuando no vienen, el monto fiat se deriva de `cantidad × precio unitario vigente` vía `resolveMovementAmount()`. Cripto deriva en USD (`crypto_prices`); acciones/CEDEARs/FCI/bonos derivan en ARS (`market_prices`, con fallback al precio manual cargado por Revaluar). Sin precio disponible la acción rechaza y la UI pide el monto a mano.
- **`AssetView.live_unit_price`** — Nuevo campo (`LiveUnitPrice | null`) que expone el precio unitario resuelto. Cumple la invariante `price × quantity === current_value_*`, porque `computeAssetCurrentValue()` y el campo salen ahora del mismo resolutor.
- **`lib/asset-valuation-utils.ts`** — Módulo puro y testeado con `resolveAssetUnitPrice()` / `resolveMovementAmount()` y la definición canónica de `QUANTITY_ASSET_TYPES`, que estaba duplicada entre `lib/actions/investments.ts` y `components/activos/constants.ts`.

### Fixed
- **Espacio y Enter se perdían dentro de los diálogos de una posición** — La fila de `components/activos/assets-list.tsx` es `role="button"` con un `onKeyDown` que intercepta `" "`/`"Enter"`, hace `preventDefault()` y abre el modal de detalle; `AssetActions` renderiza sus siete diálogos dentro del subárbol de esa fila. Radix los portalea al `<body>`, pero React propaga los eventos sintéticos por el **árbol de componentes**, no por el DOM, así que cada tecla tipeada en un diálogo llegaba al handler de la fila. El handler ahora solo actúa cuando `event.target === event.currentTarget`, y la celda de acciones corta también la propagación de `keydown` (antes solo la de `click`).
```

- [ ] **Step 4: Verify**

```bash
pnpm lint && pnpm test && pnpm build
```

Expected: all pass. Open the in-app changelog and confirm the 0.25.0 entry renders correctly.

- [ ] **Step 5: Commit**

```bash
git add package.json lib/changelog.ts CHANGELOG.md
git commit -m "chore: bump to 0.25.0 and update changelogs"
```

---

## Out of scope (flagged, not fixed)

- `assets-list.tsx` puts `role="button"` on a `<tr>`, which overrides the implicit `row` role and detaches the cells from the table's accessibility tree. It's a real a11y problem but orthogonal to the reported bug; fixing it means restructuring the row into a cell-level activator. Track separately.
- `transactions-table.tsx`'s `DropdownMenuContent` has no `stopPropagation`; only its individual items do. A click on dropdown padding can bubble to the row and open the transaction detail. Cosmetic, unreported, separate fix.
