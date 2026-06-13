# Activos UI Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the Activos tab to full UI/UX parity with the Suscripciones tab — compact table + card grid toggle, clickable items opening a detail modal, stacked sections by asset type, dropdown action menus, and creator/updater badges.

**Architecture:** New components (`AssetDetailsModal`, `AssetsCompactRow`) mirror their Suscripciones counterparts exactly. `AssetsList` is fully rewritten to orchestrate view mode, grouping, and the detail modal. The data layer gains a profile join in `getAssets` and `updated_by` tracking in `updateAsset`.

**Tech Stack:** Next.js App Router, React 19, TypeScript strict, Tailwind CSS v4, shadcn/ui, Supabase (PostgREST profile join), Vitest

---

## File Map

| Action | File | Responsibility |
|---|---|---|
| Modify | `lib/types.ts` | Add `creator`/`updater` optional fields to `Asset` |
| Modify | `lib/utils.ts` | Add `getAssetTypeBadgeStyle(type)` helper |
| Create | `lib/utils.test.ts` | Test `getAssetTypeBadgeStyle` |
| Modify | `lib/actions/assets.ts` | Join profiles in `getAssets`; set `updated_by` in `updateAsset` |
| Create | `components/activos/asset-details-modal.tsx` | Detail modal (mirrors `SubscriptionDetailsModal`) |
| Create | `components/activos/assets-compact-row.tsx` | Table row with DropdownMenu (mirrors `SubscriptionsCompactRow`) |
| Rewrite | `components/activos/assets-list.tsx` | View toggle, type sections, detail modal state |
| Modify | `app/(dashboard)/activos/page.tsx` | Add `getCurrentProfile`, pass `isAdmin` |

---

## Task 1: Add `getAssetTypeBadgeStyle` to `lib/utils.ts` (TDD)

**Files:**
- Create: `lib/utils.test.ts`
- Modify: `lib/utils.ts`

- [ ] **Step 1: Write the failing test**

Create `lib/utils.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { getAssetTypeBadgeStyle } from "./utils"

describe("getAssetTypeBadgeStyle", () => {
  it("returns blue classes for crypto", () => {
    expect(getAssetTypeBadgeStyle("crypto")).toBe(
      "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
    )
  })

  it("returns purple classes for stocks", () => {
    expect(getAssetTypeBadgeStyle("stocks")).toBe(
      "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300"
    )
  })

  it("returns green classes for savings", () => {
    expect(getAssetTypeBadgeStyle("savings")).toBe(
      "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
    )
  })

  it("returns orange classes for other", () => {
    expect(getAssetTypeBadgeStyle("other")).toBe(
      "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300"
    )
  })

  it("returns muted classes for null", () => {
    expect(getAssetTypeBadgeStyle(null)).toBe(
      "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"
    )
  })

  it("returns muted classes for unknown type", () => {
    expect(getAssetTypeBadgeStyle("unknown")).toBe(
      "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"
    )
  })
})
```

- [ ] **Step 2: Run to confirm it fails**

```bash
pnpm test lib/utils.test.ts
```

Expected: FAIL — `getAssetTypeBadgeStyle is not a function`

- [ ] **Step 3: Add the function to `lib/utils.ts`**

Add after the `getCategoryBadgeStyle` function (around line 156):

```ts
export function getAssetTypeBadgeStyle(type: string | null): string {
  switch (type) {
    case "crypto":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
    case "stocks":
      return "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300"
    case "savings":
      return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
    case "other":
      return "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300"
    default:
      return "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"
  }
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
pnpm test lib/utils.test.ts
```

Expected: 6 tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/utils.ts lib/utils.test.ts
git commit -m "feat: add getAssetTypeBadgeStyle utility with tests"
```

---

## Task 2: Extend `Asset` type and update `lib/actions/assets.ts`

**Files:**
- Modify: `lib/types.ts`
- Modify: `lib/actions/assets.ts`

- [ ] **Step 1: Add `creator` and `updater` to the `Asset` interface in `lib/types.ts`**

Find the `Asset` interface and add two fields at the end (before the closing `}`):

```ts
export interface Asset {
  id: string
  name: string
  amount_usd: number
  amount_ars: number
  asset_type: string | null
  platform: string | null
  notes: string | null
  last_updated: string
  created_by: string | null
  created_at: string
  updated_at: string
  creator?: { full_name: string; avatar_color: string | null } | null
  updater?: { full_name: string; avatar_color: string | null } | null
}
```

- [ ] **Step 2: Update `getAssets` in `lib/actions/assets.ts` to join profiles**

Replace the `.select("*")` call inside `getAssets` with:

```ts
let query = supabase
  .from("assets")
  .select(`
    *,
    creator:profiles!assets_created_by_fkey(full_name, avatar_color),
    updater:profiles!assets_updated_by_fkey(full_name, avatar_color)
  `)
  .order("name", { ascending: true })
```

- [ ] **Step 3: Update `updateAsset` in `lib/actions/assets.ts` to set `updated_by`**

Replace the `updateAsset` function signature and DB call:

```ts
export async function updateAsset(id: string, asset: Partial<Omit<Asset, "id" | "created_at" | "updated_at" | "created_by" | "creator" | "updater">>) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    const { data, error } = await supabase
      .from("assets")
      .update({ ...asset, updated_by: user?.id ?? null })
      .eq("id", id)
      .select()
      .single()

    if (error) {
      console.error("Error updating asset:", error)
      return { success: false, error: error.message }
    }

    revalidatePath("/activos")
    return { success: true, data }
  } catch (error: unknown) {
    logServerError("Error updating asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al actualizar activo") }
  }
}
```

- [ ] **Step 4: TypeScript check**

```bash
npx tsc --noEmit 2>&1 | grep -i asset
```

Expected: no output (no errors).

- [ ] **Step 5: Commit**

```bash
git add lib/types.ts lib/actions/assets.ts
git commit -m "feat: join creator/updater profiles in getAssets, track updated_by on update"
```

---

## Task 3: Create `components/activos/asset-details-modal.tsx`

**Files:**
- Create: `components/activos/asset-details-modal.tsx`

- [ ] **Step 1: Create the file**

```tsx
"use client"

import type { CSSProperties } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { cn, getUserBadgeStyle, getAssetTypeBadgeStyle } from "@/lib/utils"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"
import type { Asset } from "@/lib/types"

const TYPE_LABELS: Record<string, string> = {
  crypto: "Crypto",
  stocks: "Acciones",
  savings: "Ahorros",
  other: "Otro",
}

interface AssetDetailsModalProps {
  asset: Asset | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AssetDetailsModal({ asset, open, onOpenChange }: AssetDetailsModalProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  if (!asset) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-privacy-scope max-w-lg" overlayClassName="bg-black/45 backdrop-blur-sm">
        <DialogHeader>
          <DialogTitle className="privacy-sensitive font-serif text-lg">{asset.name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {/* Tipo + creador */}
          <div className="flex flex-wrap gap-2">
            {asset.asset_type && (
              <Badge className={cn("text-xs", getAssetTypeBadgeStyle(asset.asset_type))}>
                {TYPE_LABELS[asset.asset_type] ?? asset.asset_type}
              </Badge>
            )}
            {asset.creator && (
              <Badge
                variant="outline"
                className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                style={getUserBadgeStyle(asset.creator.avatar_color) as CSSProperties}
              >
                {asset.creator.full_name}
              </Badge>
            )}
          </div>

          {/* Montos */}
          <div className="border-t pt-4">
            <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Montos</p>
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
              {asset.amount_usd === 0 && asset.amount_ars === 0 && (
                <p className="text-sm text-muted-foreground">Sin montos registrados</p>
              )}
            </div>
          </div>

          {/* Detalles */}
          {(asset.platform || asset.notes) && (
            <div className="border-t pt-4">
              <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Detalles</p>
              <div className="space-y-1 text-sm">
                {asset.platform && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Plataforma</span>
                    <span className="privacy-sensitive">{asset.platform}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Últ. actualización</span>
                  <span className="privacy-sensitive font-mono text-xs">
                    {formatDateTimeInTZ(asset.last_updated, timezone, { timeFormat })}
                  </span>
                </div>
              </div>
              {asset.notes && (
                <p className="privacy-sensitive mt-3 text-sm text-muted-foreground">{asset.notes}</p>
              )}
            </div>
          )}

          {/* Sistema */}
          <div className="border-t pt-4">
            <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">Información del Sistema</p>
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>Creado</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">
                    {formatDateTimeInTZ(asset.created_at, timezone, { timeFormat })}
                  </span>
                  {asset.creator && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(asset.creator.avatar_color) as CSSProperties}
                    >
                      {asset.creator.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span>Modificado</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">
                    {formatDateTimeInTZ(asset.updated_at, timezone, { timeFormat })}
                  </span>
                  {asset.updater && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(asset.updater.avatar_color) as CSSProperties}
                    >
                      {asset.updater.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="privacy-sensitive flex justify-between break-all font-mono text-[10px]">
                <span className="mr-2">ID</span>
                <span>{asset.id}</span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit 2>&1 | grep "asset-details-modal"
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add components/activos/asset-details-modal.tsx
git commit -m "feat: add AssetDetailsModal component"
```

---

## Task 4: Create `components/activos/assets-compact-row.tsx`

**Files:**
- Create: `components/activos/assets-compact-row.tsx`

- [ ] **Step 1: Create the file**

```tsx
"use client"

import type { CSSProperties } from "react"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { TableCell, TableRow } from "@/components/ui/table"
import { cn, getUserBadgeStyle, getAssetTypeBadgeStyle } from "@/lib/utils"
import { MoreHorizontal, Edit, Trash2 } from "lucide-react"
import { AssetForm } from "./asset-form"
import type { Asset } from "@/lib/types"

const TYPE_LABELS: Record<string, string> = {
  crypto: "Crypto",
  stocks: "Acciones",
  savings: "Ahorros",
  other: "Otro",
}

interface AssetsCompactRowProps {
  asset: Asset
  deletingId: string | null
  onDelete: (id: string) => void
  onOpenDetail: (asset: Asset) => void
}

export function AssetsCompactRow({ asset, deletingId, onDelete, onOpenDetail }: AssetsCompactRowProps) {
  const [deleteOpen, setDeleteOpen] = useState(false)

  return (
    <>
      {/* AlertDialog rendered outside DropdownMenu to avoid Radix nesting issue */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar activo?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente{" "}
              <strong>{asset.name}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => onDelete(asset.id)}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TableRow
        className="cursor-pointer hover:bg-muted/50"
        onClick={() => onOpenDetail(asset)}
      >
        <TableCell className="w-[100px]">
          {asset.asset_type ? (
            <Badge className={cn("text-[10px]", getAssetTypeBadgeStyle(asset.asset_type))}>
              {TYPE_LABELS[asset.asset_type] ?? asset.asset_type}
            </Badge>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </TableCell>

        <TableCell>
          <div className="min-w-0">
            <span className="privacy-sensitive block truncate font-medium leading-snug">{asset.name}</span>
            {asset.creator && (
              <div className="mt-1">
                <Badge
                  variant="outline"
                  className="privacy-sensitive h-4 px-1 py-0 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                  style={getUserBadgeStyle(asset.creator.avatar_color) as CSSProperties}
                >
                  {asset.creator.full_name}
                </Badge>
              </div>
            )}
          </div>
        </TableCell>

        <TableCell className="hidden sm:table-cell">
          <span className="text-sm text-muted-foreground">{asset.platform || "—"}</span>
        </TableCell>

        <TableCell className="hidden md:table-cell">
          <span className={cn("font-mono text-sm", asset.amount_usd > 0 ? "privacy-sensitive font-medium" : "text-muted-foreground")}>
            {asset.amount_usd > 0 ? `$${asset.amount_usd.toFixed(2)}` : "—"}
          </span>
        </TableCell>

        <TableCell className="hidden lg:table-cell">
          <span className={cn("font-mono text-sm", asset.amount_ars > 0 ? "privacy-sensitive font-medium" : "text-muted-foreground")}>
            {asset.amount_ars > 0 ? `$${asset.amount_ars.toLocaleString("es-AR")}` : "—"}
          </span>
        </TableCell>

        <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <AssetForm
                asset={asset}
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
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Eliminar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>
      </TableRow>
    </>
  )
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit 2>&1 | grep "assets-compact-row"
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add components/activos/assets-compact-row.tsx
git commit -m "feat: add AssetsCompactRow component with dropdown actions"
```

---

## Task 5: Rewrite `components/activos/assets-list.tsx`

**Files:**
- Rewrite: `components/activos/assets-list.tsx`

- [ ] **Step 1: Replace the entire file**

```tsx
"use client"

import type { CSSProperties } from "react"
import { useState, useEffect } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { TrendingUp, LayoutList, LayoutGrid, MoreHorizontal, Edit, Trash2 } from "lucide-react"
import { deleteAsset } from "@/lib/actions/assets"
import { logClientError } from "@/lib/server-error-utils"
import type { Asset } from "@/lib/types"
import { AssetForm } from "./asset-form"
import { AssetsCompactRow } from "./assets-compact-row"
import { AssetDetailsModal } from "./asset-details-modal"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { cn, getUserBadgeStyle, getAssetTypeBadgeStyle } from "@/lib/utils"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"

const VIEW_MODE_KEY = "assets_view_mode"
type ViewMode = "compact" | "card"

const TYPE_ORDER = ["crypto", "stocks", "savings", "other"] as const
const TYPE_LABELS: Record<string, string> = {
  crypto: "Crypto",
  stocks: "Acciones",
  savings: "Ahorros",
  other: "Otro",
}

interface Section {
  key: string | null
  label: string
  assets: Asset[]
}

function buildSections(assets: Asset[]): Section[] {
  const grouped = new Map<string | null, Asset[]>()
  for (const asset of assets) {
    const key = asset.asset_type ?? null
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(asset)
  }
  return [
    ...TYPE_ORDER
      .filter((t) => grouped.has(t))
      .map((t) => ({ key: t as string, label: TYPE_LABELS[t], assets: grouped.get(t)! })),
    ...(grouped.has(null) ? [{ key: null, label: "Sin tipo", assets: grouped.get(null)! }] : []),
  ]
}

interface AssetsListProps {
  assets: Asset[]
  isAdmin?: boolean
}

export function AssetsList({ assets, isAdmin = false }: AssetsListProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  const router = useRouter()
  const { toast } = useToast()
  const [viewMode, setViewMode] = useState<ViewMode>("compact")
  const [detailAsset, setDetailAsset] = useState<Asset | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    const saved = localStorage.getItem(VIEW_MODE_KEY) as ViewMode | null
    if (saved === "compact" || saved === "card") setViewMode(saved)
  }, [])

  const handleViewMode = (mode: ViewMode) => {
    setViewMode(mode)
    localStorage.setItem(VIEW_MODE_KEY, mode)
  }

  const handleDelete = async (id: string) => {
    setDeletingId(id)
    try {
      const result = await deleteAsset(id)
      if (result.success && !result.pending) {
        router.refresh()
        toast({ title: "Activo eliminado", description: "El activo se eliminó correctamente" })
      } else if (result.pending) {
        toast({ title: "Solicitud enviada", description: "Tu pedido de eliminación fue enviado al administrador" })
      } else {
        toast({ title: "Error al eliminar activo", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error deleting asset:", error)
    } finally {
      setDeletingId(null)
    }
  }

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

  const sections = buildSections(assets)

  const renderCompactSection = (section: Section) => (
    <div key={section.key ?? "sin-tipo"}>
      <h4 className="mb-3 text-sm font-medium text-muted-foreground">
        {section.label} ({section.assets.length})
      </h4>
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
            />
          ))}
        </TableBody>
      </Table>
    </div>
  )

  const renderCardSection = (section: Section) => (
    <div key={section.key ?? "sin-tipo"}>
      <h4 className="mb-3 text-sm font-medium text-muted-foreground">
        {section.label} ({section.assets.length})
      </h4>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {section.assets.map((asset) => (
          <Card
            key={asset.id}
            className="cursor-pointer p-4 transition-colors hover:bg-muted/30"
            onClick={() => setDetailAsset(asset)}
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between">
                <div className="min-w-0 flex-1">
                  <h4 className="privacy-sensitive truncate font-semibold">{asset.name}</h4>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {asset.asset_type && (
                      <Badge className={cn("text-[10px]", getAssetTypeBadgeStyle(asset.asset_type))}>
                        {TYPE_LABELS[asset.asset_type] ?? asset.asset_type}
                      </Badge>
                    )}
                    {asset.creator && (
                      <Badge
                        variant="outline"
                        className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                        style={getUserBadgeStyle(asset.creator.avatar_color) as CSSProperties}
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
                        trigger={
                          <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                            <Edit className="mr-2 h-4 w-4" />
                            Editar
                          </DropdownMenuItem>
                        }
                      />
                      <DropdownMenuSeparator />
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            disabled={deletingId === asset.id}
                            onSelect={(e) => e.preventDefault()}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Eliminar
                          </DropdownMenuItem>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>¿Eliminar activo?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Esta acción no se puede deshacer. Se eliminará permanentemente{" "}
                              <strong>{asset.name}</strong>.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDelete(asset.id)}>
                              Eliminar
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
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
    </div>
  )

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-serif text-lg font-semibold">
          Activos (<span className="privacy-sensitive">{assets.length}</span>)
        </h3>
        <div className="flex items-center gap-1 rounded-md border p-0.5">
          <Button
            variant={viewMode === "compact" ? "secondary" : "ghost"}
            size="icon"
            className="h-7 w-7"
            onClick={() => handleViewMode("compact")}
            aria-label="Vista compacta"
          >
            <LayoutList className="h-4 w-4" />
          </Button>
          <Button
            variant={viewMode === "card" ? "secondary" : "ghost"}
            size="icon"
            className="h-7 w-7"
            onClick={() => handleViewMode("card")}
            aria-label="Vista tarjetas"
          >
            <LayoutGrid className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="space-y-8">
        {viewMode === "compact"
          ? sections.map(renderCompactSection)
          : sections.map(renderCardSection)}
      </div>

      <AssetDetailsModal
        asset={detailAsset}
        open={detailAsset !== null}
        onOpenChange={(open) => { if (!open) setDetailAsset(null) }}
      />
    </div>
  )
}
```

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit 2>&1 | grep "assets-list"
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add components/activos/assets-list.tsx
git commit -m "feat: rewrite AssetsList with view toggle, type sections, and detail modal"
```

---

## Task 6: Update `app/(dashboard)/activos/page.tsx` and final verification

**Files:**
- Modify: `app/(dashboard)/activos/page.tsx`

- [ ] **Step 1: Update the page to fetch profile in parallel and pass `isAdmin`**

Replace the entire file:

```tsx
import { Header } from "@/components/layout/header"
import { getAssets } from "@/lib/actions/assets"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { AssetForm } from "@/components/activos/asset-form"
import { AssetsList } from "@/components/activos/assets-list"
import { Card } from "@/components/ui/card"
import { AlertCircle } from "lucide-react"

export default async function ActivosPage() {
  const [result, profile] = await Promise.all([getAssets(), getCurrentProfile()])
  const isAdmin = profile?.role === "admin"

  if (!result.success || !result.data) {
    return (
      <div className="flex flex-col">
        <Header title="Activos" subtitle="Gestiona tus tenencias y patrimonio" />
        <div className="p-6">
          <Card className="border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <p className="text-red-900 dark:text-red-100">{result.error || "Error al cargar los activos"}</p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  const assets = result.data
  const totalUSD = assets.reduce((sum, a) => sum + a.amount_usd, 0)
  const totalARS = assets.reduce((sum, a) => sum + a.amount_ars, 0)
  const assetCount = assets.length

  return (
    <div className="flex flex-col">
      <Header title="Activos" subtitle="Gestiona tus tenencias y patrimonio">
        <AssetForm />
      </Header>

      <div className="space-y-6 p-6">
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Total USD</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${totalUSD.toFixed(2)} <span className="text-sm font-normal text-muted-foreground">USD</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Total ARS</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${totalARS.toLocaleString("es-AR")} <span className="text-sm font-normal text-muted-foreground">ARS</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Activos</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                {assetCount} <span className="text-sm font-normal text-muted-foreground">registrados</span>
              </p>
            </div>
          </Card>
        </div>

        <AssetsList assets={assets} isAdmin={isAdmin} />
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Full TypeScript check**

```bash
npx tsc --noEmit 2>&1
```

Expected: no output (zero errors).

- [ ] **Step 3: Run all tests**

```bash
pnpm test
```

Expected: all tests pass including the new `lib/utils.test.ts` suite.

- [ ] **Step 4: Run the date lint check (required after any edit near date fields)**

```bash
pnpm lint:dates
```

Expected: no violations reported.

- [ ] **Step 5: Commit**

```bash
git add app/\(dashboard\)/activos/page.tsx
git commit -m "feat: pass isAdmin to AssetsList, fetch profile in parallel"
```

---

## Self-Review Checklist

**Spec coverage:**
- ✅ Table + card toggle with `localStorage` persistence → Task 5
- ✅ Clickable rows/cards → detail modal → Tasks 3, 4, 5
- ✅ Stacked sections by asset type in fixed order → Task 5 (`buildSections`)
- ✅ DropdownMenu for actions (compact: Task 4; card: Task 5)
- ✅ Creator badge on rows and cards → Tasks 4, 5
- ✅ `getAssetTypeBadgeStyle` helper → Task 1
- ✅ Profile join in `getAssets` → Task 2
- ✅ `updated_by` set in `updateAsset` → Task 2
- ✅ `isAdmin` passed to list → Task 6
- ✅ `Asset` type extended → Task 2

**Type consistency:** `AssetsCompactRow`, `AssetDetailsModal`, and `AssetsList` all consume `Asset` from `lib/types.ts`. The `creator`/`updater` fields added in Task 2 are optional (`?`) so existing call sites without the join still compile. `AssetsListProps.isAdmin` is optional with a default of `false`.

**Note on card view delete:** The card view uses `AlertDialog` + `AlertDialogTrigger` directly inside the DropdownMenu (with `onSelect={(e) => e.preventDefault()}` to keep the menu open). This is the same approach used in `SubscriptionsList`'s card render function and is acceptable because the trigger is an `AlertDialogTrigger`, not a nested `DropdownMenuTrigger`. The compact row uses the `useState` + external `AlertDialog` pattern to avoid the stricter nesting constraint in table rows.
