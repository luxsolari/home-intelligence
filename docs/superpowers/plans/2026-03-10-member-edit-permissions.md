# Member Edit Permissions Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current "block member edits" with a permission-aware flow where edits by members either apply directly, queue for admin approval, or are blocked — configurable globally and per-user.

**Architecture:** Two new DB tables (`pending_edits`, `member_permissions`) mirror the existing `pending_deletions` pattern. `updateTransaction`/`updateSubscription` check the resolved edit mode before deciding to apply, queue, or reject. The admin solicitudes page gains a second section for pending edits; Configuración gains a Permisos tab (admin-only) with global + per-user controls.

**Tech Stack:** Next.js App Router, Supabase (PostgreSQL + RLS), React Server Components, shadcn/ui, TypeScript strict, Server Actions.

---

## Files Summary

| Action | File | Responsibility |
|--------|------|----------------|
| Create | `scripts/031-pending-edits-and-permissions.sql` | DB migration: `pending_edits` + `member_permissions` tables + RLS |
| Create | `lib/actions/pending-edits.ts` | `requestEdit`, `getPendingEdits`, `resolveEdit` |
| Create | `lib/actions/member-permissions.ts` | `getMemberPermissions`, `upsertMemberPermission`, `resolveEditMode` |
| Create | `components/admin/pending-edits-section.tsx` | Admin UI: list + approve/reject pending edits with diff |
| Create | `components/configuracion/settings-permissions.tsx` | Admin settings UI: global + per-user edit mode controls |
| Modify | `lib/types.ts` | Add `EditMode`, `PendingEdit`, `PendingEditWithDetail`, `MemberPermission` |
| Modify | `lib/actions/transactions.ts` | Extract `buildTransactionUpdateData()`, modify `updateTransaction` to check/route by mode |
| Modify | `lib/actions/subscriptions.ts` | Extract `buildSubscriptionUpdateData()`, modify `updateSubscription` to check/route by mode |
| Modify | `app/(dashboard)/admin/solicitudes/page.tsx` | Fetch + render pending edits section alongside deletions |
| Modify | `app/(dashboard)/configuracion/page.tsx` | Fetch `getMemberPermissions` + `getAllProfiles` for permissions tab |
| Modify | `app/(dashboard)/configuracion/settings-client.tsx` | Add admin-only Permisos tab |

---

## Data Model

### `pending_edits` table
```sql
id            uuid PK
resource_type text  CHECK IN ('transaction','subscription')
resource_id   uuid  NOT NULL
requested_by  uuid  REFERENCES auth.users(id)
requested_at  timestamptz DEFAULT now()
status        text  DEFAULT 'pending' CHECK IN ('pending','approved','rejected')
resolved_by   uuid  REFERENCES auth.users(id)
resolved_at   timestamptz
notes         text
proposed_data jsonb NOT NULL   -- processed update object (ready to .update())
original_data jsonb            -- snapshot at time of request (for diff display)
```

### `member_permissions` table
```sql
id            uuid PK
user_id       uuid REFERENCES auth.users(id)  -- NULL = global default
resource_type text CHECK IN ('transaction','subscription')
edit_mode     text CHECK IN ('allow','request','block')
UNIQUE(user_id, resource_type)  -- one row per (user, type); user_id NULL = global
```

### Permission resolution logic
```
resolveEditMode(requestingUserId, resourceType, allPermissions):
  1. perUser = rows where user_id = requestingUserId AND resource_type = resourceType
  2. global  = rows where user_id IS NULL AND resource_type = resourceType
  3. return perUser?.edit_mode ?? global?.edit_mode ?? 'allow'
```

---

## Task 1: DB Migration

**Files:**
- Create: `scripts/031-pending-edits-and-permissions.sql`

- [ ] Create the migration file:

```sql
-- Migration 031: pending_edits + member_permissions

-- ─── pending_edits ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pending_edits (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_type text NOT NULL CHECK (resource_type IN ('transaction','subscription')),
  resource_id   uuid NOT NULL,
  requested_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  requested_at  timestamptz NOT NULL DEFAULT now(),
  status        text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','approved','rejected')),
  resolved_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at   timestamptz,
  notes         text,
  proposed_data jsonb NOT NULL,
  original_data jsonb
);

ALTER TABLE pending_edits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read pending_edits"
  ON pending_edits FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert pending_edits"
  ON pending_edits FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Admins can update pending_edits"
  ON pending_edits FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

-- ─── member_permissions ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS member_permissions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  resource_type text NOT NULL CHECK (resource_type IN ('transaction','subscription')),
  edit_mode     text NOT NULL CHECK (edit_mode IN ('allow','request','block')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, resource_type)
);

ALTER TABLE member_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read member_permissions"
  ON member_permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can write member_permissions"
  ON member_permissions FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );
```

- [ ] Run migration in Supabase SQL editor. Verify both tables appear under Table Editor.

---

## Task 2: TypeScript Types

**Files:**
- Modify: `lib/types.ts`

- [ ] Add the following types after the existing `PendingDeletion` block:

```ts
export type EditMode = "allow" | "request" | "block"

export interface PendingEdit {
  id: string
  resource_type: "transaction" | "subscription"
  resource_id: string
  requested_by: string | null
  requested_at: string
  status: "pending" | "approved" | "rejected"
  resolved_by: string | null
  resolved_at: string | null
  notes: string | null
  proposed_data: Record<string, unknown>
  original_data: Record<string, unknown> | null
}

export interface PendingEditWithDetail extends PendingEdit {
  requester: { full_name: string; avatar_color: string } | null
  resource_label: string
}

export interface MemberPermission {
  id: string
  user_id: string | null   // null = global default
  resource_type: "transaction" | "subscription"
  edit_mode: EditMode
  created_at: string
  updated_at: string
}
```

---

## Task 3: `lib/actions/member-permissions.ts`

**Files:**
- Create: `lib/actions/member-permissions.ts`

- [ ] Create the file:

```ts
"use server"

import { createServerClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { logServerError } from "@/lib/server-error-utils"
import type { EditMode, MemberPermission } from "@/lib/types"

export async function getMemberPermissions(): Promise<{
  success: boolean
  data?: MemberPermission[]
  error?: string
}> {
  try {
    const supabase = await createServerClient()
    const { data, error } = await supabase
      .from("member_permissions")
      .select("*")
      .order("user_id", { ascending: true, nullsFirst: true })
    if (error) throw error
    return { success: true, data: (data ?? []) as MemberPermission[] }
  } catch (error) {
    logServerError("Error fetching member permissions:", error)
    return { success: false, error: "Error al cargar permisos" }
  }
}

/**
 * Resolves the effective edit mode for a given user and resource type.
 * Per-user override takes precedence over global default.
 * Falls back to 'allow' if no row exists.
 */
export function resolveEditMode(
  userId: string,
  resourceType: "transaction" | "subscription",
  permissions: MemberPermission[],
): EditMode {
  const perUser = permissions.find(
    (p) => p.user_id === userId && p.resource_type === resourceType,
  )
  if (perUser) return perUser.edit_mode

  const global = permissions.find(
    (p) => p.user_id === null && p.resource_type === resourceType,
  )
  return global?.edit_mode ?? "allow"
}

export async function upsertMemberPermission(
  userId: string | null,
  resourceType: "transaction" | "subscription",
  editMode: EditMode,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile || profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden modificar permisos" }
    }

    const supabase = await createServerClient()
    const { error } = await supabase
      .from("member_permissions")
      .upsert(
        { user_id: userId, resource_type: resourceType, edit_mode: editMode, updated_at: new Date().toISOString() },
        { onConflict: "user_id,resource_type" },
      )
    if (error) throw error

    revalidatePath("/configuracion")
    return { success: true }
  } catch (error) {
    logServerError("Error upserting member permission:", error)
    return { success: false, error: "Error al guardar permiso" }
  }
}

export async function deleteMemberPermission(
  userId: string,
  resourceType: "transaction" | "subscription",
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile || profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden modificar permisos" }
    }

    const supabase = await createServerClient()
    const { error } = await supabase
      .from("member_permissions")
      .delete()
      .eq("user_id", userId)
      .eq("resource_type", resourceType)
    if (error) throw error

    revalidatePath("/configuracion")
    return { success: true }
  } catch (error) {
    logServerError("Error deleting member permission:", error)
    return { success: false, error: "Error al eliminar permiso" }
  }
}
```

---

## Task 4: `lib/actions/pending-edits.ts`

**Files:**
- Create: `lib/actions/pending-edits.ts`

- [ ] Create the file:

```ts
"use server"

import { createServerClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { logServerError } from "@/lib/server-error-utils"
import type { PendingEditWithDetail } from "@/lib/types"

export async function getPendingEdits(): Promise<{
  success: boolean
  data?: PendingEditWithDetail[]
  error?: string
}> {
  try {
    const supabase = await createServerClient()

    const { data, error } = await supabase
      .from("pending_edits")
      .select("*")
      .eq("status", "pending")
      .order("requested_at", { ascending: true })

    if (error) throw error
    const rows = data ?? []

    // Fetch requester profiles
    const requesterIds = [...new Set(rows.map((r) => r.requested_by).filter(Boolean))]
    const profileMap = new Map<string, { full_name: string; avatar_color: string }>()
    if (requesterIds.length > 0) {
      const { data: profilesData } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_color")
        .in("id", requesterIds)
      for (const p of profilesData ?? []) {
        profileMap.set(p.id, { full_name: p.full_name, avatar_color: p.avatar_color })
      }
    }

    // Fetch resource labels
    const txIds  = rows.filter((r) => r.resource_type === "transaction").map((r) => r.resource_id)
    const subIds = rows.filter((r) => r.resource_type === "subscription").map((r) => r.resource_id)

    const [txRes, subRes] = await Promise.all([
      txIds.length > 0
        ? supabase.from("transactions").select("id, description, amount_ars").in("id", txIds)
        : { data: [], error: null },
      subIds.length > 0
        ? supabase.from("subscriptions").select("id, service_name").in("id", subIds)
        : { data: [], error: null },
    ])

    const txMap  = new Map((txRes.data  ?? []).map((r: { id: string; description: string | null; amount_ars: number }) => [r.id, r]))
    const subMap = new Map((subRes.data ?? []).map((r: { id: string; service_name: string }) => [r.id, r]))

    const result: PendingEditWithDetail[] = rows.map((row) => {
      let resource_label = `ID: ${row.resource_id.slice(0, 8)}…`
      if (row.resource_type === "transaction") {
        const tx = txMap.get(row.resource_id) as { description: string | null; amount_ars: number } | undefined
        if (tx) resource_label = tx.description || `$${tx.amount_ars.toLocaleString("es-AR")} ARS`
      } else if (row.resource_type === "subscription") {
        const sub = subMap.get(row.resource_id) as { service_name: string } | undefined
        if (sub) resource_label = sub.service_name
      }
      return {
        ...row,
        proposed_data: row.proposed_data as Record<string, unknown>,
        original_data: row.original_data as Record<string, unknown> | null,
        requester: row.requested_by ? (profileMap.get(row.requested_by) ?? null) : null,
        resource_label,
      }
    })

    return { success: true, data: result }
  } catch (error) {
    logServerError("Error fetching pending edits:", error)
    return { success: false, error: "Error al cargar solicitudes de edición" }
  }
}

export async function requestEdit(
  resourceType: "transaction" | "subscription",
  resourceId: string,
  proposedData: Record<string, unknown>,
  originalData: Record<string, unknown>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createServerClient()
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden solicitar ediciones" }

    // Prevent duplicate pending edit requests for the same resource
    const { data: existing } = await supabase
      .from("pending_edits")
      .select("id")
      .eq("resource_type", resourceType)
      .eq("resource_id", resourceId)
      .eq("status", "pending")
      .maybeSingle()

    if (existing) {
      return { success: false, error: "Ya existe una solicitud de edición pendiente para este registro" }
    }

    const { error } = await supabase.from("pending_edits").insert({
      resource_type: resourceType,
      resource_id: resourceId,
      requested_by: profile.id,
      proposed_data: proposedData,
      original_data: originalData,
    })

    if (error) throw error

    revalidatePath("/admin/solicitudes")
    return { success: true }
  } catch (error) {
    logServerError("Error requesting edit:", error)
    return { success: false, error: "Error al crear la solicitud de edición" }
  }
}

export async function resolveEdit(
  requestId: string,
  approve: boolean,
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createServerClient()
    const profile = await getCurrentProfile()
    if (!profile || profile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden resolver solicitudes" }
    }

    const { data: request, error: fetchError } = await supabase
      .from("pending_edits")
      .select("*")
      .eq("id", requestId)
      .eq("status", "pending")
      .single()

    if (fetchError || !request) {
      return { success: false, error: "Solicitud no encontrada o ya resuelta" }
    }

    if (approve) {
      const table = request.resource_type === "transaction" ? "transactions" : "subscriptions"
      const { error: updateError } = await supabase
        .from(table)
        .update(request.proposed_data)
        .eq("id", request.resource_id)
      if (updateError) throw updateError
    }

    const { error: statusError } = await supabase
      .from("pending_edits")
      .update({
        status: approve ? "approved" : "rejected",
        resolved_by: profile.id,
        resolved_at: new Date().toISOString(),
      })
      .eq("id", requestId)

    if (statusError) throw statusError

    revalidatePath("/admin/solicitudes")
    revalidatePath("/transacciones")
    revalidatePath("/suscripciones")
    revalidatePath("/")
    return { success: true }
  } catch (error) {
    logServerError("Error resolving edit:", error)
    return { success: false, error: "Error al resolver la solicitud" }
  }
}
```

---

## Task 5: Refactor `updateTransaction` to use permission flow

**Files:**
- Modify: `lib/actions/transactions.ts`

The key change: extract data preparation into `buildTransactionUpdateData()` so it can be called both for direct updates and for storing as `proposed_data`. Then route based on `resolveEditMode`.

- [ ] Add imports at the top of `lib/actions/transactions.ts`:

```ts
import { getMemberPermissions, resolveEditMode } from "@/lib/actions/member-permissions"
import { requestEdit } from "@/lib/actions/pending-edits"
```

- [ ] Replace the `updateTransaction` function with this refactored version:

```ts
/** Extracts and processes all form fields into a ready-to-store update object. */
async function buildTransactionUpdateData(id: string, formData: FormData, userId: string) {
  const supabase = await createClient()
  const { data: tzData } = await supabase.from("settings").select("value").eq("key", "user_timezone").maybeSingle()
  const userTimezone = tzData?.value || DEFAULT_TIMEZONE

  const transactionDateStr = normalizeDateOnly(formData.get("transaction_date") as string)
  if (!transactionDateStr) return { error: "Fecha invalida" as const }

  const transactionTimeStr =
    normalizeTimeHHmm(formData.get("transaction_time") as string) || toTimeHHmmFromDate(new Date())
  const transactionOccurredAt = combineDateOnlyAndTimeToISOString(transactionDateStr, transactionTimeStr, userTimezone)
  if (!transactionOccurredAt) return { error: "Hora invalida" as const }

  const { month, year } = getMonthYearFromDateString(transactionDateStr)
  const transactionType = formData.get("transaction_type") as TransactionType
  const isBalanceDeducting =
    transactionType === "transfer" ? parseBooleanFormValue(formData.get("is_balance_deducting")) : false
  const transferDirection = isBalanceDeducting
    ? (formData.get("transfer_direction") as "entrada" | "salida" | null)
    : null

  let amountArs = Number.parseFloat(formData.get("amount_ars") as string) || 0
  let amountUsdOficial = Number.parseFloat(formData.get("amount_usd_oficial") as string) || 0
  let amountUsdCrypto = Number.parseFloat(formData.get("amount_usd_crypto") as string) || 0

  if (transferDirection === "entrada") {
    amountArs = -Math.abs(amountArs)
    amountUsdOficial = -Math.abs(amountUsdOficial)
    amountUsdCrypto = -Math.abs(amountUsdCrypto)
  } else if (transferDirection === "salida") {
    amountArs = Math.abs(amountArs)
    amountUsdOficial = Math.abs(amountUsdOficial)
    amountUsdCrypto = Math.abs(amountUsdCrypto)
  }

  return {
    data: {
      category_id: (formData.get("category_id") as string) || null,
      description: formData.get("description") as string,
      amount_ars: amountArs,
      amount_usd_oficial: amountUsdOficial,
      amount_usd_crypto: amountUsdCrypto,
      transaction_type: transactionType,
      is_balance_deducting: isBalanceDeducting,
      transfer_direction: transferDirection,
      is_recurring: parseBooleanFormValue(formData.get("is_recurring")),
      payment_method: (formData.get("payment_method") as string) || null,
      is_tax_deductible: transactionType === "transfer" ? null : parseBooleanFormValue(formData.get("is_tax_deductible")) || null,
      debt_name: transactionType === "expense" ? ((formData.get("debt_name") as string) || null) : null,
      is_gross_amount: transactionType === "income" ? parseBooleanFormValue(formData.get("is_gross_amount")) : false,
      transaction_date: transactionDateStr,
      transaction_occurred_at: transactionOccurredAt,
      month,
      year,
      notes: (formData.get("notes") as string) || null,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    },
  }
}

export async function updateTransaction(id: string, formData: FormData): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: "No autenticado" }

  const profile = await getCurrentProfile()
  if (!profile) return { success: false, error: "No autenticado" }
  if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden editar transacciones" }

  // Build update data (shared between direct update and pending request)
  const built = await buildTransactionUpdateData(id, formData, user.id)
  if ("error" in built) return { success: false, error: built.error }
  const updateData = built.data

  if (profile.role === "member") {
    // Check ownership
    const { data: existing } = await supabase.from("transactions").select("created_by").eq("id", id).single()
    if (existing?.created_by !== user.id) {
      return { success: false, error: "Solo puedes editar tus propias transacciones" }
    }

    // Resolve edit mode from permissions
    const permissionsResult = await getMemberPermissions()
    const permissions = permissionsResult.data ?? []
    const mode = resolveEditMode(user.id, "transaction", permissions)

    if (mode === "block") {
      return { success: false, error: "Las ediciones de transacciones requieren un administrador" }
    }

    if (mode === "request") {
      // Fetch original for diff
      const { data: original } = await supabase.from("transactions").select("*").eq("id", id).single()
      const result = await requestEdit("transaction", id, updateData as Record<string, unknown>, original ?? {})
      if (!result.success) return result
      return { success: true, pending: true }
    }
    // mode === 'allow' → fall through to direct update
  }

  const { error } = await supabase.from("transactions").update(updateData).eq("id", id)
  if (error) return { success: false, error: error.message }

  revalidatePath("/")
  revalidatePath("/transacciones")
  return { success: true }
}
```

- [ ] Update `TransactionForm` (`components/transactions/transaction-form.tsx`) to handle `result.pending`:

```ts
if (result.success && !result.pending) {
  onOpenChange(false)
} else if (result.pending) {
  toast({ title: "Solicitud enviada", description: "Tu pedido de edición fue enviado al administrador" })
  onOpenChange(false)
} else {
  toast({ title: "Error al guardar", description: result.error, variant: "destructive" })
}
```

---

## Task 6: Refactor `updateSubscription` to use permission flow

**Files:**
- Modify: `lib/actions/subscriptions.ts`

Same pattern as Task 5.

- [ ] Add imports to `lib/actions/subscriptions.ts`:

```ts
import { getMemberPermissions, resolveEditMode } from "@/lib/actions/member-permissions"
import { requestEdit } from "@/lib/actions/pending-edits"
```

- [ ] Extract `buildSubscriptionUpdateData()` and refactor `updateSubscription`:

```ts
function buildSubscriptionUpdateData(formData: FormData, renewalDateOnly: string | null, trialDateOnly: string | null, renewalAt: string | null, trialEndAt: string | null) {
  const status = (formData.get("status") as SubscriptionStatus) || "activo"
  const { is_active, is_trial } = statusToFlags(status)
  return {
    service_name: formData.get("service_name") as string,
    category: formData.get("category") as string,
    description: formData.get("description") as string,
    cost_usd: Number.parseFloat(formData.get("cost_usd") as string) || 0,
    cost_ars: Number.parseFloat(formData.get("cost_ars") as string) || 0,
    period: formData.get("period") as string,
    payment_method: formData.get("payment_method") as string,
    renewal_date: renewalDateOnly || null,
    renewal_at: renewalAt,
    status,
    is_active,
    is_trial,
    is_shared: formData.get("is_shared") === "true",
    trial_end_date: trialDateOnly || null,
    trial_end_at: trialEndAt,
  }
}

export async function updateSubscription(id: string, formData: FormData): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  try {
    const supabase = await createServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden editar suscripciones" }

    const renewalDateOnly = normalizeDateOnly(formData.get("renewal_date") as string)
    const trialDateOnly = normalizeDateOnly(formData.get("trial_end_date") as string)
    const renewalAt = renewalDateOnly ? combineDateOnlyAndTimeToISOString(renewalDateOnly, "00:00") : null
    const trialEndAt = trialDateOnly ? combineDateOnlyAndTimeToISOString(trialDateOnly, "00:00") : null

    const updateData = buildSubscriptionUpdateData(formData, renewalDateOnly, trialDateOnly, renewalAt, trialEndAt)

    if (profile.role === "member") {
      const { data: existing } = await supabase.from("subscriptions").select("created_by").eq("id", id).single()
      if (existing?.created_by !== user.id) {
        return { success: false, error: "Solo puedes editar tus propias suscripciones" }
      }

      const permissionsResult = await getMemberPermissions()
      const permissions = permissionsResult.data ?? []
      const mode = resolveEditMode(user.id, "subscription", permissions)

      if (mode === "block") {
        return { success: false, error: "Las ediciones de suscripciones requieren un administrador" }
      }

      if (mode === "request") {
        const { data: original } = await supabase.from("subscriptions").select("*").eq("id", id).single()
        const result = await requestEdit("subscription", id, updateData as Record<string, unknown>, original ?? {})
        if (!result.success) return result
        return { success: true, pending: true }
      }
    }

    const { error } = await supabase.from("subscriptions").update(updateData).eq("id", id)
    if (error) throw error

    revalidatePath("/suscripciones")
    revalidatePath("/")
    return { success: true }
  } catch (error) {
    logServerError("Error updating subscription:", error)
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" }
  }
}
```

- [ ] Update `SubscriptionForm` (`components/suscripciones/subscription-form.tsx`) to handle `result.pending`:

```ts
if (result.success && !result.pending) {
  setOpen(false)
  router.refresh()
} else if (result.pending) {
  toast({ title: "Solicitud enviada", description: "Tu pedido de edición fue enviado al administrador" })
  setOpen(false)
} else {
  toast({ title: "Error al guardar", description: result.error, variant: "destructive" })
}
```

---

## Task 7: Admin pending edits UI

**Files:**
- Create: `components/admin/pending-edits-section.tsx`
- Modify: `app/(dashboard)/admin/solicitudes/page.tsx`

- [ ] Create `components/admin/pending-edits-section.tsx`:

Renders a list of pending edit requests. For each, shows:
- Resource type badge + label
- Requester name + date
- A collapsible diff: `original_data` vs `proposed_data` (only changed keys, human-readable labels for known fields)
- Approve / Reject buttons

Key fields to label for the diff:
```ts
const FIELD_LABELS: Record<string, string> = {
  description: "Descripción", amount_ars: "Monto ARS", amount_usd_oficial: "USD Oficial",
  amount_usd_crypto: "USD Crypto", transaction_type: "Tipo", category_id: "Categoría",
  payment_method: "Método de pago", transaction_date: "Fecha", notes: "Notas",
  service_name: "Servicio", cost_usd: "Costo USD", cost_ars: "Costo ARS",
  period: "Período", status: "Estado", renewal_date: "Renovación",
}
```

Only show fields that changed (value in `proposed_data` differs from `original_data`).

Component signature:
```ts
interface PendingEditsSectionProps {
  pendingEdits: PendingEditWithDetail[]
}
```

Uses `resolveEdit` from `lib/actions/pending-edits` for approve/reject. Same loading/toast pattern as `PendingRequests`.

- [ ] Modify `app/(dashboard)/admin/solicitudes/page.tsx`:

```ts
import { getPendingDeletions } from "@/lib/actions/pending-deletions"
import { getPendingEdits } from "@/lib/actions/pending-edits"
import { PendingRequests } from "@/components/admin/pending-requests"
import { PendingEditsSection } from "@/components/admin/pending-edits-section"

export default async function SolicitudesPage() {
  const [deletionsResult, editsResult] = await Promise.all([
    getPendingDeletions(),
    getPendingEdits(),
  ])

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Solicitudes" subtitle="Solicitudes pendientes de aprobación" />
      <div className="flex-1 space-y-8 p-6">
        <div>
          <h2 className="mb-4 font-serif text-base font-semibold">Ediciones pendientes</h2>
          <PendingEditsSection pendingEdits={editsResult.data ?? []} />
        </div>
        <div>
          <h2 className="mb-4 font-serif text-base font-semibold">Eliminaciones pendientes</h2>
          <PendingRequests pendingDeletions={deletionsResult.data ?? []} />
        </div>
      </div>
    </div>
  )
}
```

---

## Task 8: Admin permissions settings UI

**Files:**
- Create: `components/configuracion/settings-permissions.tsx`
- Modify: `app/(dashboard)/configuracion/page.tsx`
- Modify: `app/(dashboard)/configuracion/settings-client.tsx`

- [ ] Create `components/configuracion/settings-permissions.tsx`:

Two sections:
1. **Defaults globales** — two rows (Transacciones, Suscripciones), each with a 3-option segmented control (`Permitir` / `Solicitar aprobación` / `Bloquear`). Maps to `upsertMemberPermission(null, resourceType, mode)`.
2. **Excepciones por usuario** — table of all member/viewer profiles. Each row has two selects (one per resource type) with a "Restablecer" link to call `deleteMemberPermission`. Empty state prompts admin to add an exception.

Uses `MemberPermission[]` and `Profile[]` as props (no internal fetching). Calls `upsertMemberPermission` / `deleteMemberPermission` directly.

Component signature:
```ts
interface SettingsPermissionsProps {
  permissions: MemberPermission[]
  profiles: Profile[]    // all non-admin profiles
}
```

- [ ] Modify `app/(dashboard)/configuracion/page.tsx`:

Add `getMemberPermissions()` to the `Promise.all` and pass to `SettingsClient`:
```ts
const [settings, categories, usageCounts, stats, profiles, currentProfile, pendingDeletionsResult, permissionsResult] =
  await Promise.all([
    getSettingsMap(), getAllCategories(), getCategoryUsageCounts(), getDataStats(),
    getAllProfiles(), getCurrentProfile(), getPendingDeletions(), getMemberPermissions(),
  ])
```

Pass `permissions={permissionsResult.data ?? []}` to `<SettingsClient>`.

- [ ] Modify `app/(dashboard)/configuracion/settings-client.tsx`:

Add a `permissions` prop of type `MemberPermission[]`. Add a "Permisos" tab (admin-only, placed after existing admin tabs). Render `<SettingsPermissions permissions={permissions} profiles={nonAdminProfiles} />`.

---

## Task 9: Verification

- [ ] Run `pnpm build` — no TypeScript errors.
- [ ] Run `pnpm lint:dates` — no date contract violations.
- [ ] Manual test as **member**: edit own transaction → check mode `allow` applies directly, mode `request` sends toast and creates row in `pending_edits`, mode `block` shows error.
- [ ] Manual test as **member**: edit someone else's transaction → always blocked regardless of mode.
- [ ] Manual test as **admin**: open `/admin/solicitudes` → pending edits section visible, diff shows changed fields, Aprobar applies changes to DB, Rechazar marks as rejected.
- [ ] Manual test as **admin**: open `/configuracion` → Permisos tab visible → set global transactions to `request` → test as member → edit queues correctly → set per-user override to `allow` → same member can now edit directly.
- [ ] Verify `pending_edits` rows are not duplicated when member submits the same resource twice.
