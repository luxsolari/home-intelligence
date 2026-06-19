# Activos module redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the three critical failures in `/activos` (invisible investment accounts, incorrect deployment transactions, missing cash balances) and add the portfolio strip + per-section cash rows as designed.

**Architecture:** No schema changes. Fix `manageDeploymentTransaction` to produce an expense (not income) and stop updating it on value changes. Fetch investment account balances in the page and thread them down. Add a `PortfolioCard` component for the strip, then rework `AssetsList` to always render portfolio sections and show cash rows.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, shadcn/ui, Tailwind CSS v4, Supabase Server Actions

**Spec:** `docs/superpowers/specs/2026-06-19-activos-redesign.md`

---

## File map

| File | Status | Responsibility |
|------|--------|----------------|
| `lib/actions/assets.ts` | Modify | Fix `manageDeploymentTransaction` — expense not income, no value-change update |
| `components/activos/asset-form.tsx` | Modify | Add `defaultAccountId` prop for per-section shortcut |
| `app/(dashboard)/activos/page.tsx` | Modify | Fetch investment account balances via `getAccountBalances`, pass to `AssetsList` |
| `components/activos/portfolio-card.tsx` | Create | Portfolio strip card: name, totals, cash/deployed split, progress bar, quick actions |
| `components/activos/assets-list.tsx` | Modify | Fix early return, add portfolio strip, add cash rows, add dashed placeholders |

---

## Task 1: Fix `manageDeploymentTransaction` — expense sign + immutable cost

**Files:**
- Modify: `lib/actions/assets.ts:99-163`

The function currently creates an `income` transaction when linking an asset, which double-counts the capital (the transfer-in already added it). It also updates the transaction when the asset value changes — which is wrong because the deployment cost is historical and immutable.

Fix: change `transaction_type` to `"expense"`, and remove the `else if` branch that updates the tx on value changes. Only two cases remain: account changed (delete old + create new) and account unchanged (nothing to do).

- [ ] **Step 1: Edit `lib/actions/assets.ts`**

Replace the entire `manageDeploymentTransaction` function body (lines 109–163) with:

```typescript
async function manageDeploymentTransaction(opts: {
  assetId: string
  assetName: string
  userId: string
  oldAccountId: string | null
  newAccountId: string | null
  newAmountArs: number
  newAmountUsd: number
}) {
  const { assetId, assetName, userId, oldAccountId, newAccountId, newAmountArs, newAmountUsd } = opts

  if (oldAccountId === newAccountId) return

  const admin = createAdminClient()
  const today = new Date()
  const txDate = today.toISOString().split("T")[0]
  const month = today.getMonth() + 1
  const year = today.getFullYear()

  if (oldAccountId) {
    await admin.from("transactions").delete()
      .eq("asset_id", assetId)
      .eq("is_asset_deployment", true)
  }

  if (newAccountId) {
    await admin.from("transactions").insert({
      asset_id:             assetId,
      account_id:           newAccountId,
      category_id:          CATEGORY_ASSET_LINKED,
      transaction_type:     "expense",
      amount_ars:           newAmountArs,
      amount_usd_oficial:   newAmountUsd,
      amount_usd_crypto:    newAmountUsd,
      is_balance_deducting: false,
      is_projected:         false,
      is_asset_deployment:  true,
      transaction_date:     txDate,
      month,
      year,
      description:          `Activo vinculado: ${assetName}`,
      created_by:           userId,
      updated_by:           userId,
    })
  }
}
```

- [ ] **Step 2: Update callers in the same file**

`createAsset` calls `manageDeploymentTransaction` with `oldAmountArs`, `oldAmountUsd`, `newAmountArs`, `newAmountUsd`. Remove `oldAmountArs` and `oldAmountUsd` from the call at line ~202:

```typescript
if (parsed.data.account_id) {
  await manageDeploymentTransaction({
    assetId:      (data as Asset).id,
    assetName:    parsed.data.name,
    userId:       user.id,
    oldAccountId: null,
    newAccountId: parsed.data.account_id,
    newAmountArs: parsed.data.amount_ars,
    newAmountUsd: parsed.data.amount_usd,
  })
}
```

`updateAsset` calls it with all six amounts. Simplify to:

```typescript
await manageDeploymentTransaction({
  assetId:      id,
  assetName:    parsed.data.name,
  userId:       user.id,
  oldAccountId: existing.account_id,
  newAccountId: parsed.data.account_id,
  newAmountArs: parsed.data.amount_ars,
  newAmountUsd: parsed.data.amount_usd,
})
```

- [ ] **Step 3: TypeScript check**

```bash
cd /Users/luxsolari/Dev/v0-libro-gas-fin && npx tsc --noEmit 2>&1 | head -30
```

Expected: no errors related to `manageDeploymentTransaction`.

- [ ] **Step 4: Commit**

```bash
git add lib/actions/assets.ts
git commit -m "fix: deployment transaction is expense (not income), cost is immutable after link"
```

---

## Task 2: Add `defaultAccountId` to `AssetForm`

**Files:**
- Modify: `components/activos/asset-form.tsx:25-29`

When the user clicks "+ Activo" in a specific portfolio section, the form should pre-select that portfolio. Currently there's no `defaultAccountId` prop — the Select always defaults to "none" on create.

- [ ] **Step 1: Add prop to interface and component signature**

In `components/activos/asset-form.tsx`, update the interface and function signature:

```typescript
interface AssetFormProps {
  asset?: Asset
  trigger?: React.ReactNode
  investmentAccounts?: Account[]
  defaultAccountId?: string
}

export function AssetForm({ asset, trigger, investmentAccounts = [], defaultAccountId }: AssetFormProps) {
```

- [ ] **Step 2: Use `defaultAccountId` in the Select**

The account_id Select currently has `defaultValue={asset?.account_id || "none"}`. Change it to:

```tsx
<Select name="account_id" defaultValue={asset?.account_id || defaultAccountId || "none"}>
```

- [ ] **Step 3: TypeScript check**

```bash
cd /Users/luxsolari/Dev/v0-libro-gas-fin && npx tsc --noEmit 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add components/activos/asset-form.tsx
git commit -m "feat: AssetForm accepts defaultAccountId for per-section pre-selection"
```

---

## Task 3: Fetch investment account balances in the page

**Files:**
- Modify: `app/(dashboard)/activos/page.tsx`

The page currently fetches assets and accounts but never fetches account balances. Investment accounts are filtered but their transaction-based cash balances are never passed to `AssetsList`.

- [ ] **Step 1: Add `getAccountBalances` import and call**

In `app/(dashboard)/activos/page.tsx`, update the imports:

```typescript
import { getAssets } from "@/lib/actions/assets"
import { getAccounts, getAccountBalances } from "@/lib/actions/accounts"
import { getCurrentProfile } from "@/lib/actions/profiles"
```

Update the `Promise.all`:

```typescript
const [result, profile, accountsResult] = await Promise.all([
  getAssets(),
  getCurrentProfile(),
  getAccounts(),
])
```

Replace with:

```typescript
const [result, profile, accountsResult] = await Promise.all([
  getAssets(),
  getCurrentProfile(),
  getAccounts(),
])

const investmentAccounts = (accountsResult.data ?? []).filter((a) => a.type === "investment")
const activeInvestmentAccounts = investmentAccounts.filter((a) => a.is_active)
const balancesResult = await getAccountBalances(investmentAccounts)
const accountBalances = balancesResult.balances
```

Remove the duplicate `investmentAccounts` and `activeInvestmentAccounts` lines that currently appear after the Promise.all (around lines 33–34) since they're now defined above.

- [ ] **Step 2: Pass `accountBalances` to `AssetsList`**

Find the `<AssetsList>` call (line 88):

```tsx
<AssetsList assets={assets} isAdmin={isAdmin} investmentAccounts={investmentAccounts} />
```

Replace with:

```tsx
<AssetsList
  assets={assets}
  isAdmin={isAdmin}
  investmentAccounts={investmentAccounts}
  accountBalances={accountBalances}
/>
```

- [ ] **Step 3: TypeScript check**

```bash
cd /Users/luxsolari/Dev/v0-libro-gas-fin && npx tsc --noEmit 2>&1 | head -30
```

Expected: type error on `accountBalances` prop since `AssetsList` doesn't accept it yet — this is expected and will be fixed in Task 5.

- [ ] **Step 4: Commit (after Task 5 fixes the type error)**

Hold — commit together with Task 5.

---

## Task 4: Create `PortfolioCard` component

**Files:**
- Create: `components/activos/portfolio-card.tsx`

This is the card that appears in the horizontally scrollable strip. It shows: portfolio name + color dot, total value in native currency, cash/deployed split (both in native currency), a progress bar (deployed ÷ total), asset count, and two action buttons (+ Activo, ver movimientos).

The `deployed` value is the sum of linked asset amounts in the account's native currency (ARS account → `amount_ars`, USD account → `amount_usd`). The `cash` value comes from `accountBalances[account.id]`.

- [ ] **Step 1: Create the file**

```typescript
"use client"

import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Plus, ArrowUpRight } from "lucide-react"
import type { Account, Asset } from "@/lib/types"

interface PortfolioCardProps {
  account: Account
  cashBalance: number
  assets: Asset[]
  onAddAsset?: () => void
}

function formatAmount(value: number, currency: string) {
  if (currency === "ARS") {
    return `$${value.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })} ARS`
  }
  return `US$${value.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`
}

export function PortfolioCard({ account, cashBalance, assets, onAddAsset }: PortfolioCardProps) {
  const deployed = assets.reduce(
    (sum, a) => sum + (account.currency === "USD" ? a.amount_usd : a.amount_ars),
    0,
  )
  const total = cashBalance + deployed
  const deployedPct = total > 0 ? Math.round((deployed / total) * 100) : 0
  const cashPct = 100 - deployedPct

  return (
    <Card className="flex min-w-[200px] flex-shrink-0 flex-col gap-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-full"
            style={{ backgroundColor: account.color }}
          />
          <span className="truncate text-xs font-semibold uppercase tracking-wide">
            {account.name}
          </span>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
          {onAddAsset && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              title="Agregar activo"
              onClick={onAddAsset}
            >
              <Plus className="h-3 w-3" />
            </Button>
          )}
          <Button variant="ghost" size="icon" className="h-6 w-6" title="Ver movimientos" asChild>
            <Link href={`/cuentas/${account.id}`}>
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </Button>
        </div>
      </div>

      <div className="privacy-sensitive font-mono text-lg font-semibold leading-tight">
        {formatAmount(total, account.currency)}
      </div>

      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px]">
        <span className="text-muted-foreground">Efectivo</span>
        <span className="privacy-sensitive text-right font-mono">
          {formatAmount(cashBalance, account.currency)}
        </span>
        <span className="text-muted-foreground">Desplegado</span>
        <span className="privacy-sensitive text-right font-mono">
          {deployed > 0 ? formatAmount(deployed, account.currency) : "—"}
        </span>
      </div>

      <div className="h-1 overflow-hidden rounded-full bg-border">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${deployedPct}%`, backgroundColor: account.color }}
        />
      </div>

      <div className="flex justify-between text-[10px] text-muted-foreground">
        <span>{cashPct}% efectivo</span>
        <span>{assets.length > 0 ? `${assets.length} activo${assets.length !== 1 ? "s" : ""}` : "sin activos"}</span>
      </div>
    </Card>
  )
}
```

- [ ] **Step 2: TypeScript check**

```bash
cd /Users/luxsolari/Dev/v0-libro-gas-fin && npx tsc --noEmit 2>&1 | head -30
```

Expected: no errors for the new file.

---

## Task 5: Redesign `AssetsList` — fix early return, add portfolio strip, add cash rows

**Files:**
- Modify: `components/activos/assets-list.tsx`

This is the main structural change. Five sub-changes:
1. Fix early return: guard only when `assets.length === 0 && investmentAccounts.length === 0`
2. Add `accountBalances` prop
3. Add portfolio strip above the list (uses `PortfolioCard`)
4. Add cash row (conditional on `balance > 0`) and dashed placeholder to portfolio sections
5. Remove group mode toggle — when investment accounts exist, view is always account-grouped (simplifies the UI since the strip already groups by portfolio)

Actually — keep the group mode toggle. When there are no investment accounts, it defaults to type grouping. When there ARE investment accounts, the default is account grouping and users can switch. This doesn't require removal.

The main section rendering changes apply only to account-mode sections for investment accounts.

- [ ] **Step 1: Add `PortfolioCard` import and update `AssetsListProps`**

At the top of `components/activos/assets-list.tsx`, add:

```typescript
import { PortfolioCard } from "./portfolio-card"
```

Update `AssetsListProps`:

```typescript
interface AssetsListProps {
  assets: Asset[]
  isAdmin?: boolean
  investmentAccounts?: Account[]
  accountBalances?: Record<string, number>
}

export function AssetsList({ assets, investmentAccounts = [], accountBalances = {} }: AssetsListProps) {
```

- [ ] **Step 2: Fix the early return**

Find (line 171–181):

```typescript
if (assets.length === 0) {
  return (
    <Card className="p-12 text-center">
      <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
        <TrendingUp className="h-12 w-12 opacity-20" />
        <p className="text-lg">No hay activos registrados</p>
        <p className="text-sm">Comienza agregando tu primer activo</p>
      </div>
    </Card>
  )
}
```

Change to:

```typescript
if (assets.length === 0 && investmentAccounts.length === 0) {
  return (
    <Card className="p-12 text-center">
      <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
        <TrendingUp className="h-12 w-12 opacity-20" />
        <p className="text-lg">No hay activos registrados</p>
        <p className="text-sm">Comienza agregando tu primer activo</p>
      </div>
    </Card>
  )
}
```

- [ ] **Step 3: Add portfolio strip**

In the `return (...)`, after the header row with the group/view mode toggles and before `<div className="space-y-8">`, add:

```tsx
{/* Portfolio strip */}
{investmentAccounts.length > 0 && (
  <div className="flex gap-3 overflow-x-auto pb-1">
    {investmentAccounts.map((account) => {
      const linkedAssets = assets.filter((a) => a.account_id === account.id)
      return (
        <PortfolioCard
          key={account.id}
          account={account}
          cashBalance={accountBalances[account.id] ?? 0}
          assets={linkedAssets}
        />
      )
    })}
    <PortfolioForm
      trigger={
        <div className="flex min-w-[140px] flex-shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border p-3 text-muted-foreground opacity-60 hover:opacity-80">
          <Plus className="h-5 w-5" />
          <span className="text-xs">Nueva cartera</span>
        </div>
      }
    />
  </div>
)}
```

- [ ] **Step 4: Add cash row and dashed placeholder to `renderCompactSection`**

Find `renderCompactSection`. Replace its return with:

```tsx
const renderCompactSection = (section: Section) => {
  const cashBalance = section.account ? (accountBalances[section.account.id] ?? 0) : null
  return (
    <div key={section.key ?? "sin-tipo"}>
      {renderSectionHeader(section)}
      {/* Cash row for portfolio sections */}
      {section.account && cashBalance !== null && cashBalance > 0 && (
        <div className="mb-2 flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">💵</span>
            <div>
              <span className="text-sm text-muted-foreground">Efectivo disponible</span>
              <span className="ml-2 text-xs text-muted-foreground">· no desplegado</span>
            </div>
          </div>
          <span className="privacy-sensitive font-mono text-sm font-medium">
            {section.account.currency === "ARS"
              ? `$${cashBalance.toLocaleString("es-AR", { minimumFractionDigits: 0 })} ARS`
              : `US$${cashBalance.toLocaleString("es-AR", { minimumFractionDigits: 2 })} USD`}
          </span>
        </div>
      )}
      {section.assets.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[100px]">Tipo</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead className="hidden sm:table-cell">Plataforma</TableHead>
              <TableHead className="hidden md:table-cell">USD</TableHead>
              <TableHead className="hidden lg:table-cell">ARS</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {section.assets.map((asset) => (
              <AssetsCompactRow
                key={asset.id}
                asset={asset}
                deletingId={deletingId}
                onDelete={handleDelete}
                onOpenDetail={setDetailAsset}
                investmentAccounts={investmentAccounts}
              />
            ))}
          </TableBody>
        </Table>
      ) : section.account ? (
        <div className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
          <p>Sin activos desplegados</p>
          <AssetForm
            investmentAccounts={investmentAccounts}
            defaultAccountId={section.account.id}
            trigger={
              <Button variant="ghost" size="sm" className="mt-1 h-7 text-xs">
                <Plus className="mr-1 h-3 w-3" />
                Agregar activo
              </Button>
            }
          />
        </div>
      ) : null}
    </div>
  )
}
```

- [ ] **Step 5: Add cash row and dashed placeholder to `renderCardSection`**

Find `renderCardSection`. Replace its return with:

```tsx
const renderCardSection = (section: Section) => {
  const cashBalance = section.account ? (accountBalances[section.account.id] ?? 0) : null
  return (
    <div key={section.key ?? "sin-tipo"}>
      {renderSectionHeader(section)}
      {/* Cash row */}
      {section.account && cashBalance !== null && cashBalance > 0 && (
        <div className="mb-3 flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">💵</span>
            <span className="text-muted-foreground">Efectivo disponible · no desplegado</span>
          </div>
          <span className="privacy-sensitive font-mono font-medium">
            {section.account.currency === "ARS"
              ? `$${cashBalance.toLocaleString("es-AR", { minimumFractionDigits: 0 })} ARS`
              : `US$${cashBalance.toLocaleString("es-AR", { minimumFractionDigits: 2 })} USD`}
          </span>
        </div>
      )}
      {section.assets.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {section.assets.map((asset) => (
            <Card
              key={asset.id}
              className="cursor-pointer p-4 transition-colors hover:bg-muted/30"
              onClick={() => setDetailAsset(asset)}
            >
              {/* ...same card interior as before — copy from original renderCardSection... */}
              <div className="space-y-3">
                <div className="flex items-start justify-between">
                  <div className="min-w-0 flex-1">
                    <h4 className="privacy-sensitive truncate font-semibold">{asset.name}</h4>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {asset.asset_type && (
                        <Badge className={cn("text-[10px]", getAssetTypeBadgeStyle(asset.asset_type))}>
                          {ASSET_TYPE_LABELS[asset.asset_type] ?? asset.asset_type}
                        </Badge>
                      )}
                      {asset.creator && (
                        <Badge
                          variant="outline"
                          className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                          style={getUserBadgeStyle(asset.creator.avatar_color ?? undefined) as CSSProperties}
                        >
                          {asset.creator.full_name}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <AssetForm
                          asset={asset}
                          investmentAccounts={investmentAccounts}
                          trigger={
                            <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                              <Edit className="mr-2 h-4 w-4" />
                              Editar
                            </DropdownMenuItem>
                          }
                        />
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          disabled={deletingId === asset.id}
                          onSelect={(e) => {
                            e.preventDefault()
                            setCardDeleteId(asset.id)
                          }}
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                <div className="space-y-1 text-sm">
                  {asset.amount_usd > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">USD</span>
                      <span className="privacy-sensitive font-mono font-semibold">${asset.amount_usd.toFixed(2)}</span>
                    </div>
                  )}
                  {asset.amount_ars > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">ARS</span>
                      <span className="privacy-sensitive font-mono font-semibold">${asset.amount_ars.toLocaleString("es-AR")}</span>
                    </div>
                  )}
                  {asset.platform && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Plataforma</span>
                      <span className="privacy-sensitive">{asset.platform}</span>
                    </div>
                  )}
                </div>
                {asset.notes && (
                  <p className="privacy-sensitive line-clamp-2 text-xs text-muted-foreground">{asset.notes}</p>
                )}
                <div className="text-xs text-muted-foreground">
                  Actualizado: {formatDateTimeInTZ(asset.last_updated, timezone, { timeFormat })}
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : section.account ? (
        <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          <p>Sin activos desplegados</p>
          <AssetForm
            investmentAccounts={investmentAccounts}
            defaultAccountId={section.account.id}
            trigger={
              <Button variant="ghost" size="sm" className="mt-1 h-7 text-xs">
                <Plus className="mr-1 h-3 w-3" />
                Agregar activo
              </Button>
            }
          />
        </div>
      ) : null}
    </div>
  )
}
```

- [ ] **Step 6: Add `Plus` to lucide imports**

`Plus` is already imported in `asset-form.tsx` but check `assets-list.tsx` imports — add it if missing:

```typescript
import { TrendingUp, LayoutList, LayoutGrid, MoreHorizontal, Edit, Trash2, Layers, Tags, ExternalLink, Pencil, Plus } from "lucide-react"
```

- [ ] **Step 7: TypeScript check**

```bash
cd /Users/luxsolari/Dev/v0-libro-gas-fin && npx tsc --noEmit 2>&1 | head -40
```

Expected: no errors.

- [ ] **Step 8: Commit Tasks 3 + 4 + 5 together**

```bash
git add \
  app/(dashboard)/activos/page.tsx \
  components/activos/portfolio-card.tsx \
  components/activos/assets-list.tsx
git commit -m "feat: portfolio strip, cash rows, empty-section placeholders in /activos"
```

---

## Task 6: Apply pending migration and smoke-test

**Files:** None — applies existing migration file and verifies the page.

- [ ] **Step 1: Apply the remove-seeded-categories migration**

```bash
DOCKER_HOST="unix:///Users/luxsolari/.colima/default/docker.sock" supabase migration up
```

Expected output: `Applying migration 20260619000001_remove_seeded_categories.sql`

- [ ] **Step 2: Start dev server**

```bash
pnpm dev
```

- [ ] **Step 3: Verify /activos shows investment accounts**

Navigate to `http://localhost:3000/activos`. Confirm:
- Portfolio strip appears with one card per investment account (even with zero assets)
- Each card shows the correct cash balance from transfers
- Sections in the asset list always render (not hidden by the empty-state card)
- Empty sections show the dashed "+ Agregar activo" placeholder

- [ ] **Step 4: Verify deployment transaction sign**

Create a new asset and link it to an investment account. Go to that account's transaction list (`/cuentas/<id>`). Confirm the deployment transaction is an **expense** (not income).

- [ ] **Step 5: Verify cost immutability**

Edit the linked asset and change its USD value. Go back to the transaction list. Confirm the deployment transaction amount did NOT change.

- [ ] **Step 6: Final commit**

```bash
git add -p  # only if any remaining unstaged changes
git commit -m "chore: verify activos redesign smoke-test complete"
```

---

## Self-review

**Spec coverage:**

| Spec requirement | Task |
|-----------------|------|
| Fix `AssetsList` early return | Task 5, Step 2 |
| Portfolio strip with rich cards | Task 5, Step 3 + Task 4 |
| Cash row (conditional) in each section | Task 5, Steps 4–5 |
| Dashed placeholder when no assets | Task 5, Steps 4–5 |
| Fix `manageDeploymentTransaction` — expense not income | Task 1 |
| Immutable deployment cost (no value-change update) | Task 1 |
| `defaultAccountId` on `AssetForm` | Task 2 |
| Fetch investment account balances in page | Task 3 |
| "Sin cartera asignada" section preserved | Existing `buildAccountSections` handles this — no change needed |
| Bootstrap guard warning | Not yet implemented — see note below |

**Bootstrap guard gap:** The spec calls for an inline warning in the asset form when linking to a portfolio with zero cash. This was not included in the tasks above to keep scope minimal. It's a UX enhancement, not a correctness fix. Add as a follow-up task if desired: read `accountBalances[selectedAccountId]` in `AssetForm` (requires passing balances down), show a `<p>` warning in the form below the account selector.

**Placeholder scan:** All steps contain actual code. No TBD, no "similar to Task N" references, no vague "add validation".

**Type consistency:**
- `PortfolioCard` props: `account: Account`, `cashBalance: number`, `assets: Asset[]` — used exactly this way in Task 5 Step 3
- `accountBalances: Record<string, number>` matches return type of `getAccountBalances` (`balances` field)
- `defaultAccountId?: string` added in Task 2, used in Task 5 Steps 4–5
