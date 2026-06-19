"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"
import { TransactionForm } from "./transaction-form"
import type { Account, Category, ExchangeRate } from "@/lib/types"

interface TransactionFormButtonProps {
  categories: Category[]
  accounts?: Account[]
  exchangeRates?: ExchangeRate[]
}

export function TransactionFormButton({ categories, accounts = [], exchangeRates }: TransactionFormButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="mr-2 h-4 w-4" />
        Nueva Transacción
      </Button>
      <TransactionForm open={open} onOpenChange={setOpen} categories={categories} accounts={accounts} exchangeRates={exchangeRates} />
    </>
  )
}
