"use client"

import Link from "next/link"
import { cn, getAccountTypeBadgeStyle } from "@/lib/utils"
import type { Account } from "@/lib/types"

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
