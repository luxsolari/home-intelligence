import type { AccountMutationInput } from "@/lib/actions/accounts"
import type { Account } from "@/lib/types"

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
