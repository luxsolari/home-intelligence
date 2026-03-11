# Auto-Refresh & Admin Hub Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a configurable auto-refresh timer to all dashboard pages, restructure the admin sidebar into a single hub link with tabbed navigation, and add an admin Sistema page where the refresh interval is configured.

**Architecture:** A `<AutoRefresh>` client component in the dashboard layout calls `router.refresh()` on a configurable interval (pausing when the tab is hidden). The interval is stored in the existing `settings` table under `auto_refresh_interval` and configured by admins in a new `/admin/sistema` page. The three flat admin sidebar links are replaced with one "Administración" link; an `<AdminNav>` tab bar is added to the admin layout, and a new `/admin/sistema` route is created alongside the existing three.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, shadcn/ui Select, existing `settings` table + `upsertSetting` / `getSetting` Server Actions

**Spec:** `docs/superpowers/specs/2026-03-11-auto-refresh-and-admin-hub-design.md`

---

## Task 1: AutoRefresh component

**Files:**
- Create: `components/layout/auto-refresh.tsx`

- [ ] **Step 1: Create the component**

```tsx
// components/layout/auto-refresh.tsx
"use client"

import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"

interface AutoRefreshProps {
  /** Interval in milliseconds. 0 = disabled. */
  interval: number
}

export function AutoRefresh({ interval }: AutoRefreshProps) {
  const router = useRouter()
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (interval <= 0) return

    const start = () => {
      intervalRef.current = setInterval(() => {
        router.refresh()
      }, interval)
    }

    const stop = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stop()
      } else {
        router.refresh()   // catch up immediately when tab regains focus
        start()
      }
    }

    start()
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      stop()
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [interval, router])

  return null
}
```

- [ ] **Step 2: Verify no TS errors**

```bash
pnpm build 2>&1 | head -20
```

Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add components/layout/auto-refresh.tsx
git commit -m "feat: add AutoRefresh component with tab-visibility pausing"
```

---

## Task 2: Wire AutoRefresh into the dashboard layout

**Files:**
- Modify: `app/(dashboard)/layout.tsx`

The dashboard layout currently fetches `user_timezone` and `data_scope` in a `Promise.all`. Add `auto_refresh_interval` to the same batch, parse it, and mount `<AutoRefresh>`.

- [ ] **Step 1: Update `app/(dashboard)/layout.tsx`**

Replace the entire file with:

```tsx
import type React from "react"
import { Sidebar } from "@/components/layout/sidebar"
import { AutoRefresh } from "@/components/layout/auto-refresh"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getSetting } from "@/lib/actions/settings"
import { getDataScope } from "@/lib/actions/data-scope"
import { TimezoneProvider, DEFAULT_TIMEZONE } from "@/components/providers/timezone-context"
import { redirect } from "next/navigation"

const DEFAULT_REFRESH_INTERVAL = 30_000

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [profile, userTimezone, scope, refreshIntervalRaw] = await Promise.all([
    getCurrentProfile(),
    getSetting("user_timezone"),
    getDataScope(),
    getSetting("auto_refresh_interval"),
  ])

  if (!profile) {
    redirect("/auth/login")
  }

  const refreshInterval = refreshIntervalRaw !== null
    ? Number.parseInt(refreshIntervalRaw, 10)
    : DEFAULT_REFRESH_INTERVAL

  return (
    <TimezoneProvider timezone={userTimezone || DEFAULT_TIMEZONE}>
      <div className="flex h-screen overflow-hidden">
        <Sidebar profile={profile} scope={scope} />
        <main className="app-privacy-scope flex-1 overflow-y-auto bg-background">
          {children}
        </main>
        <AutoRefresh interval={Number.isFinite(refreshInterval) ? refreshInterval : DEFAULT_REFRESH_INTERVAL} />
      </div>
    </TimezoneProvider>
  )
}
```

- [ ] **Step 2: Verify build**

```bash
pnpm build 2>&1 | head -20
```

Expected: clean.

- [ ] **Step 3: Manual smoke test**

```bash
pnpm dev
```

Open any dashboard page. Open DevTools → Network. After 30 seconds (the default, since no DB row exists yet) you should see a request to the current page triggered by `router.refresh()`. Switch tabs and confirm no requests fire while hidden; switching back should trigger an immediate refresh.

- [ ] **Step 4: Commit**

```bash
git add app/\(dashboard\)/layout.tsx
git commit -m "feat: mount AutoRefresh in dashboard layout, read interval from settings"
```

---

## Task 3: Sidebar — single admin link

**Files:**
- Modify: `components/layout/sidebar.tsx` (lines 91–120)

Replace the 3 flat admin links with a single "Administración" link that points to `/admin/solicitudes` and highlights on any `/admin/*` route.

- [ ] **Step 1: Replace the admin nav block**

Find and replace this block in `components/layout/sidebar.tsx`:

```tsx
      {/* Admin Navigation */}
      {profile.role === "admin" && (
        <div className="border-t border-border px-3 py-4">
          <div className="mb-2 px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Shield className="h-3 w-3" />
            Administración
          </div>
          {[
            { name: "Solicitudes", href: "/admin/solicitudes", icon: Clock },
            { name: "Usuarios", href: "/admin/usuarios", icon: Users },
            { name: "Permisos", href: "/admin/permisos", icon: Lock },
          ].map((item) => {
            const isActive = pathname.startsWith(item.href)
            return (
              <Link
                key={item.name}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <item.icon className="h-4 w-4" />
                {item.name}
              </Link>
            )
          })}
        </div>
      )}
```

Replace with:

```tsx
      {/* Admin Navigation */}
      {profile.role === "admin" && (
        <div className="border-t border-border px-3 py-4">
          <div className="mb-2 px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Shield className="h-3 w-3" />
            Administración
          </div>
          <Link
            href="/admin/solicitudes"
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              pathname.startsWith("/admin")
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Shield className="h-4 w-4" />
            Administración
          </Link>
        </div>
      )}
```

Also remove the now-unused icon imports `Clock`, `Users`, `Lock` from the import block at the top of the file (lines 20–23). Keep `Shield` — it's still used.

- [ ] **Step 2: Verify build**

```bash
pnpm build 2>&1 | head -20
```

- [ ] **Step 3: Commit**

```bash
git add components/layout/sidebar.tsx
git commit -m "feat: collapse admin sidebar links into single Administración entry"
```

---

## Task 4: AdminNav component

**Files:**
- Create: `components/admin/admin-nav.tsx`

A client component that renders a horizontal tab bar for the admin hub. Uses `usePathname()` for active state and `<Link>` for navigation (real routes, not in-page state).

- [ ] **Step 1: Create the component**

```tsx
// components/admin/admin-nav.tsx
"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { Clock, Users, Lock, Settings2 } from "lucide-react"

const ADMIN_TABS = [
  { key: "solicitudes", label: "Solicitudes", href: "/admin/solicitudes", icon: Clock },
  { key: "usuarios",    label: "Usuarios",    href: "/admin/usuarios",    icon: Users },
  { key: "permisos",    label: "Permisos",    href: "/admin/permisos",    icon: Lock },
  { key: "sistema",     label: "Sistema",     href: "/admin/sistema",     icon: Settings2 },
] as const

export function AdminNav() {
  const pathname = usePathname()

  return (
    <nav className="border-b border-border px-6">
      <div className="flex gap-1 overflow-x-auto">
        {ADMIN_TABS.map((tab) => {
          const isActive = pathname.startsWith(tab.href)
          const Icon = tab.icon
          return (
            <Link
              key={tab.key}
              href={tab.href}
              className={cn(
                "flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm transition-colors",
                isActive
                  ? "border-foreground font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
```

- [ ] **Step 2: Verify build**

```bash
pnpm build 2>&1 | head -20
```

- [ ] **Step 3: Commit**

```bash
git add components/admin/admin-nav.tsx
git commit -m "feat: add AdminNav tab component for admin hub"
```

---

## Task 5: Wire AdminNav into the admin layout

**Files:**
- Modify: `app/(dashboard)/admin/layout.tsx`

Replace the current passthrough layout (which just does the auth check) with one that also renders `<AdminNav>` above the page content.

- [ ] **Step 1: Replace `app/(dashboard)/admin/layout.tsx`**

```tsx
import type React from "react"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { redirect } from "next/navigation"
import { AdminNav } from "@/components/admin/admin-nav"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile()
  if (!profile || profile.role !== "admin") {
    redirect("/")
  }
  return (
    <>
      <AdminNav />
      {children}
    </>
  )
}
```

- [ ] **Step 2: Verify build**

```bash
pnpm build 2>&1 | head -20
```

- [ ] **Step 3: Manual check**

```bash
pnpm dev
```

Navigate to `/admin/solicitudes`. Confirm the tab bar appears above the page content and the "Solicitudes" tab is highlighted. Click each tab — verify navigation works and the active tab highlights correctly.

- [ ] **Step 4: Commit**

```bash
git add app/\(dashboard\)/admin/layout.tsx
git commit -m "feat: add AdminNav to admin layout"
```

---

## Task 6: Sistema admin page + SettingsSistema component

**Files:**
- Create: `app/(dashboard)/admin/sistema/page.tsx`
- Create: `components/admin/settings-sistema.tsx`

### 6a — SettingsSistema client component

- [ ] **Step 1: Create `components/admin/settings-sistema.tsx`**

```tsx
"use client"

import { useState, useTransition } from "react"
import { useToast } from "@/hooks/use-toast"
import { upsertSetting } from "@/lib/actions/settings"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Loader2 } from "lucide-react"

const INTERVAL_OPTIONS = [
  { label: "Desactivado",              value: "0" },
  { label: "15 segundos",              value: "15000" },
  { label: "30 segundos (por defecto)", value: "30000" },
  { label: "1 minuto",                 value: "60000" },
  { label: "2 minutos",                value: "120000" },
  { label: "5 minutos",                value: "300000" },
] as const

interface SettingsSistemaProps {
  currentInterval: string
}

export function SettingsSistema({ currentInterval }: SettingsSistemaProps) {
  const [value, setValue] = useState(currentInterval)
  const [pending, startTransition] = useTransition()
  const { toast } = useToast()

  const handleChange = (next: string) => {
    setValue(next)
    startTransition(async () => {
      const result = await upsertSetting("auto_refresh_interval", next)
      if (!result.success) {
        toast({ title: "Error al guardar", description: result.error, variant: "destructive" })
      }
    })
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold mb-1">Actualización automática</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Define cada cuánto tiempo se actualiza la información en pantalla para todos los usuarios conectados.
          La actualización se pausa automáticamente cuando la pestaña está en segundo plano.
        </p>
        <div className="rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <Label className="text-sm">Intervalo de actualización</Label>
            <div className="flex items-center gap-2">
              {pending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
              <Select value={value} onValueChange={handleChange}>
                <SelectTrigger className="w-56 h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INTERVAL_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="text-sm">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
```

### 6b — Sistema page

- [ ] **Step 2: Create `app/(dashboard)/admin/sistema/page.tsx`**

```tsx
import { Header } from "@/components/layout/header"
import { getSetting } from "@/lib/actions/settings"
import { SettingsSistema } from "@/components/admin/settings-sistema"

export default async function SistemaPage() {
  const interval = await getSetting("auto_refresh_interval")

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Sistema" subtitle="Configuración global de la aplicación" />
      <div className="flex-1 p-6">
        <SettingsSistema currentInterval={interval ?? "30000"} />
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Verify build**

```bash
pnpm build 2>&1 | head -20
```

Expected: clean, new route `/admin/sistema` appears in the build output.

- [ ] **Step 4: Manual test**

```bash
pnpm dev
```

- Navigate to `/admin/sistema` — confirm the "Sistema" tab in AdminNav is active and the interval Select renders showing "30 segundos (por defecto)".
- Change the interval to "1 minuto" — confirm a spinner appears, then disappears.
- Reload the page — confirm the saved value is reflected.
- Set to "Desactivado" — open the dashboard, confirm no refresh requests fire in DevTools Network.

- [ ] **Step 5: Commit**

```bash
git add components/admin/settings-sistema.tsx app/\(dashboard\)/admin/sistema/page.tsx
git commit -m "feat: add Sistema admin page with configurable auto-refresh interval"
```

---

## Task 7: Lint, tests, changelog, and PR

- [ ] **Step 1: Run tests**

```bash
pnpm test
```

Expected: all pass (no test files touch the new components).

- [ ] **Step 2: Run linter**

```bash
pnpm lint
```

Expected: clean.

- [ ] **Step 3: Bump version and update changelog in `lib/changelog.ts`**

Change `APP_VERSION` from `"0.5.0"` to `"0.5.1"` (UI improvements + new feature = minor, but since it's additive with no DB migration it can be a patch; use your judgement — use `"0.5.1"` for patch).

Add at the TOP of `CHANGELOG`:

```ts
{
  version: "0.5.1",
  date: "2026-03-11",
  title: "Actualización Automática y Hub de Administración",
  description:
    "Las páginas del dashboard ahora se actualizan automáticamente en un intervalo configurable. El panel de administración se reorganizó con navegación por pestañas.",
  changes: [
    {
      type: "new",
      title: "Actualización automática de pantallas",
      description:
        "El dashboard, transacciones y suscripciones se actualizan automáticamente cada 30 segundos (configurable). La actualización se pausa cuando la pestaña está en segundo plano y se reanuda al volver.",
    },
    {
      type: "new",
      title: "Hub de administración con pestañas",
      description:
        "Las secciones de administración (Solicitudes, Usuarios, Permisos, Sistema) ahora se acceden desde una sola entrada 'Administración' en el menú lateral, con navegación por pestañas dentro del hub.",
    },
    {
      type: "new",
      title: "Página Sistema en Administración",
      description:
        "Los administradores pueden configurar el intervalo de actualización automática (15s, 30s, 1min, 2min, 5min, o Desactivado) desde Administración → Sistema.",
    },
  ],
},
```

Update `"version"` in `package.json` to `"0.5.1"`.

- [ ] **Step 4: Commit version bump**

```bash
git add lib/changelog.ts package.json
git commit -m "chore: bump version to 0.5.1"
```

- [ ] **Step 5: Push and open PR**

```bash
git push origin HEAD
gh pr create --title "feat: auto-refresh + admin hub (v0.5.1)" --body "$(cat <<'EOF'
## Summary

- New `<AutoRefresh>` component in dashboard layout calls `router.refresh()` on a configurable interval, pausing when the browser tab is hidden
- Refresh interval stored in `settings` table under `auto_refresh_interval`; defaults to 30s
- Sidebar admin section collapsed from 3 flat links to a single "Administración" link
- New `<AdminNav>` tab bar added to admin layout: Solicitudes / Usuarios / Permisos / Sistema
- New `/admin/sistema` page where admins configure the refresh interval

## Test plan

- [ ] Open any dashboard page, check DevTools Network — requests fire every ~30s
- [ ] Background the tab — confirm requests stop; foreground it — confirm immediate refresh + resumption
- [ ] Navigate to `/admin/sistema`, change interval to 1 minuto, reload page to confirm persistence
- [ ] Set interval to Desactivado — confirm no refresh requests fire
- [ ] Verify sidebar shows single "Administración" link, active on all `/admin/*` routes
- [ ] Verify all 4 admin tabs navigate correctly and highlight active route
- [ ] `pnpm test` — all pass
- [ ] `pnpm lint` — clean

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```
