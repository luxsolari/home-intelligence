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
