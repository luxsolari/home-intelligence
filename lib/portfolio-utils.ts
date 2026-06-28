import type { AccountMutationInput } from "@/lib/actions/accounts"
import type { Account, Asset } from "@/lib/types"

interface BuildPortfolioMutationInputParams {
  account?: Account
  name: string
  currency: Account["currency"]
  impactsBalance: boolean
  color: string
  notes: string | null
  localDate: string
  accountType?: "investment" | "savings"
}

export function buildPortfolioMutationInput({
  account,
  name,
  currency,
  impactsBalance,
  color,
  notes,
  localDate,
  accountType = "investment",
}: BuildPortfolioMutationInputParams): AccountMutationInput {
  return {
    name,
    type: accountType,
    currency,
    initial_balance: account ? Number(account.initial_balance) : 0,
    initial_balance_date: account?.initial_balance_date ?? localDate,
    impacts_balance: impactsBalance,
    color,
    icon: account?.icon ?? "trending-up",
    is_active: account?.is_active ?? true,
    notes,
  }
}

export interface PortfolioCashSummary {
  deployedNative: number
  cashNative: number
  cashArs: number
  cashArsInNative: number
  totalNative: number
}

export function calculatePortfolioCashSummary(
  account: Pick<Account, "currency" | "initial_balance" | "cash_ars">,
  assets: Pick<Asset, "amount_usd" | "amount_ars">[],
  arsPerUsd = 0,
): PortfolioCashSummary {
  const deployedNative = assets.reduce(
    (sum, asset) => sum + (account.currency === "USD" ? Number(asset.amount_usd ?? 0) : Number(asset.amount_ars ?? 0)),
    0,
  )
  const cashNative = Math.max(0, Number(account.initial_balance ?? 0) - deployedNative)
  const cashArs = Math.max(0, Number(account.cash_ars ?? 0))
  const cashArsInNative = account.currency === "USD"
    ? arsPerUsd > 0 ? cashArs / arsPerUsd : 0
    : cashArs

  return {
    deployedNative,
    cashNative,
    cashArs,
    cashArsInNative,
    totalNative: deployedNative + cashNative + cashArsInNative,
  }
}
