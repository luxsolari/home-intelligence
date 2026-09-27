"use server"

import { createServerClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { getCurrentProfile, getProfileById } from "@/features/people/profiles"
import { logServerError } from "@/lib/server-error-utils"
import type { PendingEditWithDetail, PermissionScope } from "@/lib/types"
import { getMemberPermissions } from "@/features/settings/member-permissions"
import { resolveEditMode } from "@/lib/permission-utils"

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
    const accountIds = rows.filter((r) => r.resource_type === "account").map((r) => r.resource_id)
    const assetIds = rows.filter((r) => r.resource_type === "asset").map((r) => r.resource_id)
    const movementIds = rows.filter((r) => r.resource_type === "investment_movement").map((r) => r.resource_id)

    const [txRes, subRes, accountRes, assetRes, movementRes] = await Promise.all([
      txIds.length > 0
        ? supabase.from("transactions").select("id, description, amount_ars").in("id", txIds)
        : { data: [], error: null },
      subIds.length > 0
        ? supabase.from("subscriptions").select("id, service_name").in("id", subIds)
        : { data: [], error: null },
      accountIds.length > 0
        ? supabase.from("accounts").select("id, name").in("id", accountIds)
        : { data: [], error: null },
      assetIds.length > 0
        ? supabase.from("assets").select("id, name").in("id", assetIds)
        : { data: [], error: null },
      movementIds.length > 0
        ? supabase.from("investment_movements").select("id, type").in("id", movementIds)
        : { data: [], error: null },
    ])

    const txMap  = new Map((txRes.data  ?? []).map((r: { id: string; description: string | null; amount_ars: number }) => [r.id, r]))
    const subMap = new Map((subRes.data ?? []).map((r: { id: string; service_name: string }) => [r.id, r]))
    const accountMap = new Map((accountRes.data ?? []).map((r: { id: string; name: string }) => [r.id, r]))
    const assetMap = new Map((assetRes.data ?? []).map((r: { id: string; name: string }) => [r.id, r]))
    const movementMap = new Map((movementRes.data ?? []).map((r: { id: string; type: string }) => [r.id, r]))

    const result: PendingEditWithDetail[] = rows.map((row) => {
      let resource_label = `ID: ${row.resource_id.slice(0, 8)}…`
      if (row.resource_type === "transaction") {
        const tx = txMap.get(row.resource_id) as { description: string | null; amount_ars: number } | undefined
        if (tx) resource_label = tx.description || `$${tx.amount_ars.toLocaleString("es-AR")} ARS`
      } else if (row.resource_type === "subscription") {
        const sub = subMap.get(row.resource_id) as { service_name: string } | undefined
        if (sub) resource_label = sub.service_name
      } else if (row.resource_type === "account") {
        const account = accountMap.get(row.resource_id) as { name: string } | undefined
        if (account) resource_label = account.name
      } else if (row.resource_type === "asset") {
        const asset = assetMap.get(row.resource_id) as { name: string } | undefined
        if (asset) resource_label = asset.name
      } else if (row.resource_type === "investment_movement") {
        const movement = movementMap.get(row.resource_id) as { type: string } | undefined
        const labels: Record<string, string> = {
          opening: "Efectivo inicial", conversion: "Conversión", buy: "Compra", sell: "Venta",
          swap: "Swap", move: "Movimiento entre carteras", valuation: "Revaluación",
          expense: "Gasto", income: "Ingreso", dual_lock: "Bloqueo dual", dual_settle: "Liquidación dual",
        }
        if (movement) resource_label = `Movimiento de cartera · ${labels[movement.type] ?? "Operación"}`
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
  resourceType: "transaction" | "subscription" | "account" | "asset",
  resourceId: string,
  proposedData: Record<string, unknown>,
  originalData: Record<string, unknown>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createServerClient()
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden solicitar ediciones" }

    const tableByResource = {
      transaction: "transactions",
      subscription: "subscriptions",
      account: "accounts",
      asset: "assets",
    } as const
    const { data: resource } = resourceType === "transaction"
      ? await supabase
          .from("transactions")
          .select("created_by, is_account_opening_balance")
          .eq("id", resourceId)
          .maybeSingle()
      : await supabase
          .from(tableByResource[resourceType])
          .select("created_by")
          .eq("id", resourceId)
          .maybeSingle()
    if (!resource) return { success: false, error: "El registro no existe" }
    if (
      resourceType === "transaction"
      && "is_account_opening_balance" in resource
      && resource.is_account_opening_balance
    ) {
      return { success: false, error: "La conciliación inicial se administra desde la cuenta" }
    }
    if (profile.role === "member") {
      const ownerProfile = resource.created_by ? await getProfileById(resource.created_by) : null
      const scope: PermissionScope = resource.created_by === profile.id
        ? "own"
        : ownerProfile?.role === "admin"
          ? "others_admin"
          : "others_member"
      const permissions = (await getMemberPermissions()).data ?? []
      if (resolveEditMode(profile.id, resourceType, permissions, scope) !== "request") {
        return { success: false, error: "Esta edición no requiere o no permite una solicitud" }
      }
    }

    // Prevenir solicitudes duplicadas para el mismo recurso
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
      if (request.resource_type === "investment_movement") {
        const { error: correctionError } = await supabase.rpc("correct_investment_movement", {
          p_movement_id: request.resource_id,
          p_correction: request.proposed_data,
          p_request_id: requestId,
        })
        if (correctionError) return { success: false, error: correctionError.message }
        revalidatePath("/admin/solicitudes")
        revalidatePath("/activos")
        revalidatePath("/activos/[id]", "page")
        revalidatePath("/cuentas")
        revalidatePath("/transacciones")
        revalidatePath("/")
        return { success: true }
      }
      if (request.resource_type === "transaction") {
        const { data: transaction } = await supabase
          .from("transactions")
          .select("is_account_opening_balance")
          .eq("id", request.resource_id)
          .maybeSingle()
        if (transaction?.is_account_opening_balance) {
          return { success: false, error: "La conciliación inicial se administra desde la cuenta" }
        }
      }
      const tableByResource = {
        transaction: "transactions",
        subscription: "subscriptions",
        account: "accounts",
        asset: "assets",
      } as const
      const table = tableByResource[request.resource_type as keyof typeof tableByResource]
      if (!table) return { success: false, error: "Tipo de recurso no soportado" }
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
    revalidatePath("/cuentas")
    revalidatePath("/activos")
    revalidatePath("/activos/[id]", "page")
    revalidatePath("/balances")
    revalidatePath("/")
    return { success: true }
  } catch (error) {
    logServerError("Error resolving edit:", error)
    return { success: false, error: "Error al resolver la solicitud" }
  }
}
