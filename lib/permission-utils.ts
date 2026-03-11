import type { EditMode, MemberPermission } from "@/lib/types"

/**
 * Resolves the effective edit mode for a given user and resource type.
 * Per-user override takes precedence over global default.
 * Falls back to 'request' if no row exists.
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
  return global?.edit_mode ?? "request"
}
