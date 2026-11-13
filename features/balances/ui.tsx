"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Card } from "@/components/ui/display"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/collections"
import type { AnnualBalance, MonthlyBalance } from "@/features/balances/types"
import type { CurrencyBalance } from "@/lib/money-utils"
import type { MonthlyClosing } from "@/lib/balance-page"
import type { Account, Category } from "@/lib/types"
import { ACCOUNT_TYPE_BADGE_CLASS, cn } from "@/lib/utils"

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
                <th className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))] px-6 py-4 text-left font-display text-base font-semibold">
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
                        {yearData.categoryPartial?.[category.id]?.[currency] ? `Parcial: ${formatCurrency(value, currency)}` : value !== 0 ? formatCurrency(value, currency) : "-"}
                      </td>
                    )
                  })}
                </tr>
              ))}
              <tr className="border-b-2 border-border bg-muted/40 font-bold">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_40%,var(--card))] px-6 py-3">TOTAL GASTOS</td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                      className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-expense"
                  >
                    {yearData.partial?.[currency] && "Parcial: "}{formatCurrency(yearData.totals.expenses[currency], currency)}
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
                        {yearData.categoryPartial?.[category.id]?.[currency] ? `Parcial: ${formatCurrency(value, currency)}` : value !== 0 ? formatCurrency(value, currency) : "-"}
                      </td>
                    )
                  })}
                </tr>
              ))}
              <tr className="border-b-2 border-border bg-muted/40 font-bold">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_40%,var(--card))] px-6 py-3">TOTAL INGRESOS</td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                    className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-foreground"
                  >
                    {yearData.partial?.[currency] && "Parcial: "}{formatCurrency(yearData.totals.income[currency], currency)}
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
                        {yearData.categoryPartial?.[category.id]?.[currency] ? `Parcial: ${formatCurrency(value, currency)}` : value !== 0 ? formatCurrency(value, currency) : "-"}
                      </td>
                    )
                  })}
                </tr>
              ))}
              <tr className="border-b-2 border-border bg-muted/30 font-bold">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_30%,var(--card))] px-6 py-3">
                  TOTAL TRANSFERENCIAS
                </td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                    className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-foreground"
                  >
                    {yearData.partial?.[currency] && "Parcial: "}{formatCurrency(yearData.totals.transfers[currency], currency)}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-border bg-muted/15">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_15%,var(--card))] px-6 py-3 font-medium">
                  AJUSTES DE SALDO Y PERÍMETRO
                </td>
                {sortedYears.map((yearData) => (
                  <td
                    key={yearData.year}
                    className="privacy-sensitive px-6 py-3 text-right font-mono tabular-nums text-muted-foreground"
                  >
                    {yearData.partial?.[currency] && "Parcial: "}{formatCurrency(yearData.totals.deductingTransfers[currency], currency)}
                  </td>
                ))}
              </tr>

              {/* BALANCE Section */}
              <tr className="bg-muted/50">
                <td colSpan={sortedYears.length + 1} className="h-4" />
              </tr>
              <tr className="border-y-2 border-border bg-muted/50 font-bold">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))] px-6 py-4 font-display text-base">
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
                      {yearData.partial?.[currency] && "Parcial: "}{formatCurrency(balanceValue, currency)}
                    </td>
                  )
                })}
              </tr>

              {/* Balance Used Percentage */}
              <tr className="border-b border-border bg-muted/30">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_30%,var(--card))] px-6 py-3 font-medium">% Balance Utilizado</td>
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
                      {yearData.partial?.ars ? "No disponible" : `${percent.toFixed(2)}%`}
                    </td>
                  )
                })}
              </tr>

              {/* Balance Remaining Percentage */}
              <tr className="border-b border-border bg-muted/30">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_30%,var(--card))] px-6 py-3 font-medium">% Balance Restante</td>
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
                      {yearData.partial?.ars ? "No disponible" : `${percent.toFixed(2)}%`}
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

// Household monthly results
interface MonthlyBalanceTableProps {
  months: MonthlyBalance[]
  categories: Category[]
  year: number
  carryInBalance?: CurrencyBalance
  monthlyClosings?: Record<string, MonthlyClosing>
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

export function MonthlyBalanceTable({ months, categories, year, monthlyClosings }: MonthlyBalanceTableProps) {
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

  const closingText = (closing: MonthlyClosing | undefined) => {
    if (!closing || closing.future) return "No disponible"
    return `${closing.partial[currency] ? "Parcial: " : ""}${formatCurrency(closing.balance[currency], currency)}`
  }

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
                <th className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))] px-4 py-3 text-left font-display font-semibold">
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
              {/* Monthly balance row */}
              <tr className="border-b-4 border-border bg-muted/50 font-bold">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))] px-4 py-3 font-display uppercase">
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
                      {month.partial?.[currency] && "Parcial: "}{formatCurrency(balance, currency)}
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
                        {months.some((month) => month.partial?.[currency]) && "Parcial: "}{formatCurrency(totalBalance, currency)}
                      </span>
                    )
                  })()}
                </td>
              </tr>

              {/* SALDO ARRASTRADO */}
              <tr className="border-b border-border/40 bg-muted/20 text-sm">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_20%,var(--card))] px-4 py-2 font-display text-xs uppercase tracking-wide text-muted-foreground">
                  Saldo arrastrado
                </td>
                {months.map((month) => (
                  <td key={month.month} className="privacy-sensitive px-4 py-2 text-right font-mono text-xs tabular-nums">
                    {closingText(monthlyClosings?.[month.month])}
                  </td>
                ))}
                <td className="privacy-sensitive px-4 py-2 text-right font-mono text-xs tabular-nums">
                  {closingText(monthlyClosings?.[months[months.length - 1]?.month])}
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
                          {month.categoryPartial?.[category.id]?.[currency] ? `Parcial: ${formatCurrency(value, currency)}` : value !== 0 ? formatCurrency(value, currency) : "-"}
                        </td>
                      )
                    })}
                    <td className="privacy-sensitive bg-muted/30 px-4 py-2 text-right font-semibold tabular-nums">
                      {months.some((month) => month.categoryPartial?.[category.id]?.[currency]) && "Parcial: "}{formatCurrency(yearTotal, currency)}
                    </td>
                  </tr>
                )
              })}
              <tr className="border-b-2 border-border bg-muted/40 font-bold">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_40%,var(--card))] px-4 py-2">TOTAL GASTOS</td>
                {months.map((month) => {
                  const total = month.totals.expenses[currency]
                  return (
                    <td key={month.month} className="privacy-sensitive px-4 py-2 text-right text-expense tabular-nums">
                      {month.partial?.[currency] && "Parcial: "}{formatCurrency(total, currency)}
                    </td>
                  )
                })}
                <td className="privacy-sensitive px-4 py-2 text-right text-expense tabular-nums">
                  {months.some((month) => month.partial?.[currency]) && "Parcial: "}{formatCurrency(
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
                          {month.categoryPartial?.[category.id]?.[currency] ? `Parcial: ${formatCurrency(value, currency)}` : value !== 0 ? formatCurrency(value, currency) : "-"}
                        </td>
                      )
                    })}
                    <td className="privacy-sensitive bg-muted/30 px-4 py-2 text-right font-semibold tabular-nums">
                      {months.some((month) => month.categoryPartial?.[category.id]?.[currency]) && "Parcial: "}{formatCurrency(yearTotal, currency)}
                    </td>
                  </tr>
                )
              })}
              <tr className="border-b-2 border-border bg-muted/40 font-bold">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_40%,var(--card))] px-4 py-2">TOTAL INGRESOS</td>
                {months.map((month) => {
                  const total = month.totals.income[currency]
                  return (
                    <td key={month.month} className="privacy-sensitive px-4 py-2 text-right text-income tabular-nums">
                      {month.partial?.[currency] && "Parcial: "}{formatCurrency(total, currency)}
                    </td>
                  )
                })}
                <td className="privacy-sensitive px-4 py-2 text-right text-income tabular-nums">
                  {months.some((month) => month.partial?.[currency]) && "Parcial: "}{formatCurrency(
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
                          {month.categoryPartial?.[category.id]?.[currency] ? `Parcial: ${formatCurrency(value, currency)}` : value !== 0 ? formatCurrency(value, currency) : "-"}
                        </td>
                      )
                    })}
                    <td className="privacy-sensitive bg-muted/30 px-4 py-2 text-right font-semibold tabular-nums">
                      {months.some((month) => month.categoryPartial?.[category.id]?.[currency]) && "Parcial: "}{formatCurrency(yearTotal, currency)}
                    </td>
                  </tr>
                )
              })}
              <tr className="border-b-2 border-border bg-muted/40 font-bold">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_40%,var(--card))] px-4 py-2">TOTAL TRANSFERENCIAS</td>
                {months.map((month) => {
                  const total = month.totals.transfers[currency]
                  return (
                    <td key={month.month} className="privacy-sensitive px-4 py-2 text-right text-transfer tabular-nums">
                      {month.partial?.[currency] && "Parcial: "}{formatCurrency(total, currency)}
                    </td>
                  )
                })}
                <td className="privacy-sensitive px-4 py-2 text-right text-transfer tabular-nums">
                  {months.some((month) => month.partial?.[currency]) && "Parcial: "}{formatCurrency(
                    months.reduce((sum, month) => sum + month.totals.transfers[currency], 0),
                    currency,
                  )}
                </td>
              </tr>
              <tr className="border-b border-border bg-muted/20 font-medium">
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_20%,var(--card))] px-4 py-2">AJUSTES DE SALDO Y PERÍMETRO</td>
                {months.map((month) => {
                  const total = month.totals.deductingTransfers[currency]
                  return (
                    <td key={month.month} className="privacy-sensitive px-4 py-2 text-right text-transfer tabular-nums">
                      {month.partial?.[currency] && "Parcial: "}{formatCurrency(total, currency)}
                    </td>
                  )
                })}
                <td className="privacy-sensitive px-4 py-2 text-right text-transfer tabular-nums">
                  {months.some((month) => month.partial?.[currency]) && "Parcial: "}{formatCurrency(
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
  // Exclude accounts without movement in the selected year.
  const activeAccounts = accounts.filter((acc) => {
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
                      <span className={cn("privacy-sensitive font-medium truncate max-w-[120px]", ACCOUNT_TYPE_BADGE_CLASS.replace(/bg-\S+/g, "").replace(/text-\S+/g, "text-foreground"))}>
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
                <td className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_20%,var(--card))] px-3 py-2 text-muted-foreground text-xs">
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
        Movimiento neto = ingresos − gastos ± transferencias y pagos a tarjetas. Cuentas sin movimiento en el año están ocultas.{" "}
        <Link href="/cuentas" className="underline hover:text-foreground">Ver todas las cuentas →</Link>
      </p>
    </div>
  )
}
