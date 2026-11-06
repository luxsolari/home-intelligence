export interface MonthlyBalance {
  month: string // YYYY-MM
  categoryTotals: {
    [categoryId: string]: {
      ars: number
      usd_oficial: number
      usd_crypto: number
    }
  }
  totals: {
    expenses: { ars: number; usd_oficial: number; usd_crypto: number }
    income: { ars: number; usd_oficial: number; usd_crypto: number }
    transfers: { ars: number; usd_oficial: number; usd_crypto: number }
    deductingTransfers: { ars: number; usd_oficial: number; usd_crypto: number }
  }
}

export interface AnnualBalance {
  year: number
  categoryTotals: {
    [categoryId: string]: {
      ars: number
      usd_oficial: number
      usd_crypto: number
    }
  }
  totals: {
    expenses: { ars: number; usd_oficial: number; usd_crypto: number }
    income: { ars: number; usd_oficial: number; usd_crypto: number }
    transfers: { ars: number; usd_oficial: number; usd_crypto: number }
    deductingTransfers: { ars: number; usd_oficial: number; usd_crypto: number }
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
  }
  balanceUsedPercent: number
}
