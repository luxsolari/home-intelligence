import type { AccountType } from "@/lib/types"

export function getAccountTypeDefaults(type: AccountType): { impactsBalance: boolean } {
  // Investment carteras and legacy backfill accounts are excluded from the
  // global balance by default (like reservas/credit cards behaviourally).
  return { impactsBalance: type !== "legacy" && type !== "investment" }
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
  if (specialEndpointType !== "savings") return true
  return accountType !== "savings"
}

export function canConvertAccountType(
  from: AccountType,
  to: AccountType,
): { allowed: boolean; reason?: string } {
  if (from === to) return { allowed: true }
  return { allowed: false, reason: "Esta conversión de tipo de cuenta no está permitida" }
}
