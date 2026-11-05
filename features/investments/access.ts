import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { getProfileById } from "@/features/people/profiles"
import { requestDeletion } from "@/features/requests/actions"
import { getMemberPermissions } from "@/features/settings/actions"
import { resolveEditMode } from "@/lib/permission-utils"
import { PATRIMONIO_ACCOUNT_ID } from "@/lib/constants"
import type { PermissionScope } from "@/lib/types"

export function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string" && message.trim()) return message
  }
  return fallback
}

export function getInvestmentWriteError(error: { code?: string; message: string }) {
  return { success: false as const, error: error.code === "40P01" ? "Otra operación cambió los saldos. Actualizalos y revisá los importes antes de volver a guardar." : error.message, ...(error.code === "HI_UNKNOWN" ? { uncertain: true } : {}), ...(["40001", "40P01"].includes(error.code ?? "") ? { conflict: true } : {}) }
}

export function revalidateInvestmentPaths() {
  revalidatePath("/activos")
  revalidatePath("/activos/[id]", "page")
  revalidatePath("/cuentas")
  revalidatePath("/transacciones")
  revalidatePath("/")
}

/** Direct asset mutations require admin or owner; deletion grants are separate. */
export function memberOwnsOrAdmin(
  profile: { id: string; role: string },
  createdBy: string | null | undefined,
): boolean {
  return profile.role === "admin" || createdBy === profile.id
}

export async function canDirectlyMutateAsset(
  profile: { id: string; role: string },
  createdBy: string | null | undefined,
): Promise<{ allowed: boolean; error?: string }> {
  if (profile.role === "admin") return { allowed: true }
  if (profile.role === "viewer") return { allowed: false, error: "Sin permisos" }

  const ownerProfile = createdBy ? await getProfileById(createdBy) : null
  const scope: PermissionScope = createdBy === profile.id
    ? "own"
    : ownerProfile?.role === "admin"
      ? "others_admin"
      : "others_member"
  const permissions = (await getMemberPermissions()).data ?? []
  const mode = resolveEditMode(profile.id, "asset", permissions, scope)

  if (mode === "allow") return { allowed: true }
  if (mode === "request") {
    return { allowed: false, error: "Esta modificación de activo requiere aprobación del administrador" }
  }
  return { allowed: false, error: "No tenés permiso para modificar este activo" }
}

type InvestmentPermissionResource = "account" | "asset"
type InvestmentDeletionResource = InvestmentPermissionResource | "dual_investment"

type InvestmentDeleteAuthorization =
  | { outcome: "direct" }
  | { outcome: "pending" }
  | { outcome: "denied"; error: string }

export async function authorizeInvestmentDeletion(
  profile: { id: string; role: string },
  permissionResource: InvestmentPermissionResource,
  deletionResource: InvestmentDeletionResource,
  resourceId: string,
  ownerId: string | null,
): Promise<InvestmentDeleteAuthorization> {
  if (profile.role === "admin") return { outcome: "direct" }
  if (profile.role !== "member") {
    return { outcome: "denied", error: "Los espectadores no pueden eliminar datos" }
  }

  const ownerProfile = ownerId && ownerId !== profile.id ? await getProfileById(ownerId) : null
  const scope: PermissionScope = ownerId === profile.id
    ? "own"
    : ownerProfile?.role === "admin"
      ? "others_admin"
      : "others_member"
  const permissionsResult = await getMemberPermissions()
  if (!permissionsResult.success) {
    return { outcome: "denied", error: permissionsResult.error ?? "Error al cargar permisos" }
  }

  const mode = resolveEditMode(profile.id, permissionResource, permissionsResult.data ?? [], scope)
  if (scope === "own" && mode === "allow") return { outcome: "direct" }

  if (mode === "request") {
    const result = await requestDeletion(deletionResource, resourceId)
    return result.success
      ? { outcome: "pending" }
      : { outcome: "denied", error: result.error ?? "Error al crear la solicitud" }
  }

  if (mode === "block" && scope === "own") {
    const resourceLabel = permissionResource === "account" ? "carteras" : "activos"
    return { outcome: "denied", error: `Las eliminaciones de ${resourceLabel} están bloqueadas para tu cuenta` }
  }

  return { outcome: "denied", error: "No tenés permiso para solicitar esta eliminación" }
}

export async function canMutateInvestmentAccount(
  accountId: string,
  profile: { id: string; role: string },
  options: { allowPatrimonio?: boolean; allowInactive?: boolean } = {},
): Promise<{ allowed: boolean; error?: string }> {
  if (options.allowPatrimonio && accountId === PATRIMONIO_ACCOUNT_ID) {
    return { allowed: true }
  }

  const supabase = await createClient()
  const { data: account, error } = await supabase
    .from("accounts")
    .select("type, created_by, is_active")
    .eq("id", accountId)
    .maybeSingle()

  if (error) return { allowed: false, error: error.message }
  if (!account || account.type !== "investment") {
    return { allowed: false, error: "Cartera de inversión no encontrada" }
  }
  if (!memberOwnsOrAdmin(profile, account.created_by as string | null)) {
    return { allowed: false, error: "No tenés permiso para operar esta cartera" }
  }
  if (!options.allowInactive && account.is_active === false) {
    return { allowed: false, error: "La cartera está cerrada. Reactivala antes de operar." }
  }
  return { allowed: true }
}
