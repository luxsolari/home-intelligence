"use client"

import { computeProjectedKpis } from "@/lib/projected-kpi-utils"
import type { Account, Transaction } from "@/lib/types"

interface ProjectedKpiCardsProps {
  transactions: Transaction[]
  accounts?: Account[]
}

function formatARS(value: number) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value)
}

export function ProjectedKpiCards({ transactions, accounts = [] }: ProjectedKpiCardsProps) {
  const { totalExpenses, totalIncome, balance, unconfirmedCount } = computeProjectedKpis(transactions, accounts)

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div className="rounded-lg border border-border bg-card p-4">
        <p className="text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">
          Gastos proyectados
        </p>
        <p className="mt-1 font-mono text-xl font-bold text-expense privacy-sensitive">
          {formatARS(totalExpenses)}
        </p>
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <p className="text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">
          Ingresos proyectados
        </p>
        <p className="mt-1 font-mono text-xl font-bold text-income privacy-sensitive">
          {formatARS(totalIncome)}
        </p>
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <p className="text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">
          Balance proyectado
        </p>
        <p
          className={`mt-1 font-mono text-xl font-bold privacy-sensitive ${
            balance >= 0 ? "text-income" : "text-expense"
          }`}
        >
          {balance >= 0 ? "+" : ""}
          {formatARS(balance)}
        </p>
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <p className="text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">
          Sin confirmar
        </p>
        <p className="mt-1 font-mono text-xl font-bold text-violet-500">{unconfirmedCount}</p>
        <p className="mt-0.5 text-[0.62rem] text-muted-foreground">
          de {transactions.length} proyecciones
        </p>
      </div>
    </div>
  )
}
