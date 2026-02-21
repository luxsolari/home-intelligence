"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"
import { TransactionForm } from "./transaction-form"
import type { Category } from "@/lib/types"

interface TransactionFormButtonProps {
  categories: Category[]
}

export function TransactionFormButton({ categories }: TransactionFormButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="mr-2 h-4 w-4" />
        Nueva Transacción
      </Button>
      <TransactionForm open={open} onOpenChange={setOpen} categories={categories} />
    </>
  )
}
