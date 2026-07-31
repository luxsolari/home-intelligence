"use client"

import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { OwnerBadge } from "./owner-badge"
import { fmtArs, fmtSignedUsd, fmtUsd, pnl, pnlColor, toUsd } from "./constants"
import type { InvestmentAccountSummary } from "@/lib/types"

export function AccountCard({ summary, rate }: { summary: InvestmentAccountSummary; rate: number }) {
  const { account } = summary
  const cashUsd = toUsd(summary.cash_ars, summary.cash_usd, rate)
  const deployedUsd = toUsd(summary.cost_ars, summary.cost_usd, rate)
  const totalUsd = toUsd(summary.cash_ars + summary.value_ars, summary.cash_usd + summary.value_usd, rate)
  const cashPct = totalUsd > 0 ? Math.round((cashUsd / totalUsd) * 100) : 0
  const u = pnl(summary.value_ars, summary.value_usd, summary.cost_ars, summary.cost_usd, rate)
  const hasDeployed = summary.cost_ars + summary.cost_usd > 0

  return (
    <Link href={`/activos/${account.id}`}>
      <Card className="h-full cursor-pointer p-4 transition-colors hover:bg-muted/40">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: account.color }} />
            <span className="truncate text-sm font-semibold uppercase tracking-wide">{account.name}</span>
          </div>
          <div className="flex shrink-0 gap-1">
            {!account.is_active && (
              <Badge variant="outline" className="text-[9px]">cerrada</Badge>
            )}
            {!account.impacts_balance && (
              <Badge variant="secondary" className="text-[9px]">excluida del balance</Badge>
            )}
          </div>
        </div>

        {account.creator && (
          <div className="mt-2"><OwnerBadge creator={account.creator} /></div>
        )}

        <p className="mt-3 text-[10px] uppercase tracking-wide text-muted-foreground">Total valorizado en USD</p>
        <p className="privacy-sensitive font-mono text-xl font-bold">{fmtUsd(totalUsd)}</p>

        <div className="mt-3 space-y-1 text-xs">
          <div className="flex justify-between"><span className="text-muted-foreground">Efectivo USD</span><span className="privacy-sensitive font-mono">{fmtUsd(summary.cash_usd)}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Efectivo ARS</span><span className="privacy-sensitive font-mono">{fmtArs(summary.cash_ars)}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Desplegado</span><span className="privacy-sensitive font-mono">{fmtUsd(deployedUsd)}</span></div>
          {(summary.locked_ars !== 0 || summary.locked_usd !== 0) && (
            <div className="flex justify-between"><span className="text-muted-foreground">Bloqueado en inv. duales</span><span className="privacy-sensitive font-mono">{fmtUsd(toUsd(summary.locked_ars, summary.locked_usd, rate))}</span></div>
          )}
          {hasDeployed && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">P&L no realizada</span>
              <span className={cn("privacy-sensitive font-mono", pnlColor(u.abs))}>
                {fmtSignedUsd(u.abs)} ({u.pct >= 0 ? "+" : ""}{u.pct.toFixed(1)}%)
              </span>
            </div>
          )}
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary" style={{ width: `${cashPct}%` }} />
        </div>
        <div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground">
          <span>{cashPct}% efectivo</span>
          <span>{summary.asset_count} {summary.asset_count === 1 ? "activo" : "activos"}</span>
        </div>
      </Card>
    </Link>
  )
}
