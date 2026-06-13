# Activos Tab UI Polish — Design Spec

**Date:** 2026-06-13
**Branch:** fix/v0.7.1-bugfixes

## Goal

Bring the Activos tab to full UI/UX parity with the Suscripciones tab: compact table + card grid toggle, clickable items opening a detail modal, stacked sections by asset type, dropdown action menus, and creator/updater badges.

---

## Decisions Made

| Question | Decision |
|---|---|
| Scope | Full parity with Suscripciones |
| Grouping | Stacked sections by `asset_type` (only show non-empty sections); null type → "Sin tipo" at bottom |
| View toggle | Compact table ↔ card grid, persisted to `localStorage` under key `assets_view_mode` |
| Click behavior | Click row (compact) or card → opens `AssetDetailsModal` |
| Actions | DropdownMenu (`⋯`) with Edit and Delete |
| Creator badge | Yes — join `profiles` on `created_by` and `updated_by` in `getAssets` query |

---

## Section Order

Asset types are displayed in this fixed order (sections only appear if they contain assets):

1. **Crypto**
2. **Acciones** (stocks)
3. **Ahorros** (savings)
4. **Otro** (other)
5. **Sin tipo** (null asset_type)

---

## Component Architecture

### Files to create

| File | Purpose |
|---|---|
| `components/activos/asset-details-modal.tsx` | Detail modal — mirrors `SubscriptionDetailsModal` |
| `components/activos/assets-compact-row.tsx` | Single table row with DropdownMenu — mirrors `SubscriptionsCompactRow` |

### Files to modify

| File | Change |
|---|---|
| `lib/types.ts` | Add `creator` and `updater` optional joined fields to `Asset` interface |
| `lib/actions/assets.ts` | `getAssets`: join profiles for creator/updater; `updateAsset`: set `updated_by` |
| `components/activos/assets-list.tsx` | Full rewrite: view toggle, type grouping, sections, detail modal state |
| `app/(dashboard)/activos/page.tsx` | Pass `isAdmin` to `AssetsList` |

---

## Data Layer

### `lib/types.ts` — Asset interface additions

```ts
creator?: { full_name: string; avatar_color: string | null } | null
updater?: { full_name: string; avatar_color: string | null } | null
```

### `lib/actions/assets.ts` — `getAssets` query

Change `.select("*")` to:

```ts
.select(`
  *,
  creator:profiles!assets_created_by_fkey(full_name, avatar_color),
  updater:profiles!assets_updated_by_fkey(full_name, avatar_color)
`)
```

### `lib/actions/assets.ts` — `updateAsset`

Inject `updated_by` from the authenticated user before the DB call:

```ts
const { data: { user } } = await supabase.auth.getUser()
// merge into the asset payload before .update(...)
{ ...asset, updated_by: user?.id ?? null }
```

---

## `asset-details-modal.tsx`

Structure mirrors `SubscriptionDetailsModal`:

- **Header**: asset name (serif, `privacy-sensitive`)
- **Badges row**: type badge (colored by type), creator badge (user color)
- **Montos section**: USD and ARS amounts (font-mono, `privacy-sensitive`); hide row if value is 0
- **Detalles section**: platform (if set), notes (if set), last updated (`formatDateTimeInTZ`)
- **Sistema section**: created timestamp + creator badge; updated timestamp + updater badge; asset ID

Props: `asset: Asset | null`, `open: boolean`, `onOpenChange: (open: boolean) => void`

---

## `assets-compact-row.tsx`

Table columns (responsive, same breakpoint pattern as `SubscriptionsCompactRow`):

| Column | Breakpoint | Content |
|---|---|---|
| Tipo | always | Type badge (colored) |
| Nombre | always | Name + creator badge below |
| Plataforma | `hidden sm:table-cell` | Platform or `—` |
| USD | `hidden md:table-cell` | `$x.xx` or `—` |
| ARS | `hidden lg:table-cell` | `$x` locale or `—` |
| Actions | always | DropdownMenu (`⋯`) with Edit and Delete |

- Row click → `onOpenDetail(asset)` (stopPropagation on the actions cell)
- Delete uses local `useState` for `AlertDialog` (same Radix nesting fix as `SubscriptionsCompactRow`)
- `AssetForm` used as edit trigger inside the DropdownMenu

Props: `asset`, `deletingId`, `onDelete`, `onOpenDetail`

---

## `assets-list.tsx` — Rewrite

### State
- `viewMode: "compact" | "card"` — hydrated from `localStorage("assets_view_mode")`
- `detailAsset: Asset | null` — which asset the detail modal shows
- `deletingId: string | null` — for compact row loading state
- Card view delete: each card uses its own inline `<AlertDialog>` with `<AlertDialogTrigger>` (no shared state); compact row manages its own `deleteOpen` via local `useState`

### Type grouping logic

```ts
const TYPE_ORDER = ["crypto", "stocks", "savings", "other"] as const
const TYPE_LABELS: Record<string, string> = {
  crypto: "Crypto",
  stocks: "Acciones",
  savings: "Ahorros",
  other: "Otro",
}

// Build sections
const grouped = groupByType(assets) // Map<string|null, Asset[]>
const sections = [
  ...TYPE_ORDER.filter(t => grouped.has(t)).map(t => ({ key: t, label: TYPE_LABELS[t], assets: grouped.get(t)! })),
  ...(grouped.has(null) ? [{ key: null, label: "Sin tipo", assets: grouped.get(null)! }] : []),
]
```

### Compact view

Wraps each section's rows in:
```tsx
<div>
  <h4 className="section-label">Crypto (3)</h4>
  <Table>
    <TableHeader>…</TableHeader>
    <TableBody>
      {section.assets.map(a => <AssetsCompactRow … />)}
    </TableBody>
  </Table>
</div>
```

### Card view

2-col grid at `md`, 3-col at `lg`. Each section:
```tsx
<div>
  <h4 className="section-label">Crypto (3)</h4>
  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
    {section.assets.map(a => <Card onClick={…}>…</Card>)}
  </div>
</div>
```

Card content: name + badges row, amounts, platform, notes (truncated), last updated. DropdownMenu for actions (stopPropagation).

### View toggle

Same pill-button toggle as Suscripciones (`LayoutList` / `LayoutGrid` icons).

### Empty state

Unchanged from current — centered `TrendingUp` icon with message.

---

## Type Badge Colors

Use `getCategoryBadgeStyle()` from `lib/utils.ts` as the fallback, but apply per-type coloring via `cn()` overrides to match the asset domain:

| Type | Color suggestion |
|---|---|
| crypto | `bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300` |
| stocks | `bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300` |
| savings | `bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300` |
| other | `bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300` |
| null | default muted badge |

Add a `getAssetTypeBadgeStyle(type: string | null): string` helper to `lib/utils.ts`.

---

## Page (`activos/page.tsx`)

Add `getCurrentProfile()` call (parallel with `getAssets`) to get `isAdmin`. Pass to `AssetsList`.

```ts
const [result, profile] = await Promise.all([getAssets(), getCurrentProfile()])
const isAdmin = profile?.role === "admin"
```

---

## Out of Scope

- No active/inactive toggle (assets don't have a status field)
- No renewal/alert banners (assets are static holdings)
- No pending-renewals section equivalent
- No new migrations (all required columns already exist)
