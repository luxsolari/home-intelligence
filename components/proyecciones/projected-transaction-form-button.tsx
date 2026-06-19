"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TransactionForm } from "@/components/transactions/transaction-form"
import { createProjectedTransaction } from "@/lib/actions/projected-transactions"
import { useToast } from "@/hooks/use-toast"
import type { Category, Account, ExchangeRate } from "@/lib/types"

interface ProjectedTransactionFormButtonProps {
  categories: Category[]
  accounts?: Account[]
  exchangeRates?: ExchangeRate[]
}

export function ProjectedTransactionFormButton({
  categories,
  accounts = [],
  exchangeRates,
}: ProjectedTransactionFormButtonProps) {
  const [open, setOpen] = useState(false)
  const { toast } = useToast()

  async function handleCreate(_id: string | null, formData: FormData) {
    const result = await createProjectedTransaction(formData)
    if (result.success) {
      toast({ title: "Proyección creada" })
      setOpen(false)
    } else {
      toast({ title: "Error al crear", description: result.error, variant: "destructive" })
    }
    return result
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="mr-1.5 h-4 w-4" />
        Nueva proyección
      </Button>

      <TransactionForm
        open={open}
        onOpenChange={setOpen}
        categories={categories}
        accounts={accounts}
        exchangeRates={exchangeRates}
        customAction={handleCreate}
      />
    </>
  )
}
