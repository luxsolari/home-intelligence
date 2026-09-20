# Cross-User Permission Scopes Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the member permission model with two new scopes — "other members' records" and "admin-owned records" — so admins can grant auditor-style cross-user edit/delete access per member, for both transactions and subscriptions.

**Architecture:** Add two columns (`others_member_edit_mode`, `others_admin_edit_mode`) to `member_permissions`. Extend `resolveEditMode` with a `scope` parameter. Replace the current hard-block for cross-user operations in all four server action paths (updateTransaction, deleteTransaction, updateSubscription, deleteSubscription) with scope-based permission checks. Update the admin permissions UI to a 3-column grid.

**Tech Stack:** PostgreSQL (Supabase migration), TypeScript, Next.js Server Actions, React (client component), shadcn/ui Select, Vitest

**Spec:** `docs/superpowers/specs/2026-03-11-cross-user-permission-scopes-design.md`

---

## Task 1: Database migration

**Files:**
- Create: `scripts/034-member-permissions-scope.sql`

- [ ] **Step 1: Write the migration**

```sql
-- scripts/034-member-permissions-scope.sql
ALTER TABLE member_permissions
  ADD COLUMN IF NOT EXISTS others_member_edit_mode TEXT NOT NULL DEFAULT 'request'
    CHECK (others_member_edit_mode IN ('allow', 'request', 'block')),
  ADD COLUMN IF NOT EXISTS others_admin_edit_mode TEXT NOT NULL DEFAULT 'block'
    CHECK (others_admin_edit_mode IN ('request', 'block'));
```

- [ ] **Step 2: Apply in Supabase SQL editor**

Paste the file contents into the Supabase dashboard SQL editor and run.
Verify with:
```sql
SELECT id, user_id, resource_type, edit_mode, others_member_edit_mode, others_admin_edit_mode
FROM member_permissions;
```
Expected: all existing rows now have `others_member_edit_mode = 'request'` and `others_admin_edit_mode = 'block'`.

- [ ] **Step 3: Commit**

```bash
git add scripts/034-member-permissions-scope.sql
git commit -m "chore: migration 034 - add cross-user permission scope columns"
```

---

## Task 2: TypeScript types

**Files:**
- Modify: `lib/types.ts` (lines 55–83)

- [ ] **Step 1: Add new types and extend MemberPermission**

Replace this block in `lib/types.ts`:

```ts
export type EditMode = "allow" | "request" | "block"
```

with:

```ts
export type EditMode = "allow" | "request" | "block"
export type OthersAdminEditMode = "request" | "block"
export type PermissionScope = "own" | "others_member" | "others_admin"
```

Then replace the `MemberPermission` interface (lines 76–83):

```ts
export interface MemberPermission {
  id: string
  user_id: string | null   // null = global default
  resource_type: "transaction" | "subscription"
  edit_mode: EditMode
  created_at: string
  updated_at: string
}
```

with:

```ts
export interface MemberPermission {
  id: string
  user_id: string | null   // null = global default
  resource_type: "transaction" | "subscription"
  edit_mode: EditMode                          // own records
  others_member_edit_mode: EditMode            // other members' records
  others_admin_edit_mode: OthersAdminEditMode  // admin-owned records (capped, no 'allow')
  created_at: string
  updated_at: string
}
```

- [ ] **Step 2: Verify no TS errors**

```bash
pnpm build 2>&1 | head -40
```

Expected: no new type errors (existing callers only use `edit_mode`, which still exists).

- [ ] **Step 3: Commit**

```bash
git add lib/types.ts
git commit -m "feat: add OthersAdminEditMode, PermissionScope types and extend MemberPermission"
```

---

## Task 3: resolveEditMode + getProfileById

**Files:**
- Modify: `lib/permission-utils.ts`
- Modify: `lib/actions/profiles.ts`
- Create: `lib/permission-utils.test.ts`

### 3a — Tests first

- [ ] **Step 1: Write failing tests**

Create `lib/permission-utils.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { resolveEditMode } from "./permission-utils"
import type { MemberPermission } from "./types"

function perm(overrides: Partial<MemberPermission>): MemberPermission {
  return {
    id: "1",
    user_id: null,
    resource_type: "transaction",
    edit_mode: "request",
    others_member_edit_mode: "request",
    others_admin_edit_mode: "block",
    created_at: "",
    updated_at: "",
    ...overrides,
  }
}

const USER_A = "user-a"
const USER_B = "user-b"

describe("resolveEditMode — own scope", () => {
  it("returns per-user override when present", () => {
    const perms = [
      perm({ user_id: null,   resource_type: "transaction", edit_mode: "block" }),
      perm({ user_id: USER_A, resource_type: "transaction", edit_mode: "allow" }),
    ]
    expect(resolveEditMode(USER_A, "transaction", perms, "own")).toBe("allow")
  })

  it("falls back to global when no per-user row", () => {
    const perms = [perm({ user_id: null, resource_type: "transaction", edit_mode: "block" })]
    expect(resolveEditMode(USER_A, "transaction", perms, "own")).toBe("block")
  })

  it("defaults to 'request' when no rows exist", () => {
    expect(resolveEditMode(USER_A, "transaction", [], "own")).toBe("request")
  })
})

describe("resolveEditMode — others_member scope", () => {
  it("returns per-user others_member_edit_mode when present", () => {
    const perms = [
      perm({ user_id: null,   resource_type: "transaction", others_member_edit_mode: "block" }),
      perm({ user_id: USER_A, resource_type: "transaction", others_member_edit_mode: "allow" }),
    ]
    expect(resolveEditMode(USER_A, "transaction", perms, "others_member")).toBe("allow")
  })

  it("falls back to global others_member_edit_mode", () => {
    const perms = [perm({ user_id: null, resource_type: "transaction", others_member_edit_mode: "allow" })]
    expect(resolveEditMode(USER_A, "transaction", perms, "others_member")).toBe("allow")
  })

  it("defaults to 'request' when no rows exist", () => {
    expect(resolveEditMode(USER_A, "transaction", [], "others_member")).toBe("request")
  })
})

describe("resolveEditMode — others_admin scope", () => {
  it("returns per-user others_admin_edit_mode when present", () => {
    const perms = [
      perm({ user_id: null,   resource_type: "transaction", others_admin_edit_mode: "block" }),
      perm({ user_id: USER_A, resource_type: "transaction", others_admin_edit_mode: "request" }),
    ]
    expect(resolveEditMode(USER_A, "transaction", perms, "others_admin")).toBe("request")
  })

  it("falls back to global others_admin_edit_mode", () => {
    const perms = [perm({ user_id: null, resource_type: "transaction", others_admin_edit_mode: "request" })]
    expect(resolveEditMode(USER_A, "transaction", perms, "others_admin")).toBe("request")
  })

  it("defaults to 'block' when no rows exist", () => {
    expect(resolveEditMode(USER_A, "transaction", [], "others_admin")).toBe("block")
  })
})

describe("resolveEditMode — resource_type isolation", () => {
  it("does not cross resource types", () => {
    const perms = [perm({ user_id: USER_A, resource_type: "subscription", edit_mode: "allow" })]
    expect(resolveEditMode(USER_A, "transaction", perms, "own")).toBe("request")
  })
})

describe("resolveEditMode — scope defaults to own", () => {
  it("behaves as own scope when scope omitted", () => {
    const perms = [perm({ user_id: USER_A, resource_type: "transaction", edit_mode: "allow" })]
    expect(resolveEditMode(USER_A, "transaction", perms)).toBe("allow")
  })
})
```

- [ ] **Step 2: Run tests — expect failures**

```bash
pnpm test 2>&1 | tail -20
```

Expected: multiple failures because `resolveEditMode` doesn't accept `scope` yet and `MemberPermission` doesn't have the new fields yet (type errors at compile time).

### 3b — Implementation

- [ ] **Step 3: Update resolveEditMode in `lib/permission-utils.ts`**

Replace the entire file with:

```ts
import type { EditMode, MemberPermission, PermissionScope } from "@/lib/types"

/**
 * Resolves the effective edit mode for a given user, resource type, and scope.
 * Per-user override takes precedence over global default.
 *
 * Scopes:
 *   "own"           — records created by the member themselves
 *   "others_member" — records created by other members
 *   "others_admin"  — records created by admins (capped at 'request', never 'allow')
 *
 * Falls back to safe defaults if no row exists:
 *   own / others_member → 'request'
 *   others_admin        → 'block'
 */
export function resolveEditMode(
  userId: string,
  resourceType: "transaction" | "subscription",
  permissions: MemberPermission[],
  scope: PermissionScope = "own",
): EditMode {
  const perUser = permissions.find(
    (p) => p.user_id === userId && p.resource_type === resourceType,
  )
  const global = permissions.find(
    (p) => p.user_id === null && p.resource_type === resourceType,
  )

  if (scope === "own") {
    return perUser?.edit_mode ?? global?.edit_mode ?? "request"
  }
  if (scope === "others_member") {
    return perUser?.others_member_edit_mode ?? global?.others_member_edit_mode ?? "request"
  }
  // others_admin — default block, never 'allow' (enforced by DB CHECK + UI)
  return perUser?.others_admin_edit_mode ?? global?.others_admin_edit_mode ?? "block"
}
```

- [ ] **Step 4: Run tests — expect all pass**

```bash
pnpm test 2>&1 | tail -20
```

Expected: all tests in `lib/permission-utils.test.ts` pass.

### 3c — getProfileById helper

- [ ] **Step 5: Add getProfileById to `lib/actions/profiles.ts`**

Add this function after `getAllProfiles` (after line 65):

```ts
export async function getProfileById(id: string): Promise<Pick<Profile, "role"> | null> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", id)
      .single()
    if (error) return null
    return data as Pick<Profile, "role">
  } catch {
    return null
  }
}
```

- [ ] **Step 6: Verify no TS errors**

```bash
pnpm build 2>&1 | head -40
```

- [ ] **Step 7: Commit**

```bash
git add lib/permission-utils.ts lib/permission-utils.test.ts lib/actions/profiles.ts
git commit -m "feat: extend resolveEditMode with scope parameter and add getProfileById helper"
```

---

## Task 4: upsertMemberPermission with field discriminator

**Files:**
- Modify: `lib/actions/member-permissions.ts`

The current function always writes to `edit_mode`. With three permission columns, it needs a `field` discriminator so each UI dropdown saves independently without overwriting the other columns.

- [ ] **Step 1: Replace upsertMemberPermission in `lib/actions/member-permissions.ts`**

Replace the `upsertMemberPermission` function (lines 30–81) with:

```ts
const FIELD_TO_COLUMN = {
  own:           "edit_mode",
  others_member: "others_member_edit_mode",
  others_admin:  "others_admin_edit_mode",
} as const

export async function upsertMemberPermission(
  userId: string | null,
  resourceType: "transaction" | "subscription",
  field: "own" | "others_member" | "others_admin",
  mode: EditMode,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile || profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden modificar permisos" }
    }

    const supabase = await createServerClient()
    const column = FIELD_TO_COLUMN[field]

    // Find existing row (handles null user_id correctly)
    let existingQuery = supabase
      .from("member_permissions")
      .select("id")
      .eq("resource_type", resourceType)
    existingQuery = userId === null
      ? existingQuery.is("user_id", null)
      : existingQuery.eq("user_id", userId)
    const { data: existing } = await existingQuery.maybeSingle()

    if (existing) {
      // Update only the column being changed
      const { error } = await supabase
        .from("member_permissions")
        .update({ [column]: mode, updated_at: new Date().toISOString() })
        .eq("id", existing.id)
      if (error) throw error
    } else {
      // Insert new row with safe defaults for all columns
      const { error } = await supabase
        .from("member_permissions")
        .insert({
          user_id: userId,
          resource_type: resourceType,
          edit_mode: "request",
          others_member_edit_mode: "request",
          others_admin_edit_mode: "block",
          [column]: mode,  // override the column being set
          updated_at: new Date().toISOString(),
        })
      if (error) throw error
    }

    revalidatePath("/configuracion")
    return { success: true }
  } catch (error) {
    logServerError("Error upserting member permission:", error)
    return { success: false, error: "Error al guardar permiso" }
  }
}
```

- [ ] **Step 2: Verify no TS errors**

```bash
pnpm build 2>&1 | head -40
```

Expected: TS will flag callers of `upsertMemberPermission` that don't pass `field` yet — those are fixed in Task 7 (UI). If only the UI calls it, you may see one error there; that's expected and will be resolved in Task 7.

- [ ] **Step 3: Commit**

```bash
git add lib/actions/member-permissions.ts
git commit -m "feat: add field discriminator to upsertMemberPermission"
```

---

## Task 5: updateTransaction + deleteTransaction — cross-user scope

**Files:**
- Modify: `lib/actions/transactions.ts`

Add import at top of file (after existing imports):

```ts
import { getProfileById } from "@/lib/actions/profiles"
import type { PermissionScope } from "@/lib/types"
```

### 5a — updateTransaction

- [ ] **Step 1: Replace the member block in updateTransaction (lines 366–389)**

Current code to replace:
```ts
  if (profile.role === "member") {
    // Verificar propiedad
    const { data: existing } = await supabase.from("transactions").select("created_by").eq("id", id).single()
    if (existing?.created_by !== user.id) {
      return { success: false, error: "Solo puedes editar tus propias transacciones" }
    }

    // Resolver modo de edición según permisos configurados
    const permissionsResult = await getMemberPermissions()
    const permissions = permissionsResult.data ?? []
    const mode = resolveEditMode(user.id, "transaction", permissions)

    if (mode === "block") {
      return { success: false, error: "Las ediciones de transacciones están bloqueadas para tu cuenta" }
    }

    if (mode === "request") {
      const { data: original } = await supabase.from("transactions").select("*").eq("id", id).single()
      const result = await requestEdit("transaction", id, updateData as Record<string, unknown>, original ?? {})
      if (!result.success) return result
      return { success: true, pending: true }
    }
    // mode === 'allow' → aplicar directamente
  }
```

Replace with:

```ts
  if (profile.role === "member") {
    const { data: existing } = await supabase.from("transactions").select("created_by").eq("id", id).single()
    const permissionsResult = await getMemberPermissions()
    const permissions = permissionsResult.data ?? []

    const isOwn = existing?.created_by === user.id
    let scope: PermissionScope = "own"
    if (!isOwn) {
      const ownerProfile = await getProfileById(existing?.created_by ?? "")
      scope = ownerProfile?.role === "admin" ? "others_admin" : "others_member"
    }

    const mode = resolveEditMode(user.id, "transaction", permissions, scope)

    if (mode === "block") {
      return { success: false, error: isOwn
        ? "Las ediciones de transacciones están bloqueadas para tu cuenta"
        : "No tienes permiso para editar este registro"
      }
    }

    if (mode === "request") {
      const { data: original } = await supabase.from("transactions").select("*").eq("id", id).single()
      const result = await requestEdit("transaction", id, updateData as Record<string, unknown>, original ?? {})
      if (!result.success) return result
      return { success: true, pending: true }
    }

    // mode === 'allow'
    if (!isOwn) {
      // Cross-user allow: RLS blocks user client — use admin client
      const adminClient = createAdminClient()
      const { error } = await adminClient.from("transactions").update(updateData).eq("id", id)
      if (error) return { success: false, error: error.message }
      revalidatePath("/")
      revalidatePath("/transacciones")
      return { success: true }
    }
    // Own allow: fall through to user client below
  }
```

### 5b — deleteTransaction

- [ ] **Step 2: Replace the member block in deleteTransaction (lines 410–431)**

Current code to replace:
```ts
  if (currentProfile.role === "member") {
    // Verificar propiedad — un miembro solo puede eliminar sus propios registros
    const supabase = await createClient()
    const { data: existing } = await supabase.from("transactions").select("created_by").eq("id", id).single()
    if (!existing || existing.created_by !== currentProfile.id) {
      return { success: false, error: "Solo puedes eliminar tus propias transacciones" }
    }

    const permissionsResult = await getMemberPermissions()
    const mode = resolveEditMode(currentProfile.id, "transaction", permissionsResult.data ?? [])

    if (mode === "block") {
      return { success: false, error: "Las eliminaciones de transacciones están bloqueadas para tu cuenta" }
    }

    if (mode === "request") {
      const result = await requestDeletion("transaction", id)
      if (!result.success) return result
      return { success: true, pending: true }
    }
    // mode === "allow" → caer al delete directo
  }
```

Replace with:

```ts
  if (currentProfile.role === "member") {
    const supabase = await createClient()
    const { data: existing } = await supabase.from("transactions").select("created_by").eq("id", id).single()
    const permissionsResult = await getMemberPermissions()
    const permissions = permissionsResult.data ?? []

    const isOwn = existing?.created_by === currentProfile.id
    let scope: PermissionScope = "own"
    if (!isOwn) {
      const ownerProfile = await getProfileById(existing?.created_by ?? "")
      scope = ownerProfile?.role === "admin" ? "others_admin" : "others_member"
    }

    const mode = resolveEditMode(currentProfile.id, "transaction", permissions, scope)

    if (mode === "block") {
      return { success: false, error: isOwn
        ? "Las eliminaciones de transacciones están bloqueadas para tu cuenta"
        : "No tienes permiso para eliminar este registro"
      }
    }

    if (mode === "request") {
      const result = await requestDeletion("transaction", id)
      if (!result.success) return result
      return { success: true, pending: true }
    }
    // mode === "allow" → caer al delete directo (admin client used below)
  }
```

- [ ] **Step 3: Verify no TS errors**

```bash
pnpm build 2>&1 | head -40
```

- [ ] **Step 4: Commit**

```bash
git add lib/actions/transactions.ts
git commit -m "feat: apply cross-user permission scopes to updateTransaction and deleteTransaction"
```

---

## Task 6: updateSubscription + deleteSubscription — cross-user scope

**Files:**
- Modify: `lib/actions/subscriptions.ts`

Add import at top of file (after existing imports):

```ts
import { getProfileById } from "@/lib/actions/profiles"
import type { PermissionScope } from "@/lib/types"
```

### 6a — updateSubscription

- [ ] **Step 1: Replace the member block in updateSubscription (lines 170–193)**

Current code to replace:
```ts
    if (profile.role === "member") {
      // Verificar propiedad
      const { data: existing } = await supabase.from("subscriptions").select("created_by").eq("id", id).single()
      if (existing?.created_by !== user.id) {
        return { success: false, error: "Solo puedes editar tus propias suscripciones" }
      }

      // Resolver modo de edición según permisos configurados
      const permissionsResult = await getMemberPermissions()
      const permissions = permissionsResult.data ?? []
      const mode = resolveEditMode(user.id, "subscription", permissions)

      if (mode === "block") {
        return { success: false, error: "Las ediciones de suscripciones están bloqueadas para tu cuenta" }
      }

      if (mode === "request") {
        const { data: original } = await supabase.from("subscriptions").select("*").eq("id", id).single()
        const result = await requestEdit("subscription", id, updateData as Record<string, unknown>, original ?? {})
        if (!result.success) return result
        return { success: true, pending: true }
      }
      // mode === 'allow' → aplicar directamente
    }
```

Replace with:

```ts
    if (profile.role === "member") {
      const { data: existing } = await supabase.from("subscriptions").select("created_by").eq("id", id).single()
      const permissionsResult = await getMemberPermissions()
      const permissions = permissionsResult.data ?? []

      const isOwn = existing?.created_by === user.id
      let scope: PermissionScope = "own"
      if (!isOwn) {
        const ownerProfile = await getProfileById(existing?.created_by ?? "")
        scope = ownerProfile?.role === "admin" ? "others_admin" : "others_member"
      }

      const mode = resolveEditMode(user.id, "subscription", permissions, scope)

      if (mode === "block") {
        return { success: false, error: isOwn
          ? "Las ediciones de suscripciones están bloqueadas para tu cuenta"
          : "No tienes permiso para editar este registro"
        }
      }

      if (mode === "request") {
        const { data: original } = await supabase.from("subscriptions").select("*").eq("id", id).single()
        const result = await requestEdit("subscription", id, updateData as Record<string, unknown>, original ?? {})
        if (!result.success) return result
        return { success: true, pending: true }
      }

      // mode === 'allow'
      if (!isOwn) {
        // Cross-user allow: RLS blocks user client — use admin client
        const adminClient = createAdminClient()
        const { error } = await adminClient.from("subscriptions").update(updateData).eq("id", id)
        if (error) return { success: false, error: error.message }
        revalidatePath("/suscripciones")
        revalidatePath("/")
        return { success: true }
      }
      // Own allow: fall through to user client below
    }
```

### 6b — deleteSubscription

- [ ] **Step 2: Replace the member block in deleteSubscription (lines 222–236)**

Current code to replace:
```ts
    if (currentProfile.role === "member") {
      // Verificar propiedad — un miembro solo puede eliminar sus propias suscripciones
      const supabase = await createServerClient()
      const { data: existing } = await supabase.from("subscriptions").select("created_by").eq("id", id).single()
      if (!existing || existing.created_by !== currentProfile.id) {
        return { success: false, error: "Solo puedes eliminar tus propias suscripciones" }
      }

      const permissionsResult = await getMemberPermissions()
      const mode = resolveEditMode(currentProfile.id, "subscription", permissionsResult.data ?? [])

      if (mode === "block") {
        return { success: false, error: "Las eliminaciones de suscripciones están bloqueadas para tu cuenta" }
      }

      if (mode === "request") {
        const result = await requestDeletion("subscription", id)
        if (!result.success) return result
        return { success: true, pending: true }
      }
      // mode === "allow" → caer al delete directo
    }
```

Replace with:

```ts
    if (currentProfile.role === "member") {
      const supabase = await createServerClient()
      const { data: existing } = await supabase.from("subscriptions").select("created_by").eq("id", id).single()
      const permissionsResult = await getMemberPermissions()
      const permissions = permissionsResult.data ?? []

      const isOwn = existing?.created_by === currentProfile.id
      let scope: PermissionScope = "own"
      if (!isOwn) {
        const ownerProfile = await getProfileById(existing?.created_by ?? "")
        scope = ownerProfile?.role === "admin" ? "others_admin" : "others_member"
      }

      const mode = resolveEditMode(currentProfile.id, "subscription", permissions, scope)

      if (mode === "block") {
        return { success: false, error: isOwn
          ? "Las eliminaciones de suscripciones están bloqueadas para tu cuenta"
          : "No tienes permiso para eliminar este registro"
        }
      }

      if (mode === "request") {
        const result = await requestDeletion("subscription", id)
        if (!result.success) return result
        return { success: true, pending: true }
      }
      // mode === "allow" → caer al delete directo (admin client used below)
    }
```

- [ ] **Step 3: Verify no TS errors**

```bash
pnpm build 2>&1 | head -40
```

- [ ] **Step 4: Commit**

```bash
git add lib/actions/subscriptions.ts
git commit -m "feat: apply cross-user permission scopes to updateSubscription and deleteSubscription"
```

---

## Task 7: Admin permissions UI

**Files:**
- Modify: `components/configuracion/settings-permissions.tsx`

The current UI renders a single dropdown per resource type. It becomes a 3-column grid: "Registros propios" / "Registros de miembros" / "Registros de administradores". The admin column only shows `request` and `block`.

- [ ] **Step 1: Replace the entire file**

```tsx
"use client"

import { useState, useTransition } from "react"
import { useToast } from "@/hooks/use-toast"
import { upsertMemberPermission, deleteMemberPermission } from "@/lib/actions/member-permissions"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Loader2 } from "lucide-react"
import type { EditMode, MemberPermission, OthersAdminEditMode } from "@/lib/types"
import type { Profile } from "@/lib/actions/profiles"

const EDIT_MODE_LABELS: Record<EditMode, string> = {
  allow:   "Permitir",
  request: "Solicitar aprobación",
  block:   "Bloquear",
}

const RESOURCE_LABELS: Record<string, string> = {
  transaction:  "Transacciones",
  subscription: "Suscripciones",
}

interface SettingsPermissionsProps {
  permissions: MemberPermission[]
  profiles: Profile[]
}

type ResourceType = "transaction" | "subscription"
type PermField = "own" | "others_member" | "others_admin"

// ── Reusable mode selector ────────────────────────────────────────────────────

function ModeSelect({
  value,
  onChange,
  pending,
  adminOnly = false,
  placeholder,
}: {
  value: EditMode | ""
  onChange: (mode: EditMode | "reset") => void
  pending: boolean
  adminOnly?: boolean   // only shows request + block (for admin-owned records)
  placeholder?: string
}) {
  const modes: EditMode[] = adminOnly ? ["request", "block"] : ["allow", "request", "block"]

  return (
    <div className="flex items-center gap-1">
      {pending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground shrink-0" />}
      <Select
        value={value || "__default__"}
        onValueChange={(v) => onChange(v === "__default__" ? "reset" : v as EditMode)}
      >
        <SelectTrigger className="w-44 h-7 text-xs">
          <SelectValue placeholder={placeholder ?? "Usar global"} />
        </SelectTrigger>
        <SelectContent>
          {placeholder === undefined && (
            <SelectItem value="__default__" className="text-xs text-muted-foreground">
              Usar global
            </SelectItem>
          )}
          {modes.map((mode) => (
            <SelectItem key={mode} value={mode} className="text-xs">
              {EDIT_MODE_LABELS[mode]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

// ── Column header row ─────────────────────────────────────────────────────────

function PermissionGridHeader() {
  return (
    <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 items-center px-4 py-2 border-b bg-muted/40">
      <span className="text-xs font-medium text-muted-foreground" />
      <span className="w-44 text-xs font-medium text-muted-foreground text-center">Registros propios</span>
      <span className="w-44 text-xs font-medium text-muted-foreground text-center">De miembros</span>
      <span className="w-44 text-xs font-medium text-muted-foreground text-center">De administradores</span>
    </div>
  )
}

// ── Global permission row (one per resource type) ─────────────────────────────

function GlobalPermissionRow({
  resourceType,
  permissions,
  onSave,
}: {
  resourceType: ResourceType
  permissions: MemberPermission[]
  onSave: (field: PermField, mode: EditMode) => Promise<void>
}) {
  const row = permissions.find((p) => p.user_id === null && p.resource_type === resourceType)

  const [ownMode,    setOwnMode]    = useState<EditMode>(row?.edit_mode               ?? "request")
  const [memberMode, setMemberMode] = useState<EditMode>(row?.others_member_edit_mode ?? "request")
  const [adminMode,  setAdminMode]  = useState<EditMode>(row?.others_admin_edit_mode  ?? "block")

  const [pendingOwn,    startOwn]    = useTransition()
  const [pendingMember, startMember] = useTransition()
  const [pendingAdmin,  startAdmin]  = useTransition()

  const handleOwn    = (m: EditMode | "reset") => { if (m === "reset") return; setOwnMode(m);    startOwn(async ()    => onSave("own",           m)) }
  const handleMember = (m: EditMode | "reset") => { if (m === "reset") return; setMemberMode(m); startMember(async () => onSave("others_member", m)) }
  const handleAdmin  = (m: EditMode | "reset") => { if (m === "reset") return; setAdminMode(m);  startAdmin(async ()  => onSave("others_admin",  m)) }

  return (
    <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 items-center px-4 py-3">
      <span className="text-sm font-medium">{RESOURCE_LABELS[resourceType]}</span>
      <ModeSelect value={ownMode}    onChange={handleOwn}    pending={pendingOwn}    placeholder="Seleccionar" />
      <ModeSelect value={memberMode} onChange={handleMember} pending={pendingMember} placeholder="Seleccionar" />
      <ModeSelect value={adminMode}  onChange={handleAdmin}  pending={pendingAdmin}  placeholder="Seleccionar" adminOnly />
    </div>
  )
}

// ── Per-user permission row (one per resource type per user) ──────────────────

function UserPermissionRow({
  profile,
  resourceType,
  permissions,
  onSave,
  onReset,
}: {
  profile: Profile
  resourceType: ResourceType
  permissions: MemberPermission[]
  onSave: (field: PermField, mode: EditMode) => Promise<void>
  onReset: (field: PermField) => Promise<void>
}) {
  const perUser = permissions.find((p) => p.user_id === profile.id && p.resource_type === resourceType)
  const global  = permissions.find((p) => p.user_id === null       && p.resource_type === resourceType)

  const [ownMode,    setOwnMode]    = useState<EditMode | "">(perUser?.edit_mode               ?? "")
  const [memberMode, setMemberMode] = useState<EditMode | "">(perUser?.others_member_edit_mode ?? "")
  const [adminMode,  setAdminMode]  = useState<EditMode | "">(perUser?.others_admin_edit_mode  ?? "")

  const [pendingOwn,    startOwn]    = useTransition()
  const [pendingMember, startMember] = useTransition()
  const [pendingAdmin,  startAdmin]  = useTransition()

  const handle = (
    field: PermField,
    setter: (v: EditMode | "") => void,
    starter: (fn: () => Promise<void>) => void,
  ) => (m: EditMode | "reset") => {
    if (m === "reset") { setter(""); starter(async () => onReset(field)) }
    else               { setter(m);  starter(async () => onSave(field, m)) }
  }

  const globalOwn    = global?.edit_mode               ?? "request"
  const globalMember = global?.others_member_edit_mode ?? "request"
  const globalAdmin  = global?.others_admin_edit_mode  ?? "block"

  return (
    <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 items-center px-4 py-2">
      <span className="text-xs text-muted-foreground">{RESOURCE_LABELS[resourceType]}</span>
      <div className="flex flex-col items-end gap-0.5">
        {!perUser && <span className="text-[10px] text-muted-foreground italic">(global: {EDIT_MODE_LABELS[globalOwn]})</span>}
        <ModeSelect value={ownMode}    onChange={handle("own",           setOwnMode,    startOwn)}    pending={pendingOwn} />
      </div>
      <div className="flex flex-col items-end gap-0.5">
        {!perUser && <span className="text-[10px] text-muted-foreground italic">(global: {EDIT_MODE_LABELS[globalMember]})</span>}
        <ModeSelect value={memberMode} onChange={handle("others_member", setMemberMode, startMember)} pending={pendingMember} />
      </div>
      <div className="flex flex-col items-end gap-0.5">
        {!perUser && <span className="text-[10px] text-muted-foreground italic">(global: {EDIT_MODE_LABELS[globalAdmin as OthersAdminEditMode]})</span>}
        <ModeSelect value={adminMode}  onChange={handle("others_admin",  setAdminMode,  startAdmin)}  pending={pendingAdmin} adminOnly />
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export function SettingsPermissions({ permissions, profiles }: SettingsPermissionsProps) {
  const { toast } = useToast()

  const saveGlobal = async (resourceType: ResourceType, field: PermField, mode: EditMode) => {
    const result = await upsertMemberPermission(null, resourceType, field, mode)
    if (!result.success) toast({ title: "Error", description: result.error, variant: "destructive" })
  }

  const savePerUser = async (userId: string, resourceType: ResourceType, field: PermField, mode: EditMode) => {
    const result = await upsertMemberPermission(userId, resourceType, field, mode)
    if (!result.success) toast({ title: "Error", description: result.error, variant: "destructive" })
  }

  const resetPerUser = async (userId: string, resourceType: ResourceType, field: PermField) => {
    // Deleting the whole row resets all three fields to global.
    // This is acceptable since all three are stored on one row.
    const result = await deleteMemberPermission(userId, resourceType)
    if (!result.success) toast({ title: "Error", description: result.error, variant: "destructive" })
  }

  const nonAdminProfiles = profiles.filter((p) => p.role !== "admin")

  return (
    <div className="space-y-8">
      {/* Globales */}
      <div>
        <h3 className="text-sm font-semibold mb-1">Valores globales</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Define el comportamiento predeterminado para todos los miembros sin excepción configurada.
        </p>
        <div className="rounded-lg border overflow-x-auto">
          <PermissionGridHeader />
          <div className="divide-y">
            {(["transaction", "subscription"] as ResourceType[]).map((type) => (
              <GlobalPermissionRow
                key={type}
                resourceType={type}
                permissions={permissions}
                onSave={(field, mode) => saveGlobal(type, field, mode)}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Por usuario */}
      <div>
        <h3 className="text-sm font-semibold mb-1">Excepciones por usuario</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Configura un comportamiento distinto al global para usuarios específicos.
          &quot;Usar global&quot; elimina la excepción del usuario.
        </p>
        {nonAdminProfiles.length === 0 ? (
          <div className="rounded-lg border bg-muted/20 p-6 text-center text-sm text-muted-foreground">
            No hay miembros para configurar excepciones.
          </div>
        ) : (
          <div className="rounded-lg border overflow-x-auto">
            {nonAdminProfiles.map((profile, idx) => (
              <div key={profile.id} className={idx > 0 ? "border-t" : ""}>
                <div className="flex items-center gap-2 px-4 pt-3 pb-1">
                  <div
                    className="h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                    style={{ backgroundColor: profile.avatar_color || "#6b7280" }}
                  >
                    {profile.full_name?.[0]?.toUpperCase() ?? "?"}
                  </div>
                  <span className="text-sm font-medium">{profile.full_name}</span>
                  <Badge variant="outline" className="text-[10px] h-4">{profile.role}</Badge>
                </div>
                <PermissionGridHeader />
                <div className="divide-y">
                  {(["transaction", "subscription"] as ResourceType[]).map((type) => (
                    <UserPermissionRow
                      key={type}
                      profile={profile}
                      resourceType={type}
                      permissions={permissions}
                      onSave={(field, mode) => savePerUser(profile.id, type, field, mode)}
                      onReset={(field) => resetPerUser(profile.id, type, field)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
```

> **Note on reset:** `deleteMemberPermission` deletes the whole row, resetting all three fields to global at once. If the UX requirement later becomes "reset individual fields independently", that would need a separate `resetSingleField` action that updates just that column to `NULL` (requiring nullable columns). For now, deleting the row is consistent with existing behaviour and acceptable.

- [ ] **Step 2: Verify no TS errors**

```bash
pnpm build 2>&1 | head -40
```

- [ ] **Step 3: Commit**

```bash
git add components/configuracion/settings-permissions.tsx
git commit -m "feat: 3-column permission grid for own / members / admin scopes"
```

---

## Task 8: Lint, tests, changelog, and PR

- [ ] **Step 1: Run all tests**

```bash
pnpm test
```

Expected: all tests pass, including the new `lib/permission-utils.test.ts` suite.

- [ ] **Step 2: Run linter**

```bash
pnpm lint
```

Expected: no errors or warnings.

- [ ] **Step 3: Bump version and update changelog in `lib/changelog.ts`**

Change `APP_VERSION` from `"0.4.3"` to `"0.5.0"` (new `feat` with DB schema change = minor bump).

Add a new entry at the TOP of the `CHANGELOG` array:

```ts
{
  version: "0.5.0",
  date: "2026-03-11",
  title: "Permisos de Alcance Cruzado",
  description:
    "Los administradores ahora pueden configurar qué pueden hacer los miembros con registros de otros usuarios — separando permisos para registros de miembros y de administradores.",
  changes: [
    {
      type: "new",
      title: "Permisos por alcance: propios, de miembros y de administradores",
      description:
        "El sistema de permisos ahora tiene tres columnas: qué puede hacer un miembro con sus propios registros, con registros de otros miembros, y con registros de administradores. Los registros de administradores están limitados a 'Bloquear' o 'Solicitar aprobación' como máximo.",
    },
    {
      type: "improved",
      title: "Miembros con rol de auditor",
      description:
        "Configurando 'Permitir' en las columnas de alcance cruzado, un miembro puede editar o eliminar registros de otros usuarios directamente, sin requerir aprobación del admin. Esto permite delegar control a usuarios de confianza.",
    },
  ],
},
```

Also update `"version"` in `package.json` from `"0.4.3"` to `"0.5.0"`.

- [ ] **Step 4: Commit version bump**

```bash
git add lib/changelog.ts package.json
git commit -m "chore: bump version to 0.5.0"
```

- [ ] **Step 5: Push and open PR**

```bash
git push origin HEAD
gh pr create \
  --title "feat: cross-user permission scopes (v0.5.0)" \
  --body "$(cat <<'EOF'
## Summary

- Adds two new permission columns to `member_permissions`: `others_member_edit_mode` and `others_admin_edit_mode`
- Members can now be granted allow/request/block on other members' records and request/block on admin records (via migration 034)
- `resolveEditMode` extended with a `scope` parameter; all four edit/delete server action paths now resolve cross-user scope from the owner's role
- Admin permissions UI updated to a 3-column grid

## Test plan

- [ ] Apply migration 034 in Supabase; verify existing rows get defaults (`request` / `block`)
- [ ] Open `/admin/permisos` — confirm 3-column grid renders for globals and per-user
- [ ] Set a member's "De miembros" to **Permitir** — verify they can edit/delete another member's transaction
- [ ] Set a member's "De miembros" to **Solicitar aprobación** — verify a pending request is created
- [ ] Set a member's "De administradores" to **Solicitar aprobación** — verify they can request on admin records
- [ ] Confirm "De administradores" dropdown never shows "Permitir"
- [ ] Run `pnpm test` — all pass
- [ ] Run `pnpm lint` — clean

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```
