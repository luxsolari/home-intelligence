import type { CurrencyType } from "@/lib/types"

export function getNativeDeploymentAmount(
  currency: CurrencyType,
  amounts: { amountArs: number; amountUsd: number },
): number {
  return currency === "ARS" ? amounts.amountArs : amounts.amountUsd
}

export function clampDeploymentAmount(value: number, availableCash: number): number {
  return Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), Math.max(availableCash, 0))
}

export function getRemainingCash(availableCash: number, deploymentAmount: number): number {
  return Math.max(availableCash - deploymentAmount, 0)
}
