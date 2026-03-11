# Request Notifications & History — Design Spec

**Date:** 2026-03-11
**Status:** Approved

---

## Problem

When an admin approves or rejects a member's pending edit or deletion request, the member has no way of knowing. They only discover the outcome by noticing the change on a page (if approved) or by never seeing a change and assuming rejection. There is no history of their past requests.

---

## Goal

1. Surface a persistent in-app notification in the existing bell when a member's request is resolved (approved or rejected), linking to the affected resource.
2. Provide a `/solicitudes` history page where members can review all their past and pending requests with status and resolution details.

---

## Database

**Migration `scripts/035-member-notified-at.sql`:**

```sql
ALTER TABLE pending_deletions ADD COLUMN IF NOT EXISTS member_notified_at TIMESTAMPTZ;
ALTER TABLE pending_edits     ADD COLUMN IF NOT EXISTS member_notified_at TIMESTAMPTZ;

-- Backfill: mark all already-resolved rows as already-notified
-- so only future resolutions generate new notifications
UPDATE pending_deletions SET member_notified_at = resolved_at WHERE status IN ('approved', 'rejected') AND resolved_at IS NOT NULL;
UPDATE pending_edits     SET member_notified_at = resolved_at WHERE status IN ('approved', 'rejected') AND resolved_at IS NOT NULL;
```

- `NULL` = unread (notification visible)
- Set to `now()` when the member clicks the notification link or dismisses it
- Backfill ensures no flood of old notifications on deploy

---

## TypeScript Types (`lib/types.ts`)

```ts
// Extend AppNotification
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

`persistentDismiss` absent → existing sessionStorage-only behavior (no regression).

---

## Data Layer

### `getNotifications()` (`lib/actions/notifications.ts`)

Gains a new query block at the top of the function. Fetches resolved requests for the current user where `member_notified_at IS NULL`:

```ts
// Query both tables in parallel
const [unreedDeletions, unreadEdits] = await Promise.all([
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
```

Each row maps to an `AppNotification`:
- `icon: "inbox"`
- `type: "info"` (approved) or `"warning"` (rejected)
- `title`: `"Solicitud aprobada"` / `"Solicitud rechazada"`
- `description`: `"Tu solicitud de [eliminación|edición] de [resource label] fue [aprobada|rechazada]."`
- `href`: resource list route (`/transacciones`, `/suscripciones`, `/activos`)
- `persistentDismiss`: `{ requestId: row.id, requestType: "deletion" | "edit" }`

Resource labels are fetched in a small batch (same pattern as existing admin enrichment).

### `dismissRequestNotification(requestId, requestType)` (`lib/actions/notifications.ts`)

New exported server action:

```ts
export async function dismissRequestNotification(
  requestId: string,
  requestType: "deletion" | "edit",
): Promise<{ success: boolean; error?: string }>
```

Sets `member_notified_at = now()` on the appropriate table row. Validates that `requested_by = currentUser.id` before updating (members can only dismiss their own).

### `getMyRequests()` (`lib/actions/solicitudes.ts`)

New server action returning the current user's full request history (all statuses):

```ts
export interface MyRequest {
  id: string
  requestType: "deletion" | "edit"
  resourceType: "transaction" | "subscription" | "asset"
  resourceLabel: string
  status: "pending" | "approved" | "rejected"
  requestedAt: string
  resolvedAt: string | null
  resolverName: string | null
}

export async function getMyRequests(): Promise<{ success: boolean; data?: MyRequest[]; error?: string }>
```

Fetches from both `pending_deletions` and `pending_edits` where `requested_by = currentUser.id`, enriches with resource labels and resolver profile names, merges and sorts by `requested_at DESC`.

---

## Notifications Popover (`components/layout/notifications-popover.tsx`)

- Request-resolved notifications rendered at the top under a `"Solicitudes"` group label
- Each entry: `Inbox` icon + title + description + chevron (link) or `×` (close)
- **Click link**: navigate to `href` + call `dismissRequestNotification()` + remove from local list
- **Click ×**: call `dismissRequestNotification()` + remove from local list (no navigation)
- Notifications without `persistentDismiss` unchanged — sessionStorage behavior preserved

---

## History Page (`app/(dashboard)/solicitudes/page.tsx`)

Server Component. Calls `getMyRequests()` and renders `<MyRequests>` client component.

Route visible in sidebar with `Inbox` icon, shown to `member` and `admin` roles only (viewers never make requests).

### `components/solicitudes/my-requests.tsx`

Client component rendering two sections:

**Ediciones** and **Eliminaciones**, each a list sorted `requested_at DESC`. Each row:

| Field | Display |
|-------|---------|
| Resource | Type badge + label |
| Status | `pending` → amber, `approved` → green, `rejected` → red |
| Solicitado | Formatted date |
| Resuelto | Formatted date + resolver name, or `—` if pending |

Read-only. No actions.

---

## Files Changed

| File | Change |
|------|--------|
| `scripts/035-member-notified-at.sql` | New migration + backfill |
| `lib/types.ts` | `persistentDismiss` on `AppNotification`, `"inbox"` icon variant |
| `lib/actions/notifications.ts` | Resolved-request query in `getNotifications()` + `dismissRequestNotification()` |
| `lib/actions/solicitudes.ts` | New — `getMyRequests()` |
| `components/layout/notifications-popover.tsx` | Handle `persistentDismiss` on dismiss/click |
| `app/(dashboard)/solicitudes/page.tsx` | New — history page |
| `components/solicitudes/my-requests.tsx` | New — history list component |
| `components/layout/sidebar.tsx` | Add "Mis solicitudes" link (member + admin only) |

No changes to admin pages, existing Server Actions, or RLS policies.
