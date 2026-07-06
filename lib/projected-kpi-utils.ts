import { aggregateGlobalTotals, buildImpactsBalanceMap } from "./account-balance-utils"
import type { Account, Transaction } from "./types"

export interface ProjectedKpis {
  totalExpenses: number
  totalIncome: number
  balance: number
  unconfirmedCount: number
}

export function computeProjectedKpis(
  transactions: Transaction[],
  accounts: Account[] = [],
): ProjectedKpis {
  const impactsBalanceByAccount = buildImpactsBalanceMap(accounts)
  const totals = aggregateGlobalTotals(
    transactions.map((transaction) => ({
      ...transaction,
      account_id: transaction.account_id ?? null,
      destination_account_id: transaction.destination_account_id ?? null,
    })),
    impactsBalanceByAccount,
  )

  return {
    totalExpenses: totals.expense.ars,
    totalIncome: totals.income.ars,
    balance: totals.balance.ars,
    unconfirmedCount: transactions.length,
  }
}
