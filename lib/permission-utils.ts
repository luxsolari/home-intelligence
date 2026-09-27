import type { EditMode, MemberPermission, PermissionScope } from "@/lib/types"

/** Per-user grants override global grants. Missing own/peer grants request
 * approval; missing admin-owned grants block direct edits. */
export function resolveEditMode(
  userId: string,
  resourceType: "transaction" | "subscription" | "category" | "account" | "asset",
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
