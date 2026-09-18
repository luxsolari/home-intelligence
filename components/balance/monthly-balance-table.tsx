"use client"

import { useState } from "react"
import type { MonthlyBalance } from "@/lib/actions/balance"
import type { Category } from "@/lib/types"
import { Card } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { computeRunningBalances } from "@/lib/cumulative-balance-utils"
import type { CurrencyBalance } from "@/lib/cumulative-balance-utils"

interface MonthlyBalanceTableProps {
  months: MonthlyBalance[]
  categories: Category[]
  year: number
  carryInBalance?: CurrencyBalance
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

export function MonthlyBalanceTable({ months, categories, year, carryInBalance }: MonthlyBalanceTableProps) {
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

  const effectiveCarryIn = carryInBalance ?? { ars: 0, usd_oficial: 0, usd_crypto: 0 }

  const monthlyDeltas = months.map((month) => ({
    ars: month.totals.income.ars - month.totals.expenses.ars - month.totals.deductingTransfers.ars,
    usd_oficial: month.totals.income.usd_oficial - month.totals.expenses.usd_oficial - month.totals.deductingTransfers.usd_oficial,
    usd_crypto: month.totals.income.usd_crypto - month.totals.expenses.usd_crypto - month.totals.deductingTransfers.usd_crypto,
  }))

  const runningBalances = computeRunningBalances(effectiveCarryIn, monthlyDeltas)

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
                <th className="sticky left-0 z-10 bg-muted/50 px-4 py-3 text-left font-display font-semibold">
                  Año {year}
                </th>
                {months.map((month) => {
                  const monthNum = Number.parseInt(month.month.split("-")[1], 10)
                  return (
                    <th key={month.month} className="px-4 py-3 text-center font-display font-semibold">
                      {MONTH_NAMES[monthNum - 1]}
                    </th>
                  )
                })}
                <th className="px-4 py-3 text-center font-display font-semibold">Total Año</th>
              </tr>
            </thead>

            <tbody>
              {/* BALANCE DEL MES */}
              <tr className="border-b-4 border-border bg-muted/50 font-bold">
                <td className="sticky left-0 z-10 bg-muted/50 px-4 py-3 font-display uppercase">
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

              {/* SALDO ARRASTRADO */}
              <tr className="border-b border-border/40 bg-muted/20 text-sm">
                <td className="sticky left-0 z-10 bg-muted/20 px-4 py-2 font-display text-xs uppercase tracking-wide text-muted-foreground">
                  Saldo arrastrado
                </td>
                {runningBalances.map((rb, i) => {
                  const value = rb[currency]
                  const isPositive = value > 0
                  const isNegative = value < 0
                  const colorClass = isPositive ? "text-income" : isNegative ? "text-expense" : ""
                  return (
                    <td key={months[i].month} className={`privacy-sensitive px-4 py-2 text-right font-mono text-xs tabular-nums ${colorClass}`}>
                      {formatCurrency(value, currency)}
                    </td>
                  )
                })}
                <td className={`privacy-sensitive px-4 py-2 text-right font-mono text-xs tabular-nums ${
                  runningBalances.length > 0 && runningBalances[runningBalances.length - 1][currency] > 0
                    ? "text-income"
                    : runningBalances.length > 0 && runningBalances[runningBalances.length - 1][currency] < 0
                    ? "text-expense"
                    : ""
                }`}>
                  {runningBalances.length > 0
                    ? formatCurrency(runningBalances[runningBalances.length - 1][currency], currency)
                    : formatCurrency(effectiveCarryIn[currency], currency)}
                </td>
              </tr>

              {/* GASTOS */}
              <tr className="border-b border-border bg-muted/30">
                <td colSpan={14} className="px-4 py-2 font-display font-bold uppercase tracking-wide">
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
                <td colSpan={14} className="px-4 py-2 font-display font-bold uppercase tracking-wide">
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
                <td colSpan={14} className="px-4 py-2 font-display font-bold uppercase tracking-wide">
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
                <td className="sticky left-0 z-10 bg-muted/20 px-4 py-2">AJUSTES DE SALDO Y PERÍMETRO</td>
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
