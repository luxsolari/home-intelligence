import "server-only"

import { cache } from "react"
import { getCurrentProfile } from "@/features/people/profiles"
import { getSetting } from "@/features/settings/actions"
import { isDemoMode } from "@/lib/constants"
import { DEFAULT_TIMEZONE, isValidTimeZone } from "@/lib/date-utils"
import { createClient } from "@/lib/supabase/server"
import { logServerError } from "@/lib/utils"

export const AUDIT_PATH = "/admin/auditoria"
export const AUDIT_PAGE_SIZE = 50
export const AUDIT_UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i

export interface AuditEvent {
  id: string
  occurred_at: string
  action: string
  actor_id: string | null
  actor_kind: "user" | "system" | "unknown"
  actor_name: string | null
  resource: string
  record_id: string
  request_id: string | null
  requester_id: string | null
  requester_name: string | null
  auth_outcome: "pending" | "confirmed" | "rejected" | "unknown" | "closed_unconfirmed" | null
}

export interface AuditEffect {
  ordinal: number
  resource: string
  record_id: string
  operation: "insert" | "update" | "delete"
  before_values: Record<string, string | number | boolean | null> | null
  after_values: Record<string, string | number | boolean | null> | null
  changed_fields: string[]
}

interface AuditCoverage {
  activated_at: string
  visible_since: string
  capture_active: boolean
  last_pause_at: string | null
}

export const getAuditAvailability = cache(async () => {
  if (isDemoMode()) return { status: "hidden" } as const
  const profile = await getCurrentProfile()
  if (profile?.role !== "admin") return { status: "hidden" } as const

  const client = await createClient()
  const { data, error } = await client.rpc("get_household_audit_coverage")
  if (error?.code === "PGRST202") return { status: "hidden" } as const
  if (error) {
    logServerError("Error fetching audit coverage:", error)
    return { status: "unavailable" } as const
  }
  const coverage = data as AuditCoverage | null
  return coverage ? { status: "available", coverage, client } as const : { status: "hidden" } as const
})

export async function getAuditTimezone() {
  const timezone = await getSetting("user_timezone")
  return timezone && isValidTimeZone(timezone) ? timezone : DEFAULT_TIMEZONE
}

export async function getAuditTimeline(
  client: Awaited<ReturnType<typeof createClient>>,
  filters: {
    p_from?: string
    p_until?: string
    p_actor?: string
    p_unattributed?: boolean
    p_action?: string
    p_resource?: string
    p_record?: string
    p_before_at?: string
    p_before_id?: string
  },
) {
  const { data, error } = await client.rpc("search_household_audit_events", {
    ...filters,
    p_limit: AUDIT_PAGE_SIZE + 1,
  })
  if (error) {
    logServerError("Error fetching audit timeline:", error)
    return null
  }
  return data as AuditEvent[] | null
}

export async function getAuditDetail(client: Awaited<ReturnType<typeof createClient>>, id: string, after: number) {
  const { data, error } = await client.rpc("get_household_audit_event", {
    p_event: id,
    p_after: after,
    p_limit: AUDIT_PAGE_SIZE + 1,
  })
  if (error) logServerError("Error fetching audit detail:", error)
  return { detail: data as { event: AuditEvent; effects: AuditEffect[] } | null, failed: Boolean(error) }
}
