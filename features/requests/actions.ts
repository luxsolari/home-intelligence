"use server"

import { revalidatePath } from "next/cache"
import { findDisallowedFields } from "@/features/requests/editable-fields"
import { getCurrentProfile, getProfileById } from "@/features/people/profiles"
import { getMemberPermissions } from "@/features/settings/actions"
import { isDemoMode } from "@/lib/constants"
import { resolveEditMode } from "@/lib/permission-utils"
import { logServerError } from "@/lib/utils"
import { createClient, createServerClient } from "@/lib/supabase/server"
import type { PendingDeletionWithDetail, PendingEditWithDetail, PermissionScope } from "@/lib/types"

export async function getPendingDeletions(): Promise<{
  success: boolean
  data?: PendingDeletionWithDetail[]
  error?: string
}> {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from("pending_deletions")
      .select("*")
      .eq("status", "pending")
      .order("requested_at", { ascending: true })

    if (error) throw error

    const rows = (data || []) as Array<{
      id: string
      resource_type: "transaction" | "subscription" | "category" | "account" | "asset" | "dual_investment"
      resource_id: string
      requested_by: string
      requested_at: string
      status: "pending" | "approved" | "rejected"
      resolved_by: string | null
      resolved_at: string | null
      notes: string | null
    }>

    // Fetch requester profiles separately (FK is to auth.users, not profiles)
    const requesterIds = [...new Set(rows.map((r) => r.requested_by))]
    const profileMap = new Map<string, { full_name: string; avatar_color: string }>()
    if (requesterIds.length > 0) {
      const { data: profilesData } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_color")
        .in("id", requesterIds)
      for (const p of profilesData || []) {
        profileMap.set(p.id, { full_name: p.full_name, avatar_color: p.avatar_color })
      }
    }

    // Batch-fetch resource labels grouped by type
    const txIds = rows.filter((r) => r.resource_type === "transaction").map((r) => r.resource_id)
    const subIds = rows.filter((r) => r.resource_type === "subscription").map((r) => r.resource_id)
    const categoryIds = rows.filter((r) => r.resource_type === "category").map((r) => r.resource_id)
    const accountIds = rows.filter((r) => r.resource_type === "account").map((r) => r.resource_id)
    const assetIds = rows.filter((r) => r.resource_type === "asset").map((r) => r.resource_id)
    const dualInvestmentIds = rows.filter((r) => r.resource_type === "dual_investment").map((r) => r.resource_id)

    const [txRes, subRes, categoryRes, accountRes, assetRes, dualRes] = await Promise.all([
      txIds.length > 0
        ? supabase.from("transactions").select("id, description, amount_ars").in("id", txIds)
        : { data: [], error: null },
      subIds.length > 0
        ? supabase.from("subscriptions").select("id, service_name").in("id", subIds)
        : { data: [], error: null },
      categoryIds.length > 0
        ? supabase.from("categories").select("id, name").in("id", categoryIds)
        : { data: [], error: null },
      accountIds.length > 0
        ? supabase.from("accounts").select("id, name").in("id", accountIds)
        : { data: [], error: null },
      assetIds.length > 0
        ? supabase.from("assets").select("id, name").in("id", assetIds)
        : { data: [], error: null },
      dualInvestmentIds.length > 0
        ? supabase
            .from("dual_investments")
            .select("id, source_asset:assets!dual_investments_source_asset_id_fkey(name, ticker)")
            .in("id", dualInvestmentIds)
        : { data: [], error: null },
    ])

    const txMap = new Map((txRes.data || []).map((r: { id: string; description: string | null; amount_ars: number }) => [r.id, r]))
    const subMap = new Map((subRes.data || []).map((r: { id: string; service_name: string }) => [r.id, r]))
    const categoryMap = new Map((categoryRes.data || []).map((r: { id: string; name: string }) => [r.id, r]))
    const accountMap = new Map((accountRes.data || []).map((r: { id: string; name: string }) => [r.id, r]))
    const assetMap = new Map((assetRes.data || []).map((r: { id: string; name: string }) => [r.id, r]))
    const dualRows = (dualRes.data || []) as unknown as Array<{
      id: string
      source_asset: { name: string; ticker: string | null } | null
    }>
    const dualMap = new Map(dualRows.map((r) => [r.id, r]))

    const result: PendingDeletionWithDetail[] = rows.map((row) => {
      let resource_label = `ID: ${row.resource_id.slice(0, 8)}…`
      if (row.resource_type === "transaction") {
        const tx = txMap.get(row.resource_id) as { description: string | null; amount_ars: number } | undefined
        if (tx) resource_label = tx.description || `$${tx.amount_ars.toLocaleString("es-AR")} ARS`
      } else if (row.resource_type === "subscription") {
        const sub = subMap.get(row.resource_id) as { service_name: string } | undefined
        if (sub) resource_label = sub.service_name
      } else if (row.resource_type === "category") {
        const cat = categoryMap.get(row.resource_id) as { name: string } | undefined
        if (cat) resource_label = cat.name
      } else if (row.resource_type === "account") {
        const account = accountMap.get(row.resource_id) as { name: string } | undefined
        if (account) resource_label = account.name
      } else if (row.resource_type === "asset") {
        const asset = assetMap.get(row.resource_id) as { name: string } | undefined
        if (asset) resource_label = asset.name
      } else if (row.resource_type === "dual_investment") {
        const di = dualMap.get(row.resource_id) as
          | { source_asset: { name: string; ticker: string | null } | null }
          | undefined
        const sourceLabel = di?.source_asset?.ticker || di?.source_asset?.name
        if (sourceLabel) resource_label = `Inversión dual: ${sourceLabel}`
      }
      return { ...row, requester: profileMap.get(row.requested_by) ?? null, resource_label }
    })

    return { success: true, data: result }
  } catch (error) {
    logServerError("Error fetching pending deletions:", error)
    return { success: false, error: "Error al cargar solicitudes pendientes" }
  }
}

export async function requestDeletion(
  resourceType: "transaction" | "subscription" | "category" | "account" | "asset" | "dual_investment",
  resourceId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const currentProfile = await getCurrentProfile()

    if (!currentProfile) return { success: false, error: "No autenticado" }
    if (currentProfile.role === "viewer") {
      return { success: false, error: "Los espectadores no pueden solicitar eliminaciones" }
    }

    // A dual contract belongs to its source asset's owner, not its creator.
    let ownerId: string | null
    if (resourceType === "dual_investment") {
      const { data: di } = await supabase
        .from("dual_investments")
        .select("source_asset_id")
        .eq("id", resourceId)
        .maybeSingle()
      if (!di) return { success: false, error: "El registro no existe" }
      const { data: sourceAsset } = await supabase
        .from("assets")
        .select("created_by")
        .eq("id", di.source_asset_id)
        .maybeSingle()
      ownerId = (sourceAsset?.created_by as string | null) ?? null
    } else {
      const tableByResource = {
        transaction: "transactions",
        subscription: "subscriptions",
        category: "categories",
        account: "accounts",
        asset: "assets",
      } as const
      const table = tableByResource[resourceType]
      const { data: resource } = await supabase
        .from(table)
        .select("created_by")
        .eq("id", resourceId)
        .maybeSingle()
      if (!resource) return { success: false, error: "El registro no existe" }
      ownerId = resource.created_by as string | null
    }

    if (currentProfile.role === "member" && ownerId !== currentProfile.id) {
      const ownerProfile = ownerId ? await getProfileById(ownerId) : null
      const scope: PermissionScope = ownerProfile?.role === "admin" ? "others_admin" : "others_member"
      const permissions = (await getMemberPermissions()).data ?? []
      const mode = resolveEditMode(
        currentProfile.id,
        resourceType === "dual_investment" ? "asset" : resourceType,
        permissions,
        scope,
      )
      if (mode !== "request") {
        return { success: false, error: "No tenés permiso para solicitar esta eliminación" }
      }
    }

    // Prevent duplicate pending requests for the same resource
    const { data: existing } = await supabase
      .from("pending_deletions")
      .select("id")
      .eq("resource_type", resourceType)
      .eq("resource_id", resourceId)
      .eq("status", "pending")
      .maybeSingle()

    if (existing) {
      return { success: false, error: "Ya existe una solicitud pendiente para este registro" }
    }

    const { error } = await supabase.from("pending_deletions").insert({
      resource_type: resourceType,
      resource_id: resourceId,
      requested_by: currentProfile.id,
    })

    if (error) throw error

    revalidatePath("/configuracion")
    return { success: true }
  } catch (error) {
    logServerError("Error requesting deletion:", error)
    return { success: false, error: "Error al crear la solicitud" }
  }
}

async function resolveHouseholdRequest(
  supabase: Awaited<ReturnType<typeof createClient>>,
  requestId: string,
  kind: "edit" | "delete",
  approve: boolean,
  resource: string,
): Promise<{ success: boolean; error?: string }> {
  const rpc = resource === "subscription" ? "resolve_subscription_request" : "resolve_ledger_request"
  const { error } = await supabase.rpc(rpc, {
    p_request_id: requestId,
    p_kind: kind,
    p_approve: approve,
  })
  if (error) return { success: false, error: error.message }

  revalidatePath("/admin/solicitudes")
  revalidatePath("/solicitudes")
  revalidatePath("/configuracion")
  revalidatePath("/suscripciones")
  revalidatePath("/transacciones")
  revalidatePath("/cuentas")
  revalidatePath("/balances")
  revalidatePath("/activos")
  revalidatePath("/activos/[id]", "page")
  revalidatePath("/")
  return { success: true }
}

export async function resolveDeletion(
  requestId: string,
  approve: boolean,
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const currentProfile = await getCurrentProfile()

    if (!currentProfile || currentProfile.role !== "admin") {
      return { success: false, error: "Solo los administradores pueden resolver solicitudes" }
    }

    const { data: request, error: fetchError } = await supabase
      .from("pending_deletions")
      .select("*")
      .eq("id", requestId)
      .single()

    if (fetchError || !request) {
      return { success: false, error: "Solicitud no encontrada o ya resuelta" }
    }
    if (!isDemoMode()) {
      return await resolveHouseholdRequest(supabase, requestId, "delete", approve, request.resource_type)
    }
    if (request.status !== "pending") {
      return { success: false, error: "Solicitud no encontrada o ya resuelta" }
    }

    if (approve) {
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
      if (request.resource_type === "category") {
        const { data: category } = await supabase
          .from("categories")
          .select("is_system")
          .eq("id", request.resource_id)
          .maybeSingle()
        if (category?.is_system) {
          return { success: false, error: "Las categorías internas del sistema no se pueden eliminar" }
        }
      }
      if (request.resource_type === "asset") {
        const { count: dualCount } = await supabase
          .from("dual_investments")
          .select("id", { count: "exact", head: true })
          .or(`source_asset_id.eq.${request.resource_id},settled_asset_id.eq.${request.resource_id}`)
        if ((dualCount ?? 0) > 0) {
          return { success: false, error: "No se puede eliminar: el activo está vinculado a una inversión dual" }
        }
      }
      if (request.resource_type === "dual_investment") {
        const { count: rolledCount } = await supabase
          .from("dual_investments")
          .select("id", { count: "exact", head: true })
          .eq("rolled_from_id", request.resource_id)
        if ((rolledCount ?? 0) > 0) {
          return { success: false, error: "Este contrato tiene un ciclo posterior; eliminá ese primero" }
        }
      }
      // Investment deletions keep using their authorization and cleanup RPCs,
      // including when an admin approves a member's request.
      let deleteError: { message: string } | null = null
      if (request.resource_type === "asset") {
        const result = await supabase.rpc("delete_investment_asset", {
          p_asset_id: request.resource_id,
        })
        deleteError = result.error
      } else if (request.resource_type === "dual_investment") {
        const result = await supabase.rpc("delete_dual_investment", {
          p_dual_investment_id: request.resource_id,
        })
        deleteError = result.error
      } else if (request.resource_type === "account") {
        const { data: account, error: accountError } = await supabase
          .from("accounts")
          .select("type")
          .eq("id", request.resource_id)
          .maybeSingle()
        if (accountError) return { success: false, error: accountError.message }

        if (account?.type === "investment") {
          const result = await supabase.rpc("delete_investment_account", {
            p_account_id: request.resource_id,
          })
          deleteError = result.error
        } else {
          const result = await supabase.from("accounts").delete().eq("id", request.resource_id)
          deleteError = result.error
        }
      } else {
        let table: "transactions" | "subscriptions" | "categories"
        switch (request.resource_type as string) {
          case "transaction":
            table = "transactions"
            break
          case "subscription":
            table = "subscriptions"
            break
          case "category":
            table = "categories"
            break
          default:
            return { success: false, error: "Tipo de recurso no soportado" }
        }
        const result = await supabase.from(table).delete().eq("id", request.resource_id)
        deleteError = result.error
      }
      if (deleteError) return { success: false, error: deleteError.message }
    }

    // Update the request status
    const { error: updateError } = await supabase
      .from("pending_deletions")
      .update({
        status: approve ? "approved" : "rejected",
        resolved_by: currentProfile.id,
        resolved_at: new Date().toISOString(),
      })
      .eq("id", requestId)

    if (updateError) throw updateError

    revalidatePath("/configuracion")
    revalidatePath("/transacciones")
    revalidatePath("/suscripciones")
    revalidatePath("/cuentas")
    revalidatePath("/activos")
    revalidatePath("/activos/[id]", "page")
    revalidatePath("/balances")
    revalidatePath("/")
    return { success: true }
  } catch (error) {
    logServerError("Error resolving deletion:", error)
    return { success: false, error: "Error al resolver la solicitud" }
  }
}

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
    if (findDisallowedFields(resourceType, proposedData).length > 0) {
      return { success: false, error: "La solicitud incluye campos que no se pueden modificar" }
    }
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

    // Reject duplicate pending requests for the same resource.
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
      .single()

    if (fetchError || !request) {
      return { success: false, error: "Solicitud no encontrada o ya resuelta" }
    }
    if (!isDemoMode() && (["subscription", "transaction", "account"].includes(request.resource_type)
      || (!approve && request.resource_type === "investment_movement"))) {
      return await resolveHouseholdRequest(supabase, requestId, "edit", approve, request.resource_type)
    }
    if (request.status !== "pending") {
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
      const proposed = request.proposed_data
      if (!proposed || typeof proposed !== "object" || Array.isArray(proposed)) {
        return { success: false, error: "La solicitud no tiene cambios válidos" }
      }
      // Members can insert requests directly, so the payload is untrusted: the
      // review screen shows only labelled fields, and approval must not apply more.
      const changes = proposed as Record<string, unknown>
      if (findDisallowedFields(request.resource_type as keyof typeof tableByResource, changes).length > 0) {
        return { success: false, error: "La solicitud incluye campos que no se pueden modificar" }
      }
      const { error: updateError } = await supabase
        .from(table)
        .update("updated_by" in changes ? { ...changes, updated_by: request.requested_by } : changes)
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

export type RequestStatus = "pending" | "approved" | "rejected"
export type RequestType = "deletion" | "edit"

export interface MyRequest {
  id: string
  requestType: RequestType
  resourceType: "transaction" | "subscription" | "asset" | "dual_investment"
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
    const dualIds = allRows.filter((r) => r.resource_type === "dual_investment").map((r) => r.resource_id)
    const resolverIds = [...new Set(allRows.map((r) => r.resolved_by).filter(Boolean))] as string[]

    const [txRes, subRes, assetRes, dualRes, resolverRes] = await Promise.all([
      txIds.length > 0
        ? supabase.from("transactions").select("id, description").in("id", txIds)
        : { data: [] },
      subIds.length > 0
        ? supabase.from("subscriptions").select("id, service_name").in("id", subIds)
        : { data: [] },
      assetIds.length > 0
        ? supabase.from("assets").select("id, name").in("id", assetIds)
        : { data: [] },
      dualIds.length > 0
        ? supabase
            .from("dual_investments")
            .select("id, source_asset:assets!dual_investments_source_asset_id_fkey(name, ticker)")
            .in("id", dualIds)
        : { data: [] },
      resolverIds.length > 0
        ? supabase.from("profiles").select("id, full_name").in("id", resolverIds)
        : { data: [] },
    ])

    const labelMap = new Map<string, string>()
    for (const r of (txRes.data || [])) labelMap.set(r.id, r.description || "Transacción")
    for (const r of (subRes.data || [])) labelMap.set(r.id, r.service_name || "Suscripción")
    for (const r of (assetRes.data || [])) labelMap.set(r.id, r.name || "Activo")
    const dualRows = (dualRes.data || []) as unknown as Array<{
      id: string
      source_asset: { name: string; ticker: string | null } | null
    }>
    for (const r of dualRows) {
      const sourceLabel = r.source_asset?.ticker || r.source_asset?.name
      labelMap.set(r.id, sourceLabel ? `Inversión dual: ${sourceLabel}` : "Inversión dual")
    }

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
