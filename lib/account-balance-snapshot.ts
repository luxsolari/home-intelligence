import { createClient } from "@/lib/supabase/server"
import type { Account } from "@/lib/types"
import type { DayEndBalance } from "@/lib/money-utils"

export async function getAccountBalanceSnapshot(options: {
  mine: boolean
  dates?: string[]
  accountIds?: string[] | null
  includeAll?: boolean
}): Promise<{ accounts: Account[]; accountIds: string[]; balances: Record<string, number>; days: Record<string, DayEndBalance>; hasArs: boolean; hasUsd: boolean }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("account_balance_snapshot", {
    p_mine: options.mine,
    p_dates: options.dates ?? null,
    p_account_ids: options.accountIds ?? null,
    p_include_all: options.includeAll ?? false,
  })
  if (error) throw error
  if (!data || !Array.isArray(data.account_ids) || !Array.isArray(data.accounts) || !data.balances || !data.days
    || typeof data.has_ars !== "boolean" || typeof data.has_usd !== "boolean") {
    throw new Error("No se pudieron calcular los saldos")
  }
  const accountIds = data.account_ids as string[]
  const accounts = data.accounts as Account[]
  const balances = data.balances as Record<string, number>
  const days = data.days as Record<string, DayEndBalance>
  if (accounts.length !== accountIds.length || accounts.some((account) => !accountIds.includes(account.id))
    || accountIds.some((id) => typeof balances[id] !== "number" || !Number.isFinite(balances[id]))
    || (accountIds.length > 0 && options.dates?.some((date) =>
      typeof days[date]?.ars !== "number" || !Number.isFinite(days[date].ars)
      || typeof days[date]?.usd !== "number" || !Number.isFinite(days[date].usd)))) {
    throw new Error("No se pudieron calcular los saldos")
  }
  return { accounts, accountIds, balances, days, hasArs: data.has_ars, hasUsd: data.has_usd }
}
