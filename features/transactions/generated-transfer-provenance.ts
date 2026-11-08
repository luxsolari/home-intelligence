import type { Transaction } from "@/lib/types"

export function isGeneratedInvestmentTransfer(transaction: Pick<Transaction, "transaction_type" | "investment_transfer_provenance">): boolean {
  return transaction.transaction_type === "transfer" && Boolean(transaction.investment_transfer_provenance)
}
