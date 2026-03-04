"use client"

import { useState } from "react"
import type { AnnualBalance } from "@/lib/actions/balance"
import type { Category } from "@/lib/types"
import { Card } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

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

      <Card className="overflow-x-auto">
        <div className="min-w-max">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="sticky left-0 z-10 bg-muted/50 px-6 py-4 text-left font-serif text-base font-semibold">
                  Balance Anual
                </th>
                {sortedYears.map((yearData) => (
                  <th
                    key={yearData.year}
                    className="min-w-[180px] px-6 py-4 text-center font-serif text-base font-semibold"
                  >
                    Año {yearData.year}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {/* GASTOS Section */}
              <tr className="border-b border-border bg-red-50 dark:bg-red-950/30">
                <td
                  colSpan={sortedYears.length + 1}
                  className="px-6 py-3 font-serif font-bold uppercase tracking-wide text-red-800 dark:text-red-200"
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
              <tr className="border-b-2 border-border bg-red-100/50 font-bold dark:bg-red-950/50">
                <td className="sticky left-0 z-10 bg-red-100/50 px-6 py-3 dark:bg-red-950/50">TOTAL GASTOS</td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                      className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400"
                  >
                    {formatCurrency(yearData.totals.expenses[currency], currency)}
                  </td>
                ))}
              </tr>

              {/* INGRESOS Section */}
              <tr className="border-b border-border bg-green-50 dark:bg-green-950/30">
                <td
                  colSpan={sortedYears.length + 1}
                  className="px-6 py-3 font-serif font-bold uppercase tracking-wide text-green-800 dark:text-green-200"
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
              <tr className="border-b-2 border-border bg-green-100/50 font-bold dark:bg-green-950/50">
                <td className="sticky left-0 z-10 bg-green-100/50 px-6 py-3 dark:bg-green-950/50">TOTAL INGRESOS</td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                      className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-green-600 dark:text-green-400"
                  >
                    {formatCurrency(yearData.totals.income[currency], currency)}
                  </td>
                ))}
              </tr>

              {/* TRANSFERENCIAS Section */}
              <tr className="border-b border-border bg-blue-50 dark:bg-blue-950/30">
                <td
                  colSpan={sortedYears.length + 1}
                  className="px-6 py-3 font-serif font-bold uppercase tracking-wide text-blue-800 dark:text-blue-200"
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
              <tr className="border-b-2 border-border bg-blue-100/50 font-bold dark:bg-blue-950/50">
                <td className="sticky left-0 z-10 bg-blue-100/50 px-6 py-3 dark:bg-blue-950/50">
                  TOTAL TRANSFERENCIAS
                </td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                      className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400"
                  >
                    {formatCurrency(yearData.totals.transfers[currency], currency)}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-border bg-blue-50/60 dark:bg-blue-950/30">
                <td className="sticky left-0 z-10 bg-blue-50/60 px-6 py-3 font-medium dark:bg-blue-950/30">
                  TRANSF. QUE DESCUENTAN BALANCE
                </td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                    className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-blue-700 dark:text-blue-300"
                  >
                    {formatCurrency(yearData.totals.deductingTransfers[currency], currency)}
                  </td>
                ))}
              </tr>

              {/* BALANCE Section */}
              <tr className="bg-muted/50">
                <td colSpan={sortedYears.length + 1} className="h-4" />
              </tr>
              <tr className="border-y-2 border-border bg-amber-100/70 font-bold dark:bg-amber-950/50">
                <td className="sticky left-0 z-10 bg-amber-100/70 px-6 py-4 font-serif text-base dark:bg-amber-950/50">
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
                        isPositive ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400",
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
                        percent > 100 ? "text-red-600 dark:text-red-400" : "text-muted-foreground",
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
                        percent < 0 ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400",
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
      </Card>
    </div>
  )
}
