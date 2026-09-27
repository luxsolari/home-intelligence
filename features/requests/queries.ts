"use server"

import { createClient } from "@/lib/supabase/server"
import { getCurrentProfile } from "@/features/people/profiles"
import { logServerError } from "@/lib/server-error-utils"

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
