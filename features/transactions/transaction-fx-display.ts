import type { Transaction } from "@/lib/types"

export function transactionFxDisplay(t: Pick<Transaction, "amount_ars" | "amount_usd_oficial" | "amount_usd_crypto" | "transaction_fx_projection">) {
  if (t.transaction_fx_projection !== undefined) return t.transaction_fx_projection ?? { ars: null, usd_oficial: null, usd_crypto: null }
  return { ars: t.amount_ars, usd_oficial: t.amount_usd_oficial, usd_crypto: t.amount_usd_crypto }
}
