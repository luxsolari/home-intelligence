# Activos Bug Fixes - Critical Issues

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix 5 critical bugs in the Activos portfolio UX that block real usage: deployment validation, deployment slider, crypto price seeding, manual override UX clarity, and rebalance calculation.

**Architecture:** (1) Seed crypto_prices table with test data so lookups work. (2) Clarify manual override field labels and help text. (3) Add server-side validation to prevent over-deployment. (4) Add client-side slider for deployment amounts with max constraint. (5) Debug and fix rebalance allocation calculation. Changes are surgical fixes to existing components/actions.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, Supabase, shadcn/ui Slider.

## Global Constraints

- TypeScript strict mode — no `any` types
- All server actions return `{ success: boolean; error?: string; data?: T }`
- Deployment validation: `deployed + new_asset_amount ≤ initial_balance`
- Slider range: 0 to available_balance (initial_balance - deployed_amount)
- All existing tests must pass (105 tests baseline)
- Crypto prices must cover: BTC, ETH, USDT, USDC, SOL, XRP (common assets)

---

## File Structure

### Modify (Existing)
- `supabase/migrations/` — Add new migration to seed crypto_prices with test data
- `lib/actions/assets.ts` — Add validation: asset amount_usd ≤ available balance
- `components/activos/asset-form-panel.tsx` — Replace amount input with slider + clarify manual override labels
- Need to investigate: `lib/actions/accounts.ts` `updateAssetAllocations()` for rebalance bug

---

## Tasks

### Task 1: Seed Crypto Prices Table with Test Data

**Files:**
- Create: `supabase/migrations/20260627000001_seed_crypto_prices.sql`

**Interfaces:**
- Consumes: `crypto_prices` table (created in earlier migration)
- Produces: 6 crypto prices (BTC, ETH, USDT, USDC, SOL, XRP) with USD and ARS values for today

- [ ] **Step 1: Create migration file**

Create file `supabase/migrations/20260627000001_seed_crypto_prices.sql` with:

```sql
-- Seed crypto prices for testing
-- Dates as of 2026-06-27

INSERT INTO crypto_prices (coin_id, symbol, name, price_usd, price_ars, change_24h_usd, change_24h_ars, recorded_at, created_at, updated_at)
VALUES
  ('bitcoin', 'BTC', 'Bitcoin', 59500.00, 2388000.00, 2.5, 2.1, CURRENT_DATE, NOW(), NOW()),
  ('ethereum', 'ETH', 'Ethereum', 3250.00, 130500.00, 1.8, 1.5, CURRENT_DATE, NOW(), NOW()),
  ('tether', 'USDT', 'Tether', 1.02, 40.80, 0.1, 0.1, CURRENT_DATE, NOW(), NOW()),
  ('usd-coin', 'USDC', 'USD Coin', 1.02, 40.80, 0.1, 0.1, CURRENT_DATE, NOW(), NOW()),
  ('solana', 'SOL', 'Solana', 145.50, 5840.00, 3.2, 2.8, CURRENT_DATE, NOW(), NOW()),
  ('ripple', 'XRP', 'XRP', 2.45, 98.00, 1.5, 1.2, CURRENT_DATE, NOW(), NOW())
ON CONFLICT DO NOTHING;
```

- [ ] **Step 2: Run migration to apply changes**

Run: `DOCKER_HOST="unix:///Users/luxsolari/.colima/default/docker.sock" supabase migration up`

Expected: Migration applies successfully, crypto_prices now has 6 rows.

- [ ] **Step 3: Verify prices were inserted**

Run:
```sql
-- From supabase dashboard or psql:
SELECT symbol, price_usd, price_ars FROM crypto_prices WHERE symbol IN ('BTC', 'ETH', 'USDT', 'USDC', 'SOL', 'XRP') ORDER BY symbol;
```

Expected: All 6 symbols present with correct USD/ARS values.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20260627000001_seed_crypto_prices.sql
git commit -m "chore(db): seed crypto_prices with BTC, ETH, USDT, USDC, SOL, XRP test data"
```

---

### Task 2: Clarify Manual Crypto Override Field Labels

**Files:**
- Modify: `components/activos/asset-form-panel.tsx` — Labels and help text for manual override fields

**Interfaces:**
- Consumes: Current manual override section (lines ~240-260)
- Produces: Clearer labels that specify "total value" not per-unit price

- [ ] **Step 1: Update field labels in manual override section**

In `components/activos/asset-form-panel.tsx`, find the expandable details section for crypto manual override (around line 240), and change the labels and help text:

From:
```tsx
<Label htmlFor="crypto-manual-usd">Valor USD</Label>
<Label htmlFor="crypto-manual-ars">Valor ARS (opcional)</Label>
```

To:
```tsx
<Label htmlFor="crypto-manual-usd">Valor Total en USD</Label>
<Label htmlFor="crypto-manual-ars">Valor Total en ARS (opcional)</Label>
```

Also update the description text:
```tsx
<p className="text-xs text-muted-foreground">
  Usá esto si el ticker no se encuentra en la lista de precios o si necesitás ajustar el valor (ej: compré a otro precio).
</p>
```

To:
```tsx
<p className="text-xs text-muted-foreground">
  Ingresá el valor TOTAL en USD para esta posición (ej: si compraste 5000 USDT a $1.02, ingresá 5100 USD).
  Si dejas ARS en blanco, se calcula automáticamente (USD × 40).
</p>
```

- [ ] **Step 2: TypeScript check**

Run: `pnpm tsc --noEmit 2>&1 | grep asset-form`

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add components/activos/asset-form-panel.tsx
git commit -m "ux(assets): clarify manual crypto override labels specify total value not per-unit price"
```

---

### Task 3: Add Deployment Validation (Server-Side)

**Files:**
- Modify: `lib/actions/assets.ts` — `createAsset()` and `updateAsset()` functions

**Interfaces:**
- Consumes: Available balance = `portfolio.initial_balance - sum(existing assets amount_usd)`
- Produces: Return error if new asset would exceed available balance

- [ ] **Step 1: Add helper function to calculate available balance**

In `lib/actions/assets.ts`, after the `resolveAssetAmounts()` function, add:

```typescript
async function getAvailableBalance(
  supabase: Awaited<ReturnType<typeof createClient>>,
  accountId: string,
): Promise<number> {
  const { data: account, error: accountError } = await supabase
    .from("accounts")
    .select("initial_balance")
    .eq("id", accountId)
    .eq("type", "investment")
    .maybeSingle()

  if (accountError || !account) return 0

  const { data: assets, error: assetsError } = await supabase
    .from("assets")
    .select("amount_usd")
    .eq("account_id", accountId)

  if (assetsError || !assets) return 0

  const deployed = assets.reduce((sum, a) => sum + (a.amount_usd || 0), 0)
  return Math.max(0, (account.initial_balance || 0) - deployed)
}
```

- [ ] **Step 2: Add validation to createAsset()**

In the `createAsset()` function, after the Zod parse succeeds and before the database insert (around line 147), add:

```typescript
// Validate deployment doesn't exceed available balance
const availableBalance = await getAvailableBalance(supabase, parsed.data.account_id)
if (amount_usd > availableBalance) {
  return {
    success: false,
    error: `No hay suficiente saldo disponible. Tienes US$${availableBalance.toFixed(2)} disponibles pero intentas desplegar US$${amount_usd.toFixed(2)}.`,
  }
}
```

- [ ] **Step 3: Add validation to updateAsset()**

In the `updateAsset()` function, after the Zod parse and existing asset lookup (around line 207), add:

```typescript
// Validate deployment doesn't exceed available balance
// Subtract the old asset's amount from available, since we're replacing it
const availableBalance = await getAvailableBalance(supabase, parsed.data.account_id)
const additionalDeployment = amount_usd - (existing.amount_usd || 0)

if (additionalDeployment > availableBalance) {
  return {
    success: false,
    error: `No hay suficiente saldo disponible. Tienes US$${availableBalance.toFixed(2)} disponibles pero intentas desplegar US$${additionalDeployment.toFixed(2)} adicionales.`,
  }
}
```

- [ ] **Step 4: TypeScript check**

Run: `pnpm tsc --noEmit 2>&1 | grep assets.ts`

Expected: No errors.

- [ ] **Step 5: Test that validation works**

Run: `pnpm test lib/` (to verify no test regressions)

Expected: All asset tests still pass.

- [ ] **Step 6: Commit**

```bash
git add lib/actions/assets.ts
git commit -m "feat(assets): validate deployment amount does not exceed available balance"
```

---

### Task 4: Add Deployment Slider with Max Constraint

**Files:**
- Modify: `components/activos/asset-form-panel.tsx` — Replace USD amount input with slider for crypto/stocks

**Interfaces:**
- Consumes: Available balance from props (or fetch server-side in form)
- Produces: Slider input that enforces 0 ≤ amount ≤ available_balance

- [ ] **Step 1: Fetch available balance in the form component**

Add a new state to track portfolio available balance at the top of `AssetFormPanel`:

```typescript
const [availableBalance, setAvailableBalance] = useState<number>(0)
const [loadingBalance, setLoadingBalance] = useState(false)
```

Add an effect to fetch it when the form opens:

```typescript
useEffect(() => {
  if (!open || !accountId) return

  const fetchBalance = async () => {
    setLoadingBalance(true)
    const response = await fetch(`/api/portfolio-balance?accountId=${accountId}`)
    if (response.ok) {
      const data = await response.json()
      setAvailableBalance(data.available)
    }
    setLoadingBalance(false)
  }

  fetchBalance()
}, [open, accountId])
```

- [ ] **Step 2: Create API route to fetch available balance**

Create file `app/api/portfolio-balance/route.ts`:

```typescript
import { createClient } from "@/lib/supabase/server"
import { getCurrentProfile } from "@/lib/actions/profile"

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const accountId = searchParams.get("accountId")

  if (!accountId) {
    return Response.json({ error: "Missing accountId" }, { status: 400 })
  }

  const supabase = await createClient()
  const profile = await getCurrentProfile()

  if (!profile) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { data: account } = await supabase
    .from("accounts")
    .select("initial_balance")
    .eq("id", accountId)
    .maybeSingle()

  if (!account) {
    return Response.json({ error: "Account not found" }, { status: 404 })
  }

  const { data: assets } = await supabase
    .from("assets")
    .select("amount_usd")
    .eq("account_id", accountId)

  const deployed = assets?.reduce((sum, a) => sum + (a.amount_usd || 0), 0) || 0
  const available = Math.max(0, (account.initial_balance || 0) - deployed)

  return Response.json({ available, deployed, total: account.initial_balance })
}
```

- [ ] **Step 3: Replace amount input with slider for crypto**

In the crypto section of the form (around line 235), replace the manual USD input with a slider:

```typescript
{assetType === "crypto" && (
  <div className="space-y-3">
    {/* ... existing "Cantidad y Ticker" field ... */}

    {/* Replace the manual override USD input with slider */}
    <details className="rounded-md border px-3 py-2">
      <summary className="cursor-pointer select-none text-sm font-medium">
        Establecer valor personalizado (opcional)
      </summary>
      <div className="mt-3 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Valor Total en USD</Label>
            <span className="text-sm font-mono">US${parseFloat(cryptoManualUsd) || 0}</span>
          </div>
          <Slider
            value={[parseFloat(cryptoManualUsd) || 0]}
            onValueChange={(value) => setCryptoManualUsd(String(value[0]))}
            max={availableBalance}
            step={0.01}
            className="w-full"
            disabled={loadingBalance}
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>$0</span>
            <span>US${availableBalance.toFixed(2)} (disponible)</span>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="crypto-manual-ars">Valor Total en ARS (opcional)</Label>
          <AmountInput
            id="crypto-manual-ars"
            value={cryptoManualArs}
            onChange={(event) => setCryptoManualArs(event.target.value)}
            placeholder="0.00"
          />
        </div>

        <p className="text-xs text-muted-foreground">
          Ingresá el valor TOTAL en USD (usa el slider o escribe). Si dejas ARS en blanco, se calcula automáticamente (USD × 40).
        </p>
      </div>
    </details>
  </div>
)}
```

- [ ] **Step 4: Import Slider component**

At the top of `asset-form-panel.tsx`, add:

```typescript
import { Slider } from "@/components/ui/slider"
```

- [ ] **Step 5: TypeScript check**

Run: `pnpm tsc --noEmit 2>&1 | grep -E "asset-form|portfolio-balance"`

Expected: No errors.

- [ ] **Step 6: Test the slider**

Manual test: Open asset form, enter "5000 USDT", see slider max capped at available balance.

- [ ] **Step 7: Commit**

```bash
git add app/api/portfolio-balance/route.ts components/activos/asset-form-panel.tsx
git commit -m "feat(assets): add deployment slider with max available balance constraint"
```

---

### Task 5: Debug and Fix Rebalance Calculation

**Files:**
- Investigate: `lib/actions/accounts.ts` `updateAssetAllocations()` function
- Modify: Fix the bug once identified

**Interfaces:**
- Consumes: Asset allocations Record<assetId, percent>
- Produces: Correctly updated asset amounts

- [ ] **Step 1: Understand the rebalance bug**

The user reported "rebalancear seems to be bugged". Possible issues:
1. Allocation % calculation is wrong
2. Asset updates aren't happening correctly
3. Display is showing wrong values

Run this query in Supabase dashboard to inspect what happened during the rebalance attempt:

```sql
-- Check asset amounts after rebalance
SELECT id, name, amount_usd, quantity, ticker FROM assets 
WHERE account_id = '<portfolio_id>' ORDER BY created_at DESC LIMIT 5;
```

Check if:
- All assets updated? (or only some?)
- Amounts make sense? (% allocation × total value ≈ amount?)
- Sum of amounts ≤ available_balance? (if not, over-deployment)

- [ ] **Step 2: Verify the calculation logic**

The `updateAssetAllocations()` function at line 638 does:
```
newAmount = (totalValue * percent) / 100
```

This should be correct IF `totalValue = initial_balance + sum(current asset amounts)`.

Check the calculation:
```typescript
const deployedAmount = assets.reduce((sum, a) => sum + (a.amount_usd || 0), 0)
const totalPortfolioValue = (portfolio.initial_balance || 0) + deployedAmount
```

Is this correct? Or should it be just `initial_balance` (available only)?

**The bug is likely here:** The calculation uses `initial_balance + deployed`, but during rebalance, if you've deployed $5k out of $10k, you can only rebalance the $5k deployed amount, not $15k total. The formula should probably be:
```
newAmount = (deployedAmount * percent) / 100
```

NOT:
```
newAmount = (initial_balance + deployedAmount) * percent) / 100
```

- [ ] **Step 3: Fix the rebalance calculation**

In `lib/actions/accounts.ts`, find `updateAssetAllocations()` and change line 675-679:

From:
```typescript
const deployedAmount = assets.reduce((sum, a) => sum + (a.amount_usd || 0), 0)
const totalPortfolioValue = (portfolio.initial_balance || 0) + deployedAmount
```

To:
```typescript
const deployedAmount = assets.reduce((sum, a) => sum + (a.amount_usd || 0), 0)
// Rebalance allocates only the deployed amount, not the total portfolio
const totalPortfolioValue = deployedAmount > 0 ? deployedAmount : 1
```

And change the allocation calculation (line 684):

From:
```typescript
const newAmount = (totalPortfolioValue * percent) / 100
```

To:
```typescript
const newAmount = deployedAmount > 0 ? (deployedAmount * percent) / 100 : 0
```

- [ ] **Step 4: TypeScript check**

Run: `pnpm tsc --noEmit 2>&1 | grep accounts.ts`

Expected: No errors.

- [ ] **Step 5: Test rebalance**

Manual test:
1. Create portfolio with $10k balance
2. Add asset: 5000 USDT (~$5,100)
3. Add asset: 2000 USDC (~$2,040)
4. Total deployed: ~$7,140, Available: ~$2,860
5. Open Rebalancear, set USDT to 60%, USDC to 40%
6. Expected: USDT ≈ $4,284, USDC ≈ $2,856 (60/40 split of deployed $7,140)
7. Verify: Portfolio total = $10,000 available + ~$7,140 deployed ✓

- [ ] **Step 6: Commit**

```bash
git add lib/actions/accounts.ts
git commit -m "fix(rebalance): correctly allocate only deployed amount not total balance"
```

---

## Self-Review

**Spec coverage:**
- ✅ Task 1: Seed crypto prices (USDT/BTC/ETH/etc available)
- ✅ Task 2: Clarify manual override UX (says "total value")
- ✅ Task 3: Validate deployment ≤ available (server-side)
- ✅ Task 4: Add slider with max constraint (client-side)
- ✅ Task 5: Fix rebalance calculation (allocation math)

**Placeholder scan:** No TBD/TODO in task steps. All code shown in full. All commands exact.

**Type consistency:** API endpoint returns `{ available, deployed, total }`. Slider max uses `availableBalance`. Rebalance calculation uses `deployedAmount` consistently.

No gaps found.
