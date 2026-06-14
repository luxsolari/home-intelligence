export interface CurrencyBalance {
  ars: number
  usd_oficial: number
  usd_crypto: number
}

export function computeNetBalance(totals: {
  income: CurrencyBalance
  expense: CurrencyBalance
  transfer_deducting: CurrencyBalance
}): CurrencyBalance {
  return {
    ars: totals.income.ars - totals.expense.ars - totals.transfer_deducting.ars,
    usd_oficial: totals.income.usd_oficial - totals.expense.usd_oficial - totals.transfer_deducting.usd_oficial,
    usd_crypto: totals.income.usd_crypto - totals.expense.usd_crypto - totals.transfer_deducting.usd_crypto,
  }
}

export function computeRunningBalances(
  carryIn: CurrencyBalance,
  deltas: CurrencyBalance[],
): CurrencyBalance[] {
  const result: CurrencyBalance[] = []
  let running = { ...carryIn }
  for (const delta of deltas) {
    running = {
      ars: running.ars + delta.ars,
      usd_oficial: running.usd_oficial + delta.usd_oficial,
      usd_crypto: running.usd_crypto + delta.usd_crypto,
    }
    result.push({ ...running })
  }
  return result
}
