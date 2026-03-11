# Request Notifications & History Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Notify members in-app when their pending edit/deletion requests are resolved, and give them a `/solicitudes` page to review their full request history.

**Architecture:** A `member_notified_at` column on both pending tables drives the notification bell — `getNotifications()` queries for unread resolved requests and maps them to `AppNotification` entries with a new `persistentDismiss` field. The popover calls a server action to set `member_notified_at` on dismiss/click. The `/solicitudes` route fetches the current user's full history via a new `getMyRequests()` action.

**Tech Stack:** Next.js 15 App Router, Supabase (PostgreSQL + RLS), React, Tailwind, shadcn/ui, Lucide icons, Supabase MCP for migrations.

---

## Chunk 1: Database & Types

### Task 1: Run Migration

**Files:**
- Create: `scripts/035-member-notified-at.sql`

- [ ] **Step 1: Write the migration file**

```sql
-- scripts/035-member-notified-at.sql
ALTER TABLE pending_deletions ADD COLUMN IF NOT EXISTS member_notified_at TIMESTAMPTZ;
ALTER TABLE pending_edits     ADD COLUMN IF NOT EXISTS member_notified_at TIMESTAMPTZ;

-- Backfill: existing resolved rows are already "seen" — mark them notified
-- so only future resolutions generate new notifications
UPDATE pending_deletions
  SET member_notified_at = resolved_at
  WHERE status IN ('approved', 'rejected') AND resolved_at IS NOT NULL;

UPDATE pending_edits
  SET member_notified_at = resolved_at
  WHERE status IN ('approved', 'rejected') AND resolved_at IS NOT NULL;
```

- [ ] **Step 2: Apply via Supabase MCP**

Use the `mcp__plugin_supabase_supabase__apply_migration` tool with the SQL above.
Expected: migration applies cleanly, no errors.

- [ ] **Step 3: Verify columns exist**

Use `mcp__plugin_supabase_supabase__execute_sql` to run:
```sql
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name IN ('pending_deletions', 'pending_edits')
  AND column_name = 'member_notified_at';
```
Expected: 2 rows returned.

- [ ] **Step 4: Commit**

```bash
git add scripts/035-member-notified-at.sql
git commit -m "chore: add member_notified_at to pending tables"
```

---

### Task 2: Extend TypeScript Types

**Files:**
- Modify: `lib/actions/notifications.ts` (lines 7–14, the `AppNotification` interface)

> **Note:** The spec's "Files Changed" table lists `lib/types.ts`, but `AppNotification` actually lives in `lib/actions/notifications.ts` (confirmed at line 7). The change goes there — `lib/types.ts` needs no modifications.

- [ ] **Step 1: Update `AppNotification` in `lib/actions/notifications.ts`**

Replace the existing interface (lines 7–14):

```ts
export interface AppNotification {
  id: string
  type: "warning" | "info" | "urgent"
  title: string
  description: string
  href?: string
  icon: "veraz" | "subscription" | "exchange" | "balance" | "trial" | "inbox"
  persistentDismiss?: {
    requestId: string
    requestType: "deletion" | "edit"
  }
}
```

- [ ] **Step 2: Run lint**

```bash
pnpm lint
```
Expected: no errors (the new fields are additive — no existing callers break).

- [ ] **Step 3: Commit**

```bash
git add lib/actions/notifications.ts
git commit -m "feat: extend AppNotification with inbox icon and persistentDismiss"
```

---

## Chunk 2: Server Actions

### Task 3: Add resolved-request notifications + dismiss action

**Files:**
- Modify: `lib/actions/notifications.ts`

The current `getNotifications()` is in `lib/actions/notifications.ts` (lines 16–192). Add a new query block at the **top** of the function body (before section 1 — Veraz), and add a new exported `dismissRequestNotification()` function at the bottom of the file.

- [ ] **Step 1: Add resolved-request query to `getNotifications()`**

After line 18 (`const notifications: AppNotification[] = []`) and before line 19 (`const now = new Date()`), insert:

```ts
  // 0. Resolved pending requests for current user
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      // Fetch resource labels helper
      async function getResourceLabel(
        resourceType: "transaction" | "subscription" | "asset",
        resourceId: string,
      ): Promise<string> {
        if (resourceType === "transaction") {
          const { data } = await supabase.from("transactions").select("description").eq("id", resourceId).single()
          return data?.description || "una transacción"
        }
        if (resourceType === "subscription") {
          const { data } = await supabase.from("subscriptions").select("service_name").eq("id", resourceId).single()
          return data?.service_name || "una suscripción"
        }
        const { data } = await supabase.from("assets").select("name").eq("id", resourceId).single()
        return data?.name || "un activo"
      }

      const RESOURCE_ROUTE: Record<string, string> = {
        transaction: "/transacciones",
        subscription: "/suscripciones",
        asset: "/activos",
      }

      const [{ data: unresolvedDeletions }, { data: unresolvedEdits }] = await Promise.all([
        supabase
          .from("pending_deletions")
          .select("id, resource_type, resource_id, status, resolved_at")
          .eq("requested_by", user.id)
          .in("status", ["approved", "rejected"])
          .is("member_notified_at", null),
        supabase
          .from("pending_edits")
          .select("id, resource_type, resource_id, status, resolved_at")
          .eq("requested_by", user.id)
          .in("status", ["approved", "rejected"])
          .is("member_notified_at", null),
      ])

      for (const row of (unresolvedDeletions || [])) {
        const label = await getResourceLabel(row.resource_type, row.resource_id)
        const approved = row.status === "approved"
        notifications.push({
          id: `deletion-resolved-${row.id}`,
          type: approved ? "info" : "warning",
          title: approved ? "Solicitud aprobada" : "Solicitud rechazada",
          description: `Tu solicitud de eliminación de "${label}" fue ${approved ? "aprobada" : "rechazada"}.`,
          href: RESOURCE_ROUTE[row.resource_type],
          icon: "inbox",
          persistentDismiss: { requestId: row.id, requestType: "deletion" },
        })
      }

      for (const row of (unresolvedEdits || [])) {
        const label = await getResourceLabel(row.resource_type, row.resource_id)
        const approved = row.status === "approved"
        notifications.push({
          id: `edit-resolved-${row.id}`,
          type: approved ? "info" : "warning",
          title: approved ? "Edición aprobada" : "Edición rechazada",
          description: `Tu solicitud de edición de "${label}" fue ${approved ? "aprobada" : "rechazada"}.`,
          href: RESOURCE_ROUTE[row.resource_type],
          icon: "inbox",
          persistentDismiss: { requestId: row.id, requestType: "edit" },
        })
      }
    }
  } catch {
    // Table may not have column yet
  }
```

- [ ] **Step 2: Add `dismissRequestNotification()` at bottom of `lib/actions/notifications.ts`**

Append after the closing `}` of `getNotifications()`:

```ts
export async function dismissRequestNotification(
  requestId: string,
  requestType: "deletion" | "edit",
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const table = requestType === "deletion" ? "pending_deletions" : "pending_edits"
    const { error } = await supabase
      .from(table)
      .update({ member_notified_at: new Date().toISOString() })
      .eq("id", requestId)
      .eq("requested_by", user.id) // members can only dismiss their own

    if (error) throw error
    return { success: true }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" }
  }
}
```

- [ ] **Step 3: Run lint**

```bash
pnpm lint
```
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add lib/actions/notifications.ts
git commit -m "feat: surface resolved-request notifications and add dismiss action"
```

---

### Task 4: Create `getMyRequests()` server action

**Files:**
- Create: `lib/actions/solicitudes.ts`

- [ ] **Step 1: Create the file**

```ts
"use server"

import { createClient } from "@/lib/supabase/server"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { logServerError } from "@/lib/server-error-utils"

export type RequestStatus = "pending" | "approved" | "rejected"
export type RequestType = "deletion" | "edit"

export interface MyRequest {
  id: string
  requestType: RequestType
  resourceType: "transaction" | "subscription" | "asset"
  resourceLabel: string
  status: RequestStatus
  requestedAt: string
  resolvedAt: string | null
  resolverName: string | null
}

export async function getMyRequests(): Promise<{
  success: boolean
  data?: MyRequest[]
  error?: string
}> {
  try {
    const supabase = await createClient()
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }

    const [{ data: deletions }, { data: edits }] = await Promise.all([
      supabase
        .from("pending_deletions")
        .select("id, resource_type, resource_id, status, requested_at, resolved_at, resolved_by")
        .eq("requested_by", profile.id)
        .order("requested_at", { ascending: false }),
      supabase
        .from("pending_edits")
        .select("id, resource_type, resource_id, status, requested_at, resolved_at, resolved_by")
        .eq("requested_by", profile.id)
        .order("requested_at", { ascending: false }),
    ])

    const allRows = [
      ...(deletions || []).map((r) => ({ ...r, requestType: "deletion" as RequestType })),
      ...(edits || []).map((r) => ({ ...r, requestType: "edit" as RequestType })),
    ]

    // Collect resource IDs by type for batch fetching
    const txIds = allRows.filter((r) => r.resource_type === "transaction").map((r) => r.resource_id)
    const subIds = allRows.filter((r) => r.resource_type === "subscription").map((r) => r.resource_id)
    const assetIds = allRows.filter((r) => r.resource_type === "asset").map((r) => r.resource_id)
    const resolverIds = [...new Set(allRows.map((r) => r.resolved_by).filter(Boolean))] as string[]

    const [txRes, subRes, assetRes, resolverRes] = await Promise.all([
      txIds.length > 0
        ? supabase.from("transactions").select("id, description").in("id", txIds)
        : { data: [] },
      subIds.length > 0
        ? supabase.from("subscriptions").select("id, service_name").in("id", subIds)
        : { data: [] },
      assetIds.length > 0
        ? supabase.from("assets").select("id, name").in("id", assetIds)
        : { data: [] },
      resolverIds.length > 0
        ? supabase.from("profiles").select("id, full_name").in("id", resolverIds)
        : { data: [] },
    ])

    const labelMap = new Map<string, string>()
    for (const r of (txRes.data || [])) labelMap.set(r.id, r.description || "Transacción")
    for (const r of (subRes.data || [])) labelMap.set(r.id, r.service_name || "Suscripción")
    for (const r of (assetRes.data || [])) labelMap.set(r.id, r.name || "Activo")

    const resolverMap = new Map<string, string>()
    for (const r of (resolverRes.data || [])) resolverMap.set(r.id, r.full_name)

    const result: MyRequest[] = allRows.map((row) => ({
      id: row.id,
      requestType: row.requestType,
      resourceType: row.resource_type as MyRequest["resourceType"],
      resourceLabel: labelMap.get(row.resource_id) ?? "Recurso eliminado",
      status: row.status as RequestStatus,
      requestedAt: row.requested_at,
      resolvedAt: row.resolved_at ?? null,
      resolverName: row.resolved_by ? (resolverMap.get(row.resolved_by) ?? null) : null,
    }))

    // Sort combined list by requestedAt desc
    result.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime())

    return { success: true, data: result }
  } catch (error) {
    logServerError("Error fetching my requests:", error)
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" }
  }
}
```

- [ ] **Step 2: Run lint**

```bash
pnpm lint
```
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add lib/actions/solicitudes.ts
git commit -m "feat: add getMyRequests server action for member request history"
```

---

## Chunk 3: UI

### Task 5: Update Notifications Popover

> **Depends on Task 3** — imports `dismissRequestNotification` which is added in Task 3. Do not attempt this task before Task 3 is committed.

**Files:**
- Modify: `components/layout/notifications-popover.tsx`

The popover needs to:
1. Add `Inbox` to the icon map
2. Add a `"Solicitudes"` group label above request-resolved notifications
3. On dismiss (×), call `dismissRequestNotification()` if `persistentDismiss` is set
4. On link click, call `dismissRequestNotification()` if `persistentDismiss` is set

- [ ] **Step 1: Update the popover**

Replace the full content of `components/layout/notifications-popover.tsx` with:

```tsx
"use client"

import { useState, useCallback, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Bell,
  AlertTriangle,
  CreditCard,
  DollarSign,
  TrendingDown,
  FlaskConical,
  ShieldCheck,
  Inbox,
  X,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { AppNotification } from "@/lib/actions/notifications"
import { dismissRequestNotification } from "@/lib/actions/notifications"
import Link from "next/link"

interface NotificationsPopoverProps {
  initialNotifications: AppNotification[]
}

const iconMap = {
  veraz: ShieldCheck,
  subscription: CreditCard,
  exchange: DollarSign,
  balance: TrendingDown,
  trial: FlaskConical,
  inbox: Inbox,
}

const typeStyles = {
  urgent: "border-l-expense bg-expense/5",
  warning: "border-l-amber-500 bg-amber-500/5",
  info: "border-l-blue-500 bg-blue-500/5",
}

const dotStyles = {
  urgent: "bg-expense",
  warning: "bg-amber-500",
  info: "bg-blue-500",
}

export function NotificationsPopover({ initialNotifications }: NotificationsPopoverProps) {
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set()
    try {
      const stored = sessionStorage.getItem("home_intelligence_dismissed_notifs")
      return stored ? new Set(JSON.parse(stored)) : new Set()
    } catch {
      return new Set()
    }
  })
  const [notifications] = useState(initialNotifications)
  const [, startTransition] = useTransition()

  const visibleNotifications = notifications.filter((n) => !dismissed.has(n.id))
  const count = visibleNotifications.length

  const persistDismiss = useCallback((notification: AppNotification) => {
    if (!notification.persistentDismiss) return
    const { requestId, requestType } = notification.persistentDismiss
    startTransition(async () => {
      await dismissRequestNotification(requestId, requestType)
    })
  }, [])

  const handleDismiss = useCallback(
    (notification: AppNotification) => {
      const newDismissed = new Set(dismissed)
      newDismissed.add(notification.id)
      setDismissed(newDismissed)
      try {
        sessionStorage.setItem("home_intelligence_dismissed_notifs", JSON.stringify([...newDismissed]))
      } catch {
        // sessionStorage not available
      }
      persistDismiss(notification)
    },
    [dismissed, persistDismiss],
  )

  const handleDismissAll = useCallback(() => {
    const allIds = new Set(notifications.map((n) => n.id))
    setDismissed(allIds)
    try {
      sessionStorage.setItem("home_intelligence_dismissed_notifs", JSON.stringify([...allIds]))
    } catch {
      // sessionStorage not available
    }
    // Only fire server action for notifications that need persistent dismiss
    for (const n of notifications) {
      if (n.persistentDismiss) persistDismiss(n)
    }
  }, [notifications, persistDismiss])

  const handleLinkClick = useCallback(
    (notification: AppNotification) => {
      setOpen(false)
      // Also dismiss persistently on click-through
      const newDismissed = new Set(dismissed)
      newDismissed.add(notification.id)
      setDismissed(newDismissed)
      try {
        sessionStorage.setItem("home_intelligence_dismissed_notifs", JSON.stringify([...newDismissed]))
      } catch {}
      persistDismiss(notification)
    },
    [dismissed, persistDismiss],
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative">
          <Bell className="h-4 w-4" />
          {count > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-expense text-[10px] font-medium text-expense-foreground">
              {count > 9 ? "9+" : count}
            </span>
          )}
          <span className="sr-only">
            {count > 0 ? `${count} notificaciones` : "Sin notificaciones"}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0" sideOffset={8}>
        {/* Header */}
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h3 className="font-serif text-sm font-semibold">Notificaciones</h3>
          {count > 0 && (
            <button
              type="button"
              onClick={handleDismissAll}
              className="text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Descartar todas
            </button>
          )}
        </div>

        {/* Notifications list */}
        <div className="max-h-80 overflow-y-auto">
          {visibleNotifications.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <Bell className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">No hay notificaciones</p>
              <p className="text-xs text-muted-foreground/70">Todo en orden por ahora</p>
            </div>
          ) : (
            <>
              {/* Group label for request notifications */}
              {visibleNotifications.some((n) => n.persistentDismiss) && (
                <div className="border-b px-4 py-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Solicitudes
                </div>
              )}
            {visibleNotifications.map((notification) => {
              const Icon = iconMap[notification.icon] || AlertTriangle
              return (
                <div
                  key={notification.id}
                  className={cn(
                    "group relative border-b border-l-2 last:border-b-0",
                    typeStyles[notification.type],
                  )}
                >
                  <div className="flex items-start gap-3 px-4 py-3">
                    <div className="mt-0.5 flex-shrink-0">
                      <div className={cn("flex h-7 w-7 items-center justify-center rounded-full", dotStyles[notification.type] + "/15")}>
                        <Icon className={cn("h-3.5 w-3.5", {
                          "text-expense": notification.type === "urgent",
                          "text-amber-600": notification.type === "warning",
                          "text-blue-600": notification.type === "info",
                        })} />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      {notification.href ? (
                        <Link
                          href={notification.href}
                          onClick={() => handleLinkClick(notification)}
                          className="block hover:underline"
                        >
                          <p className="text-sm font-medium leading-tight">{notification.title}</p>
                        </Link>
                      ) : (
                        <p className="text-sm font-medium leading-tight">{notification.title}</p>
                      )}
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {notification.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDismiss(notification)}
                      className="mt-0.5 flex-shrink-0 rounded p-0.5 text-muted-foreground/50 opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span className="sr-only">Descartar</span>
                    </button>
                  </div>
                </div>
              )
            })}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
```

- [ ] **Step 2: Run lint**

```bash
pnpm lint
```
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add components/layout/notifications-popover.tsx
git commit -m "feat: handle persistent dismiss for resolved-request notifications"
```

---

### Task 6: Create My Requests history component

**Files:**
- Create: `components/solicitudes/my-requests.tsx`

- [ ] **Step 1: Create the component**

```tsx
"use client"

import type { MyRequest } from "@/lib/actions/solicitudes"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { Clock, CheckCircle2, XCircle, FileEdit, Trash2 } from "lucide-react"

const STATUS_CONFIG = {
  pending:  { label: "Pendiente", icon: Clock,         className: "bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  approved: { label: "Aprobado",  icon: CheckCircle2,  className: "bg-income/10 text-income" },
  rejected: { label: "Rechazado", icon: XCircle,       className: "bg-expense/10 text-expense" },
} as const

const RESOURCE_LABELS: Record<string, string> = {
  transaction:  "Transacción",
  subscription: "Suscripción",
  asset:        "Activo",
}

function RequestRow({ request }: { request: MyRequest }) {
  const status = STATUS_CONFIG[request.status]
  const StatusIcon = status.icon
  const TypeIcon = request.requestType === "edit" ? FileEdit : Trash2

  return (
    <div className="flex items-start gap-3 border-b py-3 last:border-b-0">
      <div className="mt-0.5 flex-shrink-0 text-muted-foreground">
        <TypeIcon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {RESOURCE_LABELS[request.resourceType] ?? request.resourceType}
          </span>
          <span className="font-medium text-sm truncate">{request.resourceLabel}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span>Solicitado: {formatDateOnlyCompactAR(request.requestedAt.slice(0, 10))}</span>
          {request.resolvedAt && (
            <span>
              Resuelto: {formatDateOnlyCompactAR(request.resolvedAt.slice(0, 10))}
              {request.resolverName && ` por ${request.resolverName}`}
            </span>
          )}
        </div>
      </div>
      <div className="flex-shrink-0">
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}>
          <StatusIcon className="h-3 w-3" />
          {status.label}
        </span>
      </div>
    </div>
  )
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
      <Clock className="h-8 w-8 opacity-30" />
      <p className="text-sm">No hay {label}</p>
    </div>
  )
}

interface MyRequestsProps {
  requests: MyRequest[]
}

export function MyRequests({ requests }: MyRequestsProps) {
  const edits     = requests.filter((r) => r.requestType === "edit")
  const deletions = requests.filter((r) => r.requestType === "deletion")

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 font-serif text-base font-semibold">Solicitudes de edición</h2>
        {edits.length === 0
          ? <EmptyState label="solicitudes de edición" />
          : <div>{edits.map((r) => <RequestRow key={r.id} request={r} />)}</div>
        }
      </section>

      <section>
        <h2 className="mb-3 font-serif text-base font-semibold">Solicitudes de eliminación</h2>
        {deletions.length === 0
          ? <EmptyState label="solicitudes de eliminación" />
          : <div>{deletions.map((r) => <RequestRow key={r.id} request={r} />)}</div>
        }
      </section>
    </div>
  )
}
```

- [ ] **Step 2: Run lint**

```bash
pnpm lint
```
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add components/solicitudes/my-requests.tsx
git commit -m "feat: add MyRequests history component"
```

---

### Task 7: Create `/solicitudes` page

**Files:**
- Create: `app/(dashboard)/solicitudes/page.tsx`

- [ ] **Step 1: Create the page**

```tsx
import { Header } from "@/components/layout/header"
import { getMyRequests } from "@/lib/actions/solicitudes"
import { MyRequests } from "@/components/solicitudes/my-requests"

export default async function SolicitudesPage() {
  const result = await getMyRequests()

  return (
    <div className="flex flex-col">
      <Header title="Mis Solicitudes" subtitle="Historial de solicitudes de edición y eliminación" />
      <div className="p-6">
        <MyRequests requests={result.data ?? []} />
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Verify the route renders**

Visit `http://localhost:3000/solicitudes` — expected: page loads with two sections (Ediciones / Eliminaciones), each with an empty state or real data.

- [ ] **Step 3: Commit**

```bash
git add app/\(dashboard\)/solicitudes/page.tsx
git commit -m "feat: add /solicitudes member history page"
```

---

### Task 8: Add sidebar link

**Files:**
- Modify: `components/layout/sidebar.tsx`

The sidebar shows `profile.role`. Add "Mis Solicitudes" visible to `member` and `admin` (not `viewer`).

- [ ] **Step 1: Add `Inbox` to imports**

In `components/layout/sidebar.tsx`, add `Inbox` to the lucide-react import line:

```ts
import {
  LayoutDashboard,
  Receipt,
  Calendar,
  BarChart3,
  CreditCard,
  DollarSign,
  Wallet,
  Settings,
  Shield,
  Info,
  Inbox,
} from "lucide-react"
```

- [ ] **Step 2: Add the link in the sidebar JSX**

In the "Admin Navigation" block (currently `{profile.role === "admin" && ...}`), add a new block **above** it for member + admin:

```tsx
      {/* Mis Solicitudes — visible to member and admin, not viewer */}
      {profile.role !== "viewer" && (
        <div className="border-t border-border px-3 py-4">
          <Link
            href="/solicitudes"
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              pathname === "/solicitudes"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Inbox className="h-4 w-4" />
            Mis Solicitudes
          </Link>
        </div>
      )}
```

- [ ] **Step 3: Run lint**

```bash
pnpm lint
```
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add components/layout/sidebar.tsx
git commit -m "feat: add Mis Solicitudes link to sidebar"
```

---

### Task 9: Changelog, version bump, tests, and PR

**Files:**
- Modify: `lib/changelog.ts`
- Modify: `package.json`

- [ ] **Step 1: Run full test suite**

```bash
pnpm test
```
Expected: all 38 tests pass.

- [ ] **Step 2: Run lint**

```bash
pnpm lint
```
Expected: clean.

- [ ] **Step 3: Bump version to 0.5.3 and add changelog entry**

In `lib/changelog.ts`, change `APP_VERSION` to `"0.5.3"` and add at the **top** of `CHANGELOG`:

```ts
  {
    version: "0.5.3",
    date: "2026-03-11",
    title: "El Mensajero",
    description:
      "Los miembros ahora reciben notificaciones cuando sus solicitudes son aprobadas o rechazadas, y pueden consultar su historial completo.",
    changes: [
      {
        type: "new",
        title: "Notificaciones de solicitudes resueltas",
        description:
          "El campanita muestra una notificación persistente cuando un administrador aprueba o rechaza una solicitud de edición o eliminación. Al hacer clic se navega al recurso y la notificación se descarta definitivamente.",
      },
      {
        type: "new",
        title: "Historial de solicitudes",
        description:
          "Nueva sección 'Mis Solicitudes' en la barra lateral. Muestra el historial completo de solicitudes del usuario con estado (pendiente, aprobado, rechazado) y quién las resolvió.",
      },
    ],
  },
```

In `package.json`, change `"version"` to `"0.5.3"`.

- [ ] **Step 4: Commit version bump**

```bash
git add lib/changelog.ts package.json
git commit -m "chore: bump version to 0.5.3 (El Mensajero)"
```

- [ ] **Step 5: Push and open PR**

```bash
git push
gh pr create \
  --title "feat: request notifications and member history (v0.5.3)" \
  --body "Adds persistent bell notifications when pending edit/deletion requests are resolved, and a /solicitudes history page accessible from the sidebar."
```
