"use client"

import { useState } from "react"
import type { MonthlyBalance } from "@/lib/actions/balance"
import type { Category } from "@/lib/types"
import { Card } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

interface MonthlyBalanceTableProps {
  months: MonthlyBalance[]
  categories: Category[]
  year: number
}

const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
]

export function MonthlyBalanceTable({ months, categories, year }: MonthlyBalanceTableProps) {
  const [currency, setCurrency] = useState<"ars" | "usd_oficial" | "usd_crypto">("ars")

  const formatCurrency = (value: number, curr: typeof currency) => {
    if (curr === "ars") {
      return new Intl.NumberFormat("es-AR", {
        style: "currency",
        currency: "ARS",
        minimumFractionDigits: 2,
      }).format(value)
    } else {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
      }).format(value)
    }
  }

  const expenseCategories = categories.filter((cat) => cat.type === "expense")
  const incomeCategories = categories.filter((cat) => cat.type === "income")
  const transferCategories = categories.filter((cat) => cat.type === "transfer")

  return (
    <div className="space-y-4">
      {/* Currency selector */}
      <div className="flex items-center gap-4">
        <span className="text-sm font-medium">Moneda:</span>
        <Tabs value={currency} onValueChange={(v) => setCurrency(v as typeof currency)}>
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
                <th className="sticky left-0 z-10 bg-muted/50 px-4 py-3 text-left font-serif font-semibold">
                  Año {year}
                </th>
                {months.map((month) => {
                  const monthNum = Number.parseInt(month.month.split("-")[1], 10)
                  return (
                    <th key={month.month} className="px-4 py-3 text-center font-serif font-semibold">
                      {MONTH_NAMES[monthNum - 1]}
                    </th>
                  )
                })}
                <th className="px-4 py-3 text-center font-serif font-semibold">Total Año</th>
              </tr>
            </thead>

            <tbody>
              {/* BALANCE DEL MES */}
              <tr className="border-b-4 border-border bg-muted/50 font-bold">
                <td className="sticky left-0 z-10 bg-muted/50 px-4 py-3 font-serif uppercase">
                  Balance del Mes
                </td>
                {months.map((month) => {
                  const balance =
                    month.totals.income[currency] -
                    month.totals.expenses[currency] -
                    month.totals.deductingTransfers[currency]
                  
                  const isPositive = balance > 0
                  const isNegative = balance < 0
                  const colorClass = isPositive ? "text-income" : isNegative ? "text-expense" : ""

                  return (
                    <td key={month.month} className={`privacy-sensitive px-4 py-3 text-right tabular-nums ${colorClass}`}>
                      {formatCurrency(balance, currency)}
                    </td>
                  )
                })}
                <td className="privacy-sensitive px-4 py-3 text-right tabular-nums">
                  {(() => {
                    const totalBalance = months.reduce(
                      (sum, month) =>
                        sum +
                        month.totals.income[currency] -
                        month.totals.expenses[currency] -
                        month.totals.deductingTransfers[currency],
                      0,
                    )
                    const isPositive = totalBalance > 0
                    const isNegative = totalBalance < 0
                    const colorClass = isPositive ? "text-income" : isNegative ? "text-expense" : ""
                    
                    return (
                      <span className={colorClass}>
                        {formatCurrency(totalBalance, currency)}
                      </span>
                    )
                  })()}
                </td>
              </tr>

              {/* GASTOS */}
              <tr className="border-b border-border bg-muted/30">
                <td colSpan={14} className="px-4 py-2 font-serif font-bold uppercase tracking-wide">
                  Gastos
                </td>
              </tr>
              {expenseCategories.map((category) => {
                const yearTotal = months.reduce(
                  (sum, month) => sum + (month.categoryTotals[category.id]?.[currency] || 0),
                  0,
                )
                return (
                  <tr key={category.id} className="border-b border-border hover:bg-muted/20">
                    <td className="sticky left-0 z-10 bg-card px-4 py-2 font-medium">{category.name}</td>
                    {months.map((month) => {
                      const value = month.categoryTotals[category.id]?.[currency] || 0
                      return (
                        <td key={month.month} className="privacy-sensitive px-4 py-2 text-right tabular-nums">
                          {value !== 0 ? formatCurrency(value, currency) : "-"}
                        </td>
                      )
                    })}
                    <td className="privacy-sensitive bg-muted/30 px-4 py-2 text-right font-semibold tabular-nums">
                      {formatCurrency(yearTotal, currency)}
                    </td>
                  </tr>
                )
              })}
              <tr className="border-b-2 border-border bg-muted/40 font-bold">
                <td className="sticky left-0 z-10 bg-muted/40 px-4 py-2">TOTAL GASTOS</td>
                {months.map((month) => {
                  const total = month.totals.expenses[currency]
                  return (
                    <td key={month.month} className="privacy-sensitive px-4 py-2 text-right text-expense tabular-nums">
                      {formatCurrency(total, currency)}
                    </td>
                  )
                })}
                <td className="privacy-sensitive px-4 py-2 text-right text-expense tabular-nums">
                  {formatCurrency(
                    months.reduce((sum, month) => sum + month.totals.expenses[currency], 0),
                    currency,
                  )}
                </td>
              </tr>

              {/* INGRESOS */}
              <tr className="border-b border-border bg-muted/30">
                <td colSpan={14} className="px-4 py-2 font-serif font-bold uppercase tracking-wide">
                  Ingresos
                </td>
              </tr>
              {incomeCategories.map((category) => {
                const yearTotal = months.reduce(
                  (sum, month) => sum + (month.categoryTotals[category.id]?.[currency] || 0),
                  0,
                )
                return (
                  <tr key={category.id} className="border-b border-border hover:bg-muted/20">
                    <td className="sticky left-0 z-10 bg-card px-4 py-2 font-medium">{category.name}</td>
                    {months.map((month) => {
                      const value = month.categoryTotals[category.id]?.[currency] || 0
                      return (
                        <td key={month.month} className="privacy-sensitive px-4 py-2 text-right tabular-nums">
                          {value !== 0 ? formatCurrency(value, currency) : "-"}
                        </td>
                      )
                    })}
                    <td className="privacy-sensitive bg-muted/30 px-4 py-2 text-right font-semibold tabular-nums">
                      {formatCurrency(yearTotal, currency)}
                    </td>
                  </tr>
                )
              })}
              <tr className="border-b-2 border-border bg-muted/40 font-bold">
                <td className="sticky left-0 z-10 bg-muted/40 px-4 py-2">TOTAL INGRESOS</td>
                {months.map((month) => {
                  const total = month.totals.income[currency]
                  return (
                    <td key={month.month} className="privacy-sensitive px-4 py-2 text-right text-income tabular-nums">
                      {formatCurrency(total, currency)}
                    </td>
                  )
                })}
                <td className="privacy-sensitive px-4 py-2 text-right text-income tabular-nums">
                  {formatCurrency(
                    months.reduce((sum, month) => sum + month.totals.income[currency], 0),
                    currency,
                  )}
                </td>
              </tr>

              {/* TRANSFERENCIAS */}
              <tr className="border-b border-border bg-muted/30">
                <td colSpan={14} className="px-4 py-2 font-serif font-bold uppercase tracking-wide">
                  Transferencias
                </td>
              </tr>
              {transferCategories.map((category) => {
                const yearTotal = months.reduce(
                  (sum, month) => sum + (month.categoryTotals[category.id]?.[currency] || 0),
                  0,
                )
                return (
                  <tr key={category.id} className="border-b border-border hover:bg-muted/20">
                    <td className="sticky left-0 z-10 bg-card px-4 py-2 font-medium">{category.name}</td>
                    {months.map((month) => {
                      const value = month.categoryTotals[category.id]?.[currency] || 0
                      return (
                        <td key={month.month} className="privacy-sensitive px-4 py-2 text-right tabular-nums">
                          {value !== 0 ? formatCurrency(value, currency) : "-"}
                        </td>
                      )
                    })}
                    <td className="privacy-sensitive bg-muted/30 px-4 py-2 text-right font-semibold tabular-nums">
                      {formatCurrency(yearTotal, currency)}
                    </td>
                  </tr>
                )
              })}
              <tr className="border-b-2 border-border bg-muted/40 font-bold">
                <td className="sticky left-0 z-10 bg-muted/40 px-4 py-2">TOTAL TRANSFERENCIAS</td>
                {months.map((month) => {
                  const total = month.totals.transfers[currency]
                  return (
                    <td key={month.month} className="privacy-sensitive px-4 py-2 text-right text-transfer tabular-nums">
                      {formatCurrency(total, currency)}
                    </td>
                  )
                })}
                <td className="privacy-sensitive px-4 py-2 text-right text-transfer tabular-nums">
                  {formatCurrency(
                    months.reduce((sum, month) => sum + month.totals.transfers[currency], 0),
                    currency,
                  )}
                </td>
              </tr>
              <tr className="border-b border-border bg-muted/20 font-medium">
                <td className="sticky left-0 z-10 bg-muted/20 px-4 py-2">TRANSF. QUE IMPACTAN BALANCE</td>
                {months.map((month) => {
                  const total = month.totals.deductingTransfers[currency]
                  return (
                    <td key={month.month} className="privacy-sensitive px-4 py-2 text-right text-transfer tabular-nums">
                      {formatCurrency(total, currency)}
                    </td>
                  )
                })}
                <td className="privacy-sensitive px-4 py-2 text-right text-transfer tabular-nums">
                  {formatCurrency(
                    months.reduce((sum, month) => sum + month.totals.deductingTransfers[currency], 0),
                    currency,
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
