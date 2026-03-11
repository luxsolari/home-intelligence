# Auto-Refresh & Admin Hub — Design Spec

**Date:** 2026-03-11
**Status:** Approved

---

## Problem

Dashboard pages (transactions, subscriptions, home dashboard) are pure Server Components rendered once at SSR time. An already-open page shows stale data until the user navigates away and back, or hard-refreshes. In a multi-user household, one member's changes are invisible to others until they manually reload.

---

## Goal

1. Auto-refresh all dashboard pages on a configurable interval so data stays eventually consistent across users without requiring a hard reload.
2. Give admins a UI knob to configure the interval (or disable it entirely), stored in the existing `settings` table.
3. Restructure the admin navigation: replace 3 flat sidebar links with a single "Administración" entry leading to an admin hub with tab-based navigation — mirroring the `/configuracion` layout.

---

## Auto-Refresh Component

**New file:** `components/layout/auto-refresh.tsx`

A `"use client"` component that renders nothing but keeps a timer. On each tick it calls `router.refresh()`, which re-runs all Server Components for the current page — re-fetching data through the existing Server Actions with RLS fully enforced.

Behavior:
- Fires every `interval` ms (prop)
- **Pauses** when `document.visibilityState === "hidden"` (tab backgrounded) — no wasted requests
- **Resumes immediately** when tab becomes visible again, then restarts interval
- If `interval === 0`, no timer is started (disabled)
- Default fallback: 30 000 ms if setting is missing

---

## Settings Integration

**Settings key:** `auto_refresh_interval` — stored in the existing `settings` table as a milliseconds string.

**Presets exposed in UI:**

| Label | Value (ms) |
|---|---|
| Desactivado | 0 |
| 15 segundos | 15 000 |
| 30 segundos (por defecto) | 30 000 |
| 1 minuto | 60 000 |
| 2 minutos | 120 000 |
| 5 minutos | 300 000 |

**Data flow:**

```
app/(dashboard)/layout.tsx  (Server Component)
  └── getSetting("auto_refresh_interval")  →  e.g. "30000"
  └── <AutoRefresh interval={30000} />
        ↓ every 30s (tab visible)
        router.refresh()
        ↓
        Re-runs Server Components for current page
        ↓
        getTransactions() / getSubscriptions() / etc.  (existing Server Actions, RLS enforced)
```

The layout already fetches `user_timezone` and `data_scope` — one more `getSetting` call is negligible.

---

## Admin Hub Restructure

### Sidebar

Replace the 3 flat admin links (Solicitudes, Usuarios, Permisos) with a single **"Administración"** link pointing to `/admin/solicitudes`. Active state applies on any `/admin/*` route.

### Admin Layout (`app/(dashboard)/admin/layout.tsx`)

Add a shared tab navigation component (`components/admin/admin-nav.tsx`) rendered above each admin page — mirrors the `/configuracion` pattern (vertical tabs on desktop, horizontal scrollable on mobile).

Existing routes are **unchanged**. The tab nav is purely additive.

### Tabs

| Tab label | Route | Content |
|---|---|---|
| Solicitudes | `/admin/solicitudes` | Pending edits + deletions (unchanged) |
| Usuarios | `/admin/usuarios` | User management (unchanged) |
| Permisos | `/admin/permisos` | Member edit permissions (unchanged) |
| Sistema | `/admin/sistema` | Refresh interval selector + future admin knobs |

### Sistema Page (`/admin/sistema`)

- Server Component that reads `auto_refresh_interval` from settings
- Renders `<SettingsSistema>` client component
- `SettingsSistema` shows a labeled Select with the 6 presets
- On change: calls `upsertSetting("auto_refresh_interval", value)` — no new server action needed

---

## Files Changed

| File | Change |
|---|---|
| `components/layout/auto-refresh.tsx` | **New** — timer component, renders null |
| `app/(dashboard)/layout.tsx` | Read `auto_refresh_interval` setting, mount `<AutoRefresh>` |
| `components/layout/sidebar.tsx` | Replace 3 admin links with 1 "Administración" link |
| `app/(dashboard)/admin/layout.tsx` | Add `<AdminNav>` tab component above page slot |
| `components/admin/admin-nav.tsx` | **New** — tab nav for admin hub |
| `app/(dashboard)/admin/sistema/page.tsx` | **New** — Sistema admin page |
| `components/admin/settings-sistema.tsx` | **New** — refresh interval selector client component |

No existing page files, Server Actions, or API routes are modified.
