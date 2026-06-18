"use client"

import Link from "next/link"
import { cn } from "@/lib/utils"

interface BalanceTabsProps {
  activeTab: "mensual" | "anual"
  year: number
}

export function BalanceTabs({ activeTab, year }: BalanceTabsProps) {
  return (
    <div className="flex gap-1 rounded-lg border border-border bg-muted/40 p-1 w-fit">
      <Link
        href={`/balances?tab=mensual&year=${year}`}
        className={cn(
          "rounded-md px-4 py-1.5 text-sm font-medium transition-colors",
          activeTab === "mensual"
            ? "bg-card text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        Mensual
      </Link>
      <Link
        href={`/balances?tab=anual`}
        className={cn(
          "rounded-md px-4 py-1.5 text-sm font-medium transition-colors",
          activeTab === "anual"
            ? "bg-card text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        Anual
      </Link>
    </div>
  )
}
