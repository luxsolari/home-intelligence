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
  // For directional transfers into/out of a special account type (savings
  // reservas or investment carteras), the counterparty must NOT itself be that
  // same type — that combination has its own dedicated category (e.g. "Transf.
  // entre carteras" for cartera↔cartera). Everything else is allowed.
  if (specialEndpointType === "savings" || specialEndpointType === "investment") {
    return accountType !== specialEndpointType
  }
  return true
}

export function canConvertAccountType(
  from: AccountType,
  to: AccountType,
): { allowed: boolean; reason?: string } {
  if (from === to) return { allowed: true }
  return { allowed: false, reason: "Esta conversión de tipo de cuenta no está permitida" }
}
