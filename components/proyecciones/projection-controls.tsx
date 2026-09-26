"use client"

import { useState, useTransition } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TransactionForm } from "@/components/transactions/transaction-form"
import { createProjectedTransaction } from "@/lib/actions/projected-transactions"
import { toast } from "@/lib/toast"
import type { Category, Account, ExchangeRate } from "@/lib/types"

const MONTH_NAMES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
]

interface ProjectedMonthSelectorProps {
  month: number
  year: number
  unconfirmedCount: number
}

export function ProjectedMonthSelector({ month, year, unconfirmedCount }: ProjectedMonthSelectorProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()

  function navigate(newMonth: number, newYear: number) {
    const params = new URLSearchParams(searchParams.toString())
    params.set("month", String(newMonth))
    params.set("year", String(newYear))
    startTransition(() => router.push(`/proyecciones?${params.toString()}`))
  }

  function handlePrev() {
    if (month === 1) navigate(12, year - 1)
    else navigate(month - 1, year)
  }

  function handleNext() {
    if (month === 12) navigate(1, year + 1)
    else navigate(month + 1, year)
  }

  return (
    <div className="flex items-center gap-3">
      <Button variant="outline" size="icon" onClick={handlePrev} pending={isPending} aria-label="Mes anterior">
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <span className="min-w-[140px] text-center text-sm font-semibold">
        {MONTH_NAMES[month - 1]} {year}
      </span>
      <Button variant="outline" size="icon" onClick={handleNext} pending={isPending} aria-label="Mes siguiente">
        <ChevronRight className="h-4 w-4" />
      </Button>
      {unconfirmedCount > 0 && (
        <span className="bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
          {unconfirmedCount} sin confirmar
        </span>
      )}
    </div>
  )
}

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
