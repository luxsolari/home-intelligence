import type { AccountType } from "@/lib/types"

export function getAccountTypeDefaults(type: AccountType): { impactsBalance: boolean } {
  return { impactsBalance: type !== "investment" && type !== "legacy" }
}

export function matchesRequiredAccountType(
  accountType: AccountType,
  requiredType: string | null | undefined,
): boolean {
  return !requiredType || accountType === requiredType
}

export function matchesTransferCounterparty(
  accountType: AccountType,
  specialEndpointType: string | null | undefined,
): boolean {
  if (specialEndpointType !== "savings" && specialEndpointType !== "investment") return true
  return accountType !== "savings" && accountType !== "investment"
}

export function canConvertAccountType(
  from: AccountType,
  to: AccountType,
  context: { linkedAssetCount: number; deploymentCount: number },
): { allowed: boolean; reason?: string } {
  if (from === to) return { allowed: true }
  if (from === "investment" && to === "savings") {
    if (context.linkedAssetCount > 0 || context.deploymentCount > 0) {
      return {
        allowed: false,
        reason: "Desvinculá todos los activos antes de convertir la cartera en reserva",
      }
    }
    return { allowed: true }
  }
  if (from === "savings" && to === "investment") return { allowed: true }
  return { allowed: false, reason: "Esta conversión de tipo de cuenta no está permitida" }
}
