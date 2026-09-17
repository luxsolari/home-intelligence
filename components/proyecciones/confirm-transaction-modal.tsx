"use client"

import { useState } from "react"
import { CheckCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TransactionForm } from "@/components/transactions/transaction-form"
import { confirmProjectedTransaction } from "@/lib/actions/projected-transactions"
import { useToast } from "@/hooks/use-toast"
import type { Category, Transaction, Account, ExchangeRate } from "@/lib/types"

interface ConfirmTransactionModalProps {
  transaction: Transaction & { category: { id: string; name: string } | null }
  categories: Category[]
  accounts?: Account[]
  exchangeRates?: ExchangeRate[]
}

export function ConfirmTransactionModal({ transaction, categories, accounts = [], exchangeRates }: ConfirmTransactionModalProps) {
  const [open, setOpen] = useState(false)
  const { toast } = useToast()

  async function handleConfirm(id: string | null, formData: FormData) {
    if (!id) return { success: false, error: "ID de proyección inválido" }
    const result = await confirmProjectedTransaction(id, formData)
    if (result.success) {
      toast({ title: "Transacción confirmada", description: "La proyección se convirtió en una transacción real." })
    } else {
      toast({ title: "Error al confirmar", description: result.error, variant: "destructive" })
    }
    return result
  }

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="border-foreground/40 bg-muted text-foreground hover:bg-muted/80"
        onClick={() => setOpen(true)}
      >
        <CheckCircle className="mr-1.5 h-3.5 w-3.5" />
        Confirmar
      </Button>

      <TransactionForm
        open={open}
        onOpenChange={setOpen}
        categories={categories}
        accounts={accounts}
        exchangeRates={exchangeRates}
        transaction={transaction}
        customAction={handleConfirm}
        mode="confirm-projection"
      />
    </>
  )
}
