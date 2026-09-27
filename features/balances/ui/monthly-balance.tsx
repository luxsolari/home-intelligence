"use client"

import { useState } from "react"
import Link from "next/link"
import { Card } from "@/components/ui/display"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { MonthlyBalance } from "@/features/balances/actions"
import { computeRunningBalances, type CurrencyBalance } from "@/lib/account-balance-utils"
import type { Account, Category } from "@/lib/types"
import { cn, getAccountTypeBadgeStyle } from "@/lib/utils"

// Household monthly results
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

// Per-account monthly breakdown
const MONTH_LABELS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]

interface AccountMonthlyBreakdownProps {
  year: number
  accounts: Account[]
  // accountId → YYYY-MM → net amount
  monthlyNets: Record<string, Record<string, number>>
}

function formatAmount(value: number, currency: string) {
  const symbol = currency === "USD" ? "US$" : "$"
  if (value === 0) return <span className="text-muted-foreground/40">—</span>
  const formatted = Math.abs(value).toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })
  return (
    <span className={cn("font-mono tabular-nums", value > 0 ? "text-income" : "text-expense")}>
      {value > 0 ? "+" : "-"}{symbol}{formatted}
    </span>
  )
}

export function AccountMonthlyBreakdown({ year, accounts, monthlyNets }: AccountMonthlyBreakdownProps) {
  // Excluir legado (backfill histórico) y cuentas sin movimiento en el año
  const activeAccounts = accounts.filter((acc) => {
    if (acc.type === "legacy") return false
    const nets = monthlyNets[acc.id]
    return nets && Object.values(nets).some((v) => v !== 0)
  })

  if (activeAccounts.length === 0) return null

  const months = Array.from({ length: 12 }, (_, i) => {
    const m = String(i + 1).padStart(2, "0")
    return `${year}-${m}`
  })

  return (
    <div className="space-y-3">
      <h3 className="font-display text-base font-bold text-foreground">Movimiento neto por cuenta</h3>
      <div className="overflow-x-auto border border-border bg-card">
        <table className="w-full min-w-[700px] text-xs">
          <thead>
            <tr className="border-b-2 border-border bg-muted/40">
              <th className="sticky left-0 z-10 min-w-[160px] bg-muted px-3 py-2 text-left font-mono font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Cuenta
              </th>
              {MONTH_LABELS.map((label) => (
                <th key={label} className="min-w-[80px] px-2 py-2 text-right font-mono font-bold uppercase tracking-[0.1em] text-muted-foreground">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {activeAccounts.map((account) => {
              const nets = monthlyNets[account.id] ?? {}

              return (
                <tr key={account.id} className="hover:bg-muted/20 transition-colors">
                  <td className="sticky left-0 z-10 bg-card px-3 py-2">
                    <Link
                      href={`/cuentas/${account.id}`}
                      className="group flex items-center gap-2 hover:underline"
                    >
                      <span
                        className="inline-block h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: account.color }}
                      />
                      <span className={cn("privacy-sensitive font-medium truncate max-w-[120px]", getAccountTypeBadgeStyle(account.type).replace(/bg-\S+/g, "").replace(/text-\S+/g, "text-foreground"))}>
                        {account.name}
                      </span>
                      <span className="text-[10px] text-muted-foreground shrink-0">{account.currency}</span>
                    </Link>
                  </td>
                  {months.map((monthKey) => {
                    const net = nets[monthKey] ?? 0
                    return (
                      <td key={monthKey} className="px-2 py-2 text-right">
                        <span className="privacy-sensitive">
                          {formatAmount(net, account.currency)}
                        </span>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
          {activeAccounts.length > 1 && (
            <tfoot>
              <tr className="border-t bg-muted/20 font-medium">
                <td className="sticky left-0 z-10 bg-muted/20 px-3 py-2 text-muted-foreground backdrop-blur-sm text-xs">
                  Total ARS
                </td>
                {months.map((monthKey) => {
                  const arsTotal = activeAccounts
                    .filter((a) => a.currency === "ARS")
                    .reduce((s, a) => s + (monthlyNets[a.id]?.[monthKey] ?? 0), 0)
                  return (
                    <td key={monthKey} className="px-2 py-2 text-right">
                      <span className="privacy-sensitive">
                        {formatAmount(arsTotal, "ARS")}
                      </span>
                    </td>
                  )
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Movimiento neto = ingresos − gastos ± transferencias. Cuentas sin movimiento en el año están ocultas.{" "}
        <Link href="/cuentas" className="underline hover:text-foreground">Ver todas las cuentas →</Link>
      </p>
    </div>
  )
}
