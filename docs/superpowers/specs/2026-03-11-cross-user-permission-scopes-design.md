# Cross-User Permission Scopes — Design Spec

**Date:** 2026-03-11
**Status:** Approved

---

## Problem

The current permission model has a single `edit_mode` per `(user_id, resource_type)` that governs what a member can do to **any** record. Members are hard-blocked from editing or deleting records they didn't create, with no way to configure exceptions. This prevents "auditor"-style members who need limited cross-user edit/delete privileges on behalf of admins.

---

## Goal

Extend the permission model so admins can independently configure what a member may do to:
1. Their **own** records (existing behavior)
2. **Other members'** records (new)
3. **Admin-owned** records (new, capped at `request` — direct modification never allowed)

All three scopes apply to both **edits** and **deletes**.

---

## Database

**Migration `scripts/034-member-permissions-scope.sql`:**

```sql
ALTER TABLE member_permissions
  ADD COLUMN others_member_edit_mode TEXT NOT NULL DEFAULT 'request'
    CHECK (others_member_edit_mode IN ('allow', 'request', 'block')),
  ADD COLUMN others_admin_edit_mode TEXT NOT NULL DEFAULT 'block'
    CHECK (others_admin_edit_mode IN ('request', 'block'));
```

- Existing rows receive the defaults automatically (`request` for member-records, `block` for admin-records).
- The CHECK constraint on `others_admin_edit_mode` enforces the cap at the DB level — `allow` is structurally impossible.
- No changes to existing `edit_mode` column (remains the "own records" setting).

---

## TypeScript Types (`lib/types.ts`)

```ts
export type OthersAdminEditMode = "request" | "block"
export type PermissionScope = "own" | "others_member" | "others_admin"

export interface MemberPermission {
  id: string
  user_id: string | null
  resource_type: "transaction" | "subscription"
  edit_mode: EditMode                          // own records
  others_member_edit_mode: EditMode            // other members' records
  others_admin_edit_mode: OthersAdminEditMode  // admin-owned records (capped)
  created_at: string
  updated_at: string
}
```

---

## Permission Resolution (`lib/permission-utils.ts`)

`resolveEditMode` gains a `scope` parameter (defaults to `"own"` for backwards compatibility):

```ts
export function resolveEditMode(
  userId: string,
  resourceType: "transaction" | "subscription",
  permissions: MemberPermission[],
  scope: PermissionScope = "own",
): EditMode {
  const perUser = permissions.find(p => p.user_id === userId && p.resource_type === resourceType)
  const global  = permissions.find(p => p.user_id === null   && p.resource_type === resourceType)

  if (scope === "own") {
    return perUser?.edit_mode ?? global?.edit_mode ?? "request"
  }
  if (scope === "others_member") {
    return perUser?.others_member_edit_mode ?? global?.others_member_edit_mode ?? "request"
  }
  // others_admin — default block
  return perUser?.others_admin_edit_mode ?? global?.others_admin_edit_mode ?? "block"
}
```

---

## Profile Lookup Helper (`lib/actions/profiles.ts`)

A lightweight addition to look up a single profile's role — used in server actions to determine which scope applies:

```ts
export async function getProfileById(id: string): Promise<{ role: string } | null>
```

Single `.select("role").eq("id", id).single()` query via `createServerClient()`.

---

## Server Action — `upsertMemberPermission` (`lib/actions/member-permissions.ts`)

Adds a `field` discriminator so each scope's dropdown saves independently:

```ts
export async function upsertMemberPermission(
  userId: string | null,
  resourceType: "transaction" | "subscription",
  field: "own" | "others_member" | "others_admin",
  mode: EditMode,
): Promise<{ success: boolean; error?: string }>
```

`field` maps to the DB column:
- `"own"` → `edit_mode`
- `"others_member"` → `others_member_edit_mode`
- `"others_admin"` → `others_admin_edit_mode`

The existing manual update-or-insert logic for `userId === null` is preserved, updating only the column matching `field`.

---

## Server Actions — Edit & Delete Paths

**Applies to:** `updateTransaction`, `deleteTransaction`, `updateSubscription`, `deleteSubscription`

**Current behaviour:** when a member tries to edit/delete a record they don't own → hard error.
**New behaviour:** determine scope from record owner's role, resolve mode, act accordingly.

Shared logic (extracted to avoid duplication):

```ts
// After confirming existing.created_by !== currentUser.id:
const ownerProfile = await getProfileById(existing.created_by)
const scope: PermissionScope = ownerProfile?.role === "admin" ? "others_admin" : "others_member"
const mode = resolveEditMode(currentProfile.id, resourceType, permissions, scope)

if (mode === "block")   return { success: false, error: "No tienes permiso para modificar este registro" }
if (mode === "request") {
  // delete: await requestDeletion(resourceType, id)
  // edit:   await requestEdit(resourceType, id, updateData, original)
  return { success: true, pending: true }
}
// allow → proceed with adminClient
```

The `getMemberPermissions()` call is hoisted above the ownership check in each function so the result is reused for both scope resolution calls (own and cross-user).

---

## Admin UI (`components/configuracion/settings-permissions.tsx`)

The flat list of dropdowns becomes a 3-column grid per resource type:

| | Registros propios | Registros de miembros | Registros de administradores |
|---|---|---|---|
| Transacciones | [allow/request/block] | [allow/request/block] | [request/block only] |
| Suscripciones | [allow/request/block] | [allow/request/block] | [request/block only] |

- The "administradores" column's `SelectContent` only renders `request` and `block` options — `allow` is never shown.
- `GlobalPermissionRow` and `UserPermissionRow` components receive three `onSave` callbacks (one per field) instead of one.
- Per-user rows still show the inherited global value as hint text when no override is set, for all three columns.

---

## Files Changed

| File | Change |
|---|---|
| `scripts/034-member-permissions-scope.sql` | New migration |
| `lib/types.ts` | `OthersAdminEditMode`, `PermissionScope` types; extend `MemberPermission` |
| `lib/permission-utils.ts` | `PermissionScope` type + `scope` param on `resolveEditMode` |
| `lib/actions/profiles.ts` | `getProfileById` helper |
| `lib/actions/member-permissions.ts` | `field` param on `upsertMemberPermission` |
| `lib/actions/transactions.ts` | Cross-user scope check in `updateTransaction` + `deleteTransaction` |
| `lib/actions/subscriptions.ts` | Cross-user scope check in `updateSubscription` + `deleteSubscription` |
| `components/configuracion/settings-permissions.tsx` | 3-column grid UI |

---

## Out of Scope (separate features)

- Real-time UI updates (transactions, subscriptions, dashboard) without hard refresh
- Push notifications to members when a pending request is approved or denied
