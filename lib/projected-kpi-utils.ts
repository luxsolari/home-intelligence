import type { Transaction } from "@/lib/types"

export interface ProjectedKpis {
  totalExpenses: number
  totalIncome: number
  balance: number
  unconfirmedCount: number
}

export function computeProjectedKpis(transactions: Transaction[]): ProjectedKpis {
  let totalExpenses = 0
  let totalIncome = 0

  for (const t of transactions) {
    if (t.transaction_type === "expense") totalExpenses += Math.abs(t.amount_ars)
    else if (t.transaction_type === "income") totalIncome += Math.abs(t.amount_ars)
  }

  return {
    totalExpenses,
    totalIncome,
    balance: totalIncome - totalExpenses,
    unconfirmedCount: transactions.length,
  }
}
