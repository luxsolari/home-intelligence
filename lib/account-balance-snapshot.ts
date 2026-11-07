import { createClient } from "@/lib/supabase/server"
import type { Account } from "@/lib/types"
import type { SnapshotDayEndBalance } from "@/lib/money-utils"

export async function getAccountBalanceSnapshot(options: {
  mine: boolean
  dates?: string[]
  accountIds?: string[] | null
  includeAll?: boolean
}): Promise<{ accounts: Account[]; accountIds: string[]; balances: Record<string, number>; balanceKnown: Record<string, boolean>; days: Record<string, SnapshotDayEndBalance>; hasArs: boolean; hasUsd: boolean }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("account_balance_snapshot", {
    p_mine: options.mine,
    p_dates: options.dates ?? null,
    p_account_ids: options.accountIds ?? null,
    p_include_all: options.includeAll ?? false,
  })
  if (error) throw error
  if (!data || !Array.isArray(data.account_ids) || !Array.isArray(data.accounts) || !data.balances || !data.balance_known || !data.days
    || typeof data.has_ars !== "boolean" || typeof data.has_usd !== "boolean") {
    throw new Error("No se pudieron calcular los saldos")
  }
  const accountIds = data.account_ids as string[]
  const accounts = data.accounts as Account[]
  const balances = data.balances as Record<string, number>
  const balanceKnown = data.balance_known as Record<string, boolean>
  const days = data.days as Record<string, SnapshotDayEndBalance>
  if (accounts.length !== accountIds.length || accounts.some((account) => !accountIds.includes(account.id))
    || accountIds.some((id) => typeof balances[id] !== "number" || !Number.isFinite(balances[id]) || typeof balanceKnown[id] !== "boolean")
    || options.dates?.some((date) =>
      typeof days[date]?.ars !== "number" || !Number.isFinite(days[date].ars)
      || typeof days[date]?.usd !== "number" || !Number.isFinite(days[date].usd)
      || typeof days[date]?.partial_ars !== "boolean" || typeof days[date]?.partial_usd !== "boolean"
      || typeof days[date]?.future !== "boolean")) {
    throw new Error("No se pudieron calcular los saldos")
  }
  return { accounts, accountIds, balances, balanceKnown, days, hasArs: data.has_ars, hasUsd: data.has_usd }
}
