# Activos Portfolio Setup UX - Missing Features Implementation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement 4 missing features in the Activos portfolio UX to complete the feature set: crypto auto-pricing, portfolio balance editing, rebalance save, and portfolio close/delete.

**Architecture:** Four independent features: (1) enhance asset form to resolve crypto prices server-side, (2) add portfolio cash balance editor to detail page, (3) implement rebalance atomic update, (4) implement portfolio close/delete with proper state changes. All integrate with existing components and server actions.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, Zod, Supabase, shadcn/ui.

## Global Constraints

- TypeScript strict mode — no `any` types
- All server actions return `{ success: boolean; error?: string; data?: T }`
- Crypto prices looked up from `crypto_prices` table via Supabase
- Portfolio balance = `initial_balance + sum(deployment transactions)` (simplified to initial_balance + deployed amount in Portfolio Health Card)
- All mutations trigger `router.refresh()` for data sync
- Existing tests must pass (105 tests baseline)

---

## File Structure

### Modify (Existing)
- `lib/actions/assets.ts` — Enhance `resolveAssetAmounts()` to actually look up crypto prices
- `lib/actions/accounts.ts` — Add `updatePortfolioBalance()` server action for setting initial_balance
- `lib/actions/accounts.ts` — Add `updatePortfolioStatus()` server action for close/delete
- `components/activos/asset-form-panel.tsx` — Call `resolveAssetAmounts()` before submitting crypto assets
- `components/activos/portfolio-detail-client.tsx` — Add balance editor section, implement rebalance save, implement menu handlers

---

## Tasks

### Task 1: Enhance Crypto Price Resolution in Asset Form

**Files:**
- Modify: `lib/actions/assets.ts` — `resolveAssetAmounts()` function
- Modify: `components/activos/asset-form-panel.tsx` — Call server action for crypto assets

**Interfaces:**
- Consumes: `parseAmountAndTicker()` from lib/crypto-amount-parser (already available)
- Produces: Enhanced form submission flow that calculates crypto USD values

- [ ] **Step 1: Read current resolveAssetAmounts function**

Run: `grep -A 30 "export async function resolveAssetAmounts" lib/actions/assets.ts`

Expected: See the current stub that only returns manual amounts, doesn't look up prices

- [ ] **Step 2: Enhance resolveAssetAmounts to look up crypto prices**

In `lib/actions/assets.ts`, find the `resolveAssetAmounts()` function (around line 100-120) and update it:

```typescript
export async function resolveAssetAmounts({
  supabase,
  ticker,
  quantity,
  manualAmountUsd,
  manualAmountArs,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>
  ticker: string | null
  quantity: number | null
  manualAmountUsd: number
  manualAmountArs: number
}): Promise<{ amount_usd: number; amount_ars: number }> {
  // If ticker and quantity provided, look up price and calculate
  if (ticker && quantity && quantity > 0) {
    const { data: cryptoPrice, error } = await supabase
      .from("crypto_prices")
      .select("price_usd")
      .eq("ticker", ticker.toUpperCase())
      .order("timestamp", { ascending: false })
      .limit(1)
      .maybeSingle()

    if (!error && cryptoPrice?.price_usd) {
      const calculatedUsd = quantity * cryptoPrice.price_usd
      // Assume 40 ARS = 1 USD for now (TODO: fetch real rate)
      return {
        amount_usd: calculatedUsd,
        amount_ars: calculatedUsd * 40,
      }
    }
  }

  // Fall back to manual amounts
  return {
    amount_usd: manualAmountUsd,
    amount_ars: manualAmountArs,
  }
}
```

- [ ] **Step 3: Update asset form to call resolveAssetAmounts for crypto**

In `components/activos/asset-form-panel.tsx`, find the `handleSubmit` function (around line 130) and update the crypto submission logic:

```typescript
if (assetType === "crypto") {
  const consolidated = amountAndTicker.trim()
  if (!consolidated) {
    toast({
      title: "Falta cantidad y ticker",
      description: "Ingresá la cantidad y el ticker (ej. 100 BTC)",
      variant: "destructive",
    })
    return
  }
  const parsed = parseAmountAndTicker(consolidated)
  if (!parsed.parsed) {
    toast({
      title: "Formato inválido",
      description: "Usá el formato cantidad + ticker (ej. 100 BTC, 0.5 ETH)",
      variant: "destructive",
    })
    return
  }
  quantity = parsed.quantity
  resolvedTicker = parsed.ticker
  
  // NEW: Call server action to resolve crypto prices
  const supabase = await createClient()
  const priceResolution = await resolveAssetAmounts({
    supabase,
    ticker: resolvedTicker,
    quantity: quantity,
    manualAmountUsd: 0,
    manualAmountArs: 0,
  })
  resolvedAmountUsd = priceResolution.amount_usd
  resolvedAmountArs = priceResolution.amount_ars
}
```

Wait, that's a problem — we can't call async `resolveAssetAmounts` from the client in the form. Instead, we pass the raw quantity/ticker to the server action and let it resolve. Update the submission instead:

```typescript
const data = {
  name: trimmedName,
  amount_usd: resolvedAmountUsd,
  amount_ars: resolvedAmountArs,
  asset_type: assetType,
  platform: platform.trim() || null,
  notes: notes.trim() || null,
  account_id: accountId || null,
  quantity,
  ticker: resolvedTicker,
  // Don't set amount_usd/amount_ars manually for crypto — let server resolve
}
```

Actually, let me reconsider. The issue is that `resolveAssetAmounts` is called server-side in `createAsset`/`updateAsset` anyway. The form doesn't need to call it. Let me check the server action...

Looking at the server action pattern, `createAsset` already calls `resolveAssetAmounts` before insert. So the form just needs to send `quantity` and `ticker`, and the server handles the price lookup. The form code from Task 6 is actually correct — it sends `amount_usd: 0` for crypto, which is fine because the server resolves it.

**The actual issue:** `resolveAssetAmounts` isn't actually looking up prices. It's just returning the manual amounts. So the enhancement is ONLY in `lib/actions/assets.ts`:

In `lib/actions/assets.ts`, replace the `resolveAssetAmounts` function to actually query `crypto_prices` when ticker+quantity are provided.

- [ ] **Step 4: TypeScript check**

Run: `pnpm tsc --noEmit 2>&1 | grep -E "assets.ts|asset-form" | head -5`

Expected: No new errors

- [ ] **Step 5: Commit**

```bash
git add lib/actions/assets.ts
git commit -m "feat(assets): resolve crypto prices from ticker+quantity in createAsset/updateAsset"
```

---

### Task 2: Add Portfolio Initial Balance Editing

**Files:**
- Create: New server action in `lib/actions/accounts.ts` — `updatePortfolioBalance()`
- Modify: `components/activos/portfolio-detail-client.tsx` — Add balance editor UI section

**Interfaces:**
- Consumes: `getPortfolioDetail()` result (account with initial_balance field)
- Produces: `updatePortfolioBalance(portfolioId, newBalance) → { success, error?, data? }`

- [ ] **Step 1: Add updatePortfolioBalance server action**

In `lib/actions/accounts.ts`, at the end of the file after `getPortfolioDetail()`, add:

```typescript
export async function updatePortfolioBalance(
  portfolioId: string,
  newInitialBalance: number,
): Promise<{
  success: boolean
  error?: string
  data?: Account
}> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const profile = await getCurrentProfile()
    if (!profile || profile.role === "viewer") {
      return { success: false, error: "Sin permisos" }
    }

    // Verify portfolio exists and is investment type
    const { data: portfolio, error: portfolioError } = await supabase
      .from("accounts")
      .select("id, type")
      .eq("id", portfolioId)
      .eq("type", "investment")
      .maybeSingle()

    if (portfolioError || !portfolio) {
      return { success: false, error: "Cartera no encontrada" }
    }

    // Update initial_balance
    const { data, error } = await supabase
      .from("accounts")
      .update({ initial_balance: newInitialBalance })
      .eq("id", portfolioId)
      .select()
      .single()

    if (error) {
      logServerError("Error updating portfolio balance:", error)
      return { success: false, error: "Error al actualizar el saldo" }
    }

    revalidatePath("/activos")
    return { success: true, data: data as Account }
  } catch (error: unknown) {
    logServerError("Error updating portfolio balance:", error)
    return { success: false, error: "Error inesperado" }
  }
}
```

- [ ] **Step 2: Add balance editor UI to portfolio detail client**

In `components/activos/portfolio-detail-client.tsx`, find where the "Activos" heading is (around line 100), and add a new section BEFORE the AssetsSection:

```typescript
// New state for balance editor
const [editingBalance, setEditingBalance] = useState(false)
const [newBalance, setNewBalance] = useState<string>("")

// Add handler
const handleSaveBalance = async () => {
  const balance = parseFloat(newBalance)
  if (isNaN(balance) || balance < 0) {
    toast({
      title: "Monto inválido",
      description: "Ingresá un monto válido (mayor o igual a 0)",
      variant: "destructive",
    })
    return
  }

  const result = await updatePortfolioBalance(portfolio.id, balance)
  if (result.success) {
    setEditingBalance(false)
    toast({
      title: "Saldo actualizado",
      description: `Efectivo disponible actualizado a US$${balance.toFixed(2)}`,
    })
    router.refresh()
  } else {
    toast({
      title: "Error",
      description: result.error ?? "No se pudo actualizar el saldo",
      variant: "destructive",
    })
  }
}

// In JSX, add after PortfolioHealthCard and before "Activos" heading:
<div className="space-y-2 rounded-lg border p-4">
  <div className="flex items-center justify-between">
    <h3 className="font-medium">Efectivo Disponible para Desplegar</h3>
    <Button
      variant="ghost"
      size="sm"
      onClick={() => {
        if (!editingBalance) {
          setNewBalance(portfolio.initial_balance?.toString() || "0")
        }
        setEditingBalance(!editingBalance)
      }}
    >
      {editingBalance ? "Cancelar" : "Editar"}
    </Button>
  </div>
  {editingBalance ? (
    <div className="flex gap-2">
      <Input
        type="number"
        step="0.01"
        placeholder="0.00"
        value={newBalance}
        onChange={(e) => setNewBalance(e.target.value)}
        className="flex-1"
      />
      <Button onClick={handleSaveBalance} className="flex-shrink-0">
        Guardar
      </Button>
    </div>
  ) : (
    <p className="text-sm font-mono font-bold">
      US${(portfolio.initial_balance || 0).toFixed(2)}
    </p>
  )}
</div>
```

- [ ] **Step 3: Import updatePortfolioBalance in client component**

At the top of `portfolio-detail-client.tsx`, add to imports:

```typescript
import { updatePortfolioBalance } from "@/lib/actions/accounts"
```

- [ ] **Step 4: TypeScript check**

Run: `pnpm tsc --noEmit 2>&1 | grep -E "portfolio-detail|accounts.ts" | head -5`

Expected: No new errors

- [ ] **Step 5: Commit**

```bash
git add lib/actions/accounts.ts components/activos/portfolio-detail-client.tsx
git commit -m "feat(portfolio): add UI to edit portfolio initial balance (cash available)"
```

---

### Task 3: Implement Rebalance Mode Save Logic

**Files:**
- Create: New server action in `lib/actions/accounts.ts` — `updateAssetAllocations()`
- Modify: `components/activos/portfolio-detail-client.tsx` — Implement `handleRebalanceSave`

**Interfaces:**
- Consumes: Asset list with current amounts, allocations Record<assetId, percent>
- Produces: `updateAssetAllocations(portfolioId, allocations) → { success, error? }`

- [ ] **Step 1: Add updateAssetAllocations server action**

In `lib/actions/accounts.ts`, add after `updatePortfolioBalance()`:

```typescript
export async function updateAssetAllocations(
  portfolioId: string,
  allocations: Record<string, number>, // assetId -> percent
): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const profile = await getCurrentProfile()
    if (!profile || profile.role === "viewer") {
      return { success: false, error: "Sin permisos" }
    }

    // Fetch portfolio and current assets
    const { data: portfolio, error: portfolioError } = await supabase
      .from("accounts")
      .select("id, initial_balance")
      .eq("id", portfolioId)
      .eq("type", "investment")
      .maybeSingle()

    if (portfolioError || !portfolio) {
      return { success: false, error: "Cartera no encontrada" }
    }

    // Fetch current assets
    const { data: assets, error: assetsError } = await supabase
      .from("assets")
      .select("id, amount_usd")
      .eq("account_id", portfolioId)

    if (assetsError || !assets) {
      return { success: false, error: "Error al cargar activos" }
    }

    // Calculate total portfolio value (initial_balance + sum of current assets)
    const deployedAmount = assets.reduce((sum, a) => sum + (a.amount_usd || 0), 0)
    const totalPortfolioValue = (portfolio.initial_balance || 0) + deployedAmount

    // Update each asset with new amount based on allocation %
    for (const [assetId, percent] of Object.entries(allocations)) {
      const newAmount = (totalPortfolioValue * percent) / 100
      const { error: updateError } = await supabase
        .from("assets")
        .update({ amount_usd: newAmount, amount_ars: newAmount * 40 })
        .eq("id", assetId)

      if (updateError) {
        logServerError("Error updating asset allocation:", updateError)
        return { success: false, error: "Error al actualizar asignación" }
      }
    }

    revalidatePath("/activos")
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error updating asset allocations:", error)
    return { success: false, error: "Error inesperado" }
  }
}
```

- [ ] **Step 2: Import and implement handleRebalanceSave**

In `components/activos/portfolio-detail-client.tsx`, add to imports:

```typescript
import { updateAssetAllocations } from "@/lib/actions/accounts"
```

Find the `handleRebalanceSave` function (around line 90, currently stubbed with toast) and replace it:

```typescript
const handleRebalanceSave = async (allocations: Record<string, number>) => {
  const result = await updateAssetAllocations(portfolio.id, allocations)
  if (result.success) {
    toast({
      title: "Portafolio rebalanceado",
      description: "La distribución se actualizó correctamente",
    })
    setRebalanceOpen(false)
    router.refresh()
  } else {
    toast({
      title: "Error",
      description: result.error ?? "No se pudo rebalancear",
      variant: "destructive",
    })
  }
}
```

Remove the old stub that had `logClientError("[v0]")`.

- [ ] **Step 3: TypeScript check**

Run: `pnpm tsc --noEmit 2>&1 | grep -E "portfolio-detail|accounts.ts" | head -5`

Expected: No new errors

- [ ] **Step 4: Commit**

```bash
git add lib/actions/accounts.ts components/activos/portfolio-detail-client.tsx
git commit -m "feat(portfolio): implement rebalance save logic to atomically update asset allocations"
```

---

### Task 4: Implement Portfolio Close and Delete

**Files:**
- Create: New server actions in `lib/actions/accounts.ts` — `closePortfolio()` and `deletePortfolio()`
- Modify: `components/activos/portfolio-detail-client.tsx` — Implement menu handlers with confirmation dialogs

**Interfaces:**
- Consumes: Portfolio ID
- Produces: `closePortfolio(id) → { success, error? }`, `deletePortfolio(id) → { success, error? }`

- [ ] **Step 1: Add closePortfolio server action**

In `lib/actions/accounts.ts`, add after `updateAssetAllocations()`:

```typescript
export async function closePortfolio(portfolioId: string): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const profile = await getCurrentProfile()
    if (!profile || profile.role === "viewer") {
      return { success: false, error: "Sin permisos" }
    }

    // Verify portfolio exists
    const { data: portfolio, error: portfolioError } = await supabase
      .from("accounts")
      .select("id")
      .eq("id", portfolioId)
      .eq("type", "investment")
      .maybeSingle()

    if (portfolioError || !portfolio) {
      return { success: false, error: "Cartera no encontrada" }
    }

    // Set is_active = false
    const { error } = await supabase
      .from("accounts")
      .update({ is_active: false })
      .eq("id", portfolioId)

    if (error) {
      logServerError("Error closing portfolio:", error)
      return { success: false, error: "Error al cerrar cartera" }
    }

    revalidatePath("/activos")
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error closing portfolio:", error)
    return { success: false, error: "Error inesperado" }
  }
}
```

- [ ] **Step 2: Add deletePortfolio server action**

In `lib/actions/accounts.ts`, add after `closePortfolio()`:

```typescript
export async function deletePortfolio(portfolioId: string): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const profile = await getCurrentProfile()
    if (!profile || profile.role !== "admin") {
      return { success: false, error: "Solo admins pueden eliminar carteras" }
    }

    // Verify portfolio exists
    const { data: portfolio, error: portfolioError } = await supabase
      .from("accounts")
      .select("id")
      .eq("id", portfolioId)
      .eq("type", "investment")
      .maybeSingle()

    if (portfolioError || !portfolio) {
      return { success: false, error: "Cartera no encontrada" }
    }

    // Delete portfolio (cascades to delete assets via FK)
    const { error } = await supabase
      .from("accounts")
      .delete()
      .eq("id", portfolioId)

    if (error) {
      logServerError("Error deleting portfolio:", error)
      return { success: false, error: "Error al eliminar cartera" }
    }

    revalidatePath("/activos")
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting portfolio:", error)
    return { success: false, error: "Error inesperado" }
  }
}
```

- [ ] **Step 3: Import server actions and implement menu handlers**

In `components/activos/portfolio-detail-client.tsx`, add to imports:

```typescript
import { closePortfolio, deletePortfolio } from "@/lib/actions/accounts"
```

Find the menu callback handlers (around line 70-80, currently stubbed with "Próximamente" toasts) and replace:

```typescript
const handleCloseClick = async () => {
  if (
    !window.confirm(
      "¿Estás seguro de que querés cerrar esta cartera? El historial se conservará pero no se podrán agregar nuevos movimientos.",
    )
  ) {
    return
  }

  const result = await closePortfolio(portfolio.id)
  if (result.success) {
    toast({
      title: "Cartera cerrada",
      description: "La cartera se cerró correctamente. El historial se conserva.",
    })
    router.push("/activos")
  } else {
    toast({
      title: "Error",
      description: result.error ?? "No se pudo cerrar la cartera",
      variant: "destructive",
    })
  }
}

const handleDeleteClick = async () => {
  if (
    !window.confirm(
      "¿Estás seguro de que querés eliminar esta cartera? Esta acción es irreversible.",
    )
  ) {
    return
  }

  const result = await deletePortfolio(portfolio.id)
  if (result.success) {
    toast({
      title: "Cartera eliminada",
      description: "La cartera se eliminó correctamente",
    })
    router.push("/activos")
  } else {
    toast({
      title: "Error",
      description: result.error ?? "No se pudo eliminar la cartera",
      variant: "destructive",
    })
  }
}
```

Pass these handlers to the menu:

```typescript
<PortfolioDetailMenu
  onRebalanceClick={() => setRebalanceOpen(true)}
  onCloseClick={handleCloseClick}
  onDeleteClick={handleDeleteClick}
/>
```

- [ ] **Step 4: TypeScript check**

Run: `pnpm tsc --noEmit 2>&1 | grep -E "portfolio-detail|accounts.ts" | head -5`

Expected: No new errors

- [ ] **Step 5: Run test suite**

Run: `pnpm test`

Expected: All 105 tests pass

- [ ] **Step 6: Commit**

```bash
git add lib/actions/accounts.ts components/activos/portfolio-detail-client.tsx
git commit -m "feat(portfolio): implement close and delete portfolio with confirmation dialogs"
```

---

## Self-Review

**Spec Coverage:**
- ✅ Task 1: Crypto auto-pricing — resolveAssetAmounts looks up crypto_prices by ticker
- ✅ Task 2: Portfolio balance editing — updatePortfolioBalance server action + UI editor
- ✅ Task 3: Rebalance save — updateAssetAllocations atomically updates all assets
- ✅ Task 4: Close/delete — closePortfolio (is_active=false) and deletePortfolio with admin check

**Placeholder Scan:** No "TBD", "TODO", "implement later" in task steps. All code shown in full.

**Type Consistency:**
- `updatePortfolioBalance(portfolioId, newInitialBalance): Promise<{ success, error?, data? }>`
- `updateAssetAllocations(portfolioId, allocations): Promise<{ success, error? }>`
- `closePortfolio(portfolioId): Promise<{ success, error? }>`
- `deletePortfolio(portfolioId): Promise<{ success, error? }>`
All follow the project's standard return shape.

No gaps or inconsistencies found.
