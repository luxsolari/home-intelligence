"use client"

import { Suspense, lazy, useState } from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/form-basics"
import type { Account, Category, ExchangeRate } from "@/lib/types"

const loadTransactionForm = () =>
  import("./transaction-form").then((mod) => ({ default: mod.TransactionForm }))
const TransactionForm = lazy(loadTransactionForm)

interface TransactionFormButtonProps {
  categories: Category[]
  accounts?: Account[]
  exchangeRates?: ExchangeRate[]
}

export function TransactionFormButton({ categories, accounts = [], exchangeRates }: TransactionFormButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button
        onClick={() => { void loadTransactionForm(); setOpen(true) }}
        onPointerEnter={() => void loadTransactionForm()}
        onFocus={() => void loadTransactionForm()}
      >
        <Plus className="mr-2 h-4 w-4" />
        Nueva Transacción
      </Button>
      {open && (
        <Suspense fallback={null}>
          <TransactionForm open onOpenChange={setOpen} categories={categories} accounts={accounts} exchangeRates={exchangeRates} />
        </Suspense>
      )}
    </>
  )
}
