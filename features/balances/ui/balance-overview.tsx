"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Card } from "@/components/ui/display"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/pickers"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { AnnualBalance } from "@/features/balances/actions"
import type { Category } from "@/lib/types"
import { cn } from "@/lib/utils"

// Balance tab and year navigation
interface BalanceTabsProps {
  activeTab: "mensual" | "anual"
  year: number
}

export function BalanceTabs({ activeTab, year }: BalanceTabsProps) {
  return (
    <nav aria-label="Vista de balances" className="flex w-fit border-b border-border">
      <Link
        href={`/balances?tab=mensual&year=${year}`}
        className={cn(
          "border-b-2 px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] transition-colors",
          activeTab === "mensual"
            ? "border-primary text-foreground"
            : "border-transparent text-muted-foreground hover:text-foreground",
        )}
        aria-current={activeTab === "mensual" ? "page" : undefined}
      >
        Mensual
      </Link>
      <Link
        href={`/balances?tab=anual`}
        className={cn(
          "border-b-2 px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] transition-colors",
          activeTab === "anual"
            ? "border-primary text-foreground"
            : "border-transparent text-muted-foreground hover:text-foreground",
        )}
        aria-current={activeTab === "anual" ? "page" : undefined}
      >
        Anual
      </Link>
    </nav>
  )
}

interface YearSelectorProps {
  selectedYear: number
}

export function YearSelector({ selectedYear }: YearSelectorProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const currentYear = new Date().getFullYear()

  const yearOptions = Array.from({ length: 6 }, (_, i) => currentYear - i)

  const handleYearChange = (year: string) => {
    const tab = searchParams.get("tab") ?? "mensual"
    router.push(`/balances?tab=${tab}&year=${year}`)
  }

  return (
    <Select value={selectedYear.toString()} onValueChange={handleYearChange}>
      <SelectTrigger className="w-32">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {yearOptions.map((year) => (
          <SelectItem key={year} value={year.toString()}>
            {year}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// Annual comparison
interface AnnualBalanceTableProps {
  years: AnnualBalance[]
  categories: Category[]
}

type Currency = "ars" | "usd_oficial" | "usd_crypto"

export function AnnualBalanceTable({ years, categories }: AnnualBalanceTableProps) {
  const [currency, setCurrency] = useState<Currency>("ars")

  const formatCurrency = (value: number, curr: Currency) => {
    if (curr === "ars") {
      return new Intl.NumberFormat("es-AR", {
        style: "currency",
        currency: "ARS",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value)
    }
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  const expenseCategories = categories.filter((cat) => cat.type === "expense")
  const incomeCategories = categories.filter((cat) => cat.type === "income")
  const transferCategories = categories.filter((cat) => cat.type === "transfer")

  const sortedYears = [...years].sort((a, b) => a.year - b.year)

  return (
    <div className="space-y-4">
      {/* Currency Selector */}
      <div className="flex items-center gap-4">
        <span className="text-sm font-medium">Moneda:</span>
        <Tabs value={currency} onValueChange={(v) => setCurrency(v as Currency)}>
          <TabsList>
            <TabsTrigger value="ars">ARS</TabsTrigger>
            <TabsTrigger value="usd_oficial">USD Oficial</TabsTrigger>
            <TabsTrigger value="usd_crypto">USD Crypto</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <Card className="p-0">
        <div className="overflow-x-auto">
          <div className="min-w-max">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="sticky left-0 z-10 bg-muted/50 px-6 py-4 text-left font-display text-base font-semibold">
                  Balance Anual
                </th>
                {sortedYears.map((yearData) => (
                  <th
                    key={yearData.year}
                    className="min-w-[180px] px-6 py-4 text-center font-display text-base font-semibold"
                  >
                    Año {yearData.year}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {/* GASTOS Section */}
              <tr className="border-b border-border bg-muted/30">
                <td
                  colSpan={sortedYears.length + 1}
                  className="px-6 py-3 font-display font-bold uppercase tracking-wide text-foreground"
                >
                  Gastos
                </td>
              </tr>
              {expenseCategories.map((category) => (
                <tr key={category.id} className="border-b border-border hover:bg-muted/20">
                  <td className="sticky left-0 z-10 bg-card px-6 py-3 font-medium">{category.name}</td>
                  {sortedYears.map((yearData) => {
                    const value = yearData.categoryTotals[category.id]?.[currency] || 0
                    return (
                      <td key={yearData.year} className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums">
                        {value !== 0 ? formatCurrency(value, currency) : "-"}
                      </td>
                    )
                  })}
                </tr>
              ))}
              <tr className="border-b-2 border-border bg-muted/40 font-bold">
                <td className="sticky left-0 z-10 bg-muted/40 px-6 py-3">TOTAL GASTOS</td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                      className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-expense"
                  >
                    {formatCurrency(yearData.totals.expenses[currency], currency)}
                  </td>
                ))}
              </tr>

              {/* INGRESOS Section */}
              <tr className="border-b border-border bg-muted/30">
                <td
                  colSpan={sortedYears.length + 1}
                  className="px-6 py-3 font-display font-bold uppercase tracking-wide text-foreground"
                >
                  Ingresos
                </td>
              </tr>
              {incomeCategories.map((category) => (
                <tr key={category.id} className="border-b border-border hover:bg-muted/20">
                  <td className="sticky left-0 z-10 bg-card px-6 py-3 font-medium">{category.name}</td>
                  {sortedYears.map((yearData) => {
                    const value = yearData.categoryTotals[category.id]?.[currency] || 0
                    return (
                      <td key={yearData.year} className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums">
                        {value !== 0 ? formatCurrency(value, currency) : "-"}
                      </td>
                    )
                  })}
                </tr>
              ))}
              <tr className="border-b-2 border-border bg-muted/40 font-bold">
                <td className="sticky left-0 z-10 bg-muted/40 px-6 py-3">TOTAL INGRESOS</td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                    className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-foreground"
                  >
                    {formatCurrency(yearData.totals.income[currency], currency)}
                  </td>
                ))}
              </tr>

              {/* TRANSFERENCIAS Section */}
              <tr className="border-b border-border bg-muted/20">
                <td
                  colSpan={sortedYears.length + 1}
                  className="px-6 py-3 font-display font-bold uppercase tracking-wide text-foreground"
                >
                  Transferencias
                </td>
              </tr>
              {transferCategories.map((category) => (
                <tr key={category.id} className="border-b border-border hover:bg-muted/20">
                  <td className="sticky left-0 z-10 bg-card px-6 py-3 font-medium">{category.name}</td>
                  {sortedYears.map((yearData) => {
                    const value = yearData.categoryTotals[category.id]?.[currency] || 0
                    return (
                      <td key={yearData.year} className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums">
                        {value !== 0 ? formatCurrency(value, currency) : "-"}
                      </td>
                    )
                  })}
                </tr>
              ))}
              <tr className="border-b-2 border-border bg-muted/30 font-bold">
                <td className="sticky left-0 z-10 bg-muted/30 px-6 py-3">
                  TOTAL TRANSFERENCIAS
                </td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                    className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-foreground"
                  >
                    {formatCurrency(yearData.totals.transfers[currency], currency)}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-border bg-muted/15">
                <td className="sticky left-0 z-10 bg-muted/15 px-6 py-3 font-medium">
                  AJUSTES DE SALDO Y PERÍMETRO
                </td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                    className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-muted-foreground"
                  >
                    {formatCurrency(yearData.totals.deductingTransfers[currency], currency)}
                  </td>
                ))}
              </tr>

              {/* BALANCE Section */}
              <tr className="bg-muted/50">
                <td colSpan={sortedYears.length + 1} className="h-4" />
              </tr>
              <tr className="border-y-2 border-border bg-muted/50 font-bold">
                <td className="sticky left-0 z-10 bg-muted/50 px-6 py-4 font-display text-base">
                  BALANCE ANUAL
                </td>
                {sortedYears.map((yearData) => {
                  const balanceValue = yearData.totals.balance[currency]
                  const isPositive = balanceValue >= 0
                  return (
                    <td
                      key={yearData.year}
                      className={cn(
                        "privacy-sensitive px-6 py-4 text-right font-mono text-base tabular-nums",
                        isPositive ? "text-foreground" : "text-destructive",
                      )}
                    >
                      {formatCurrency(balanceValue, currency)}
                    </td>
                  )
                })}
              </tr>

              {/* Balance Used Percentage */}
              <tr className="border-b border-border bg-muted/30">
                <td className="sticky left-0 z-10 bg-muted/30 px-6 py-3 font-medium">% Balance Utilizado</td>
                {sortedYears.map((yearData) => {
                  const percent = yearData.balanceUsedPercent
                  return (
                    <td
                      key={yearData.year}
                      className={cn(
                        "privacy-sensitive px-6 py-3 text-right font-mono tabular-nums",
                        percent > 100 ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {percent.toFixed(2)}%
                    </td>
                  )
                })}
              </tr>

              {/* Balance Remaining Percentage */}
              <tr className="border-b border-border bg-muted/30">
                <td className="sticky left-0 z-10 bg-muted/30 px-6 py-3 font-medium">% Balance Restante</td>
                {sortedYears.map((yearData) => {
                  const percent = 100 - yearData.balanceUsedPercent
                  return (
                    <td
                      key={yearData.year}
                      className={cn(
                        "privacy-sensitive px-6 py-3 text-right font-mono tabular-nums",
                        percent < 0 ? "text-destructive" : "text-foreground",
                      )}
                    >
                      {percent.toFixed(2)}%
                    </td>
                  )
                })}
              </tr>
            </tbody>
          </table>
          </div>
        </div>
      </Card>
    </div>
  )
}
