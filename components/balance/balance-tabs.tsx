"use client"

import Link from "next/link"
import { cn } from "@/lib/utils"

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
