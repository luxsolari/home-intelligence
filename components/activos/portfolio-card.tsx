"use client"

import type { CSSProperties } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Plus, ArrowUpRight, MoreHorizontal, Edit, Power, PowerOff, Trash2 } from "lucide-react"
import { PortfolioForm } from "./portfolio-form"
import { calculatePortfolioCashSummary } from "@/lib/portfolio-utils"
import { getUserBadgeStyle } from "@/lib/utils"
import type { Account, Asset } from "@/lib/types"

interface PortfolioCardProps {
  account: Account
  cashBalance: number
  cashArs?: number
  arsPerUsd?: number
  assets: Asset[]
  onAddAsset?: () => void
  onToggleActive?: () => void
  onDelete?: () => void
}

function formatAmount(value: number, currency: string) {
  if (currency === "ARS") {
    return `$${value.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })} ARS`
  }
  return `US$${value.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`
}

export function PortfolioCard({ account, cashArs = 0, arsPerUsd = 0, assets, onAddAsset, onToggleActive, onDelete }: PortfolioCardProps) {
  const summary = calculatePortfolioCashSummary(
    { ...account, cash_ars: cashArs },
    assets,
    arsPerUsd,
  )
  const deployed = summary.deployedNative
  const total = summary.totalNative
  const effectiveCash = summary.cashNative + summary.cashArsInNative
  const deployedPct = total > 0 ? Math.round((deployed / total) * 100) : 0
  const cashPct = 100 - deployedPct

  return (
    <Card className="flex min-w-[240px] flex-shrink-0 flex-col gap-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-full"
            style={{ backgroundColor: account.color }}
          />
          <span className="truncate text-xs font-semibold uppercase tracking-wide">
            {account.name}
          </span>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
          {onToggleActive && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              title={account.is_active ? "Cerrar cartera" : "Reabrir cartera"}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onToggleActive()
              }}
            >
              {account.is_active ? <PowerOff className="h-3 w-3" /> : <Power className="h-3 w-3" />}
            </Button>
          )}
          {onDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-destructive hover:text-destructive hover:bg-destructive/10"
              title="Eliminar cartera"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onDelete()
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={(e) => e.stopPropagation()}
              >
                <MoreHorizontal className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
              <PortfolioForm
                account={account}
                trigger={
                  <DropdownMenuItem onSelect={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                  }}>
                    <Edit className="mr-2 h-3.5 w-3.5" />
                    Editar cartera
                  </DropdownMenuItem>
                }
              />
              <DropdownMenuItem asChild onSelect={(e) => e.preventDefault()}>
                <Link href={`/cuentas/${account.id}`} onClick={(e) => e.stopPropagation()}>
                  <ArrowUpRight className="mr-2 h-3.5 w-3.5" />
                  Ver movimientos
                </Link>
              </DropdownMenuItem>
              {onAddAsset && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    onAddAsset()
                  }}>
                    <Plus className="mr-2 h-3.5 w-3.5" />
                    Agregar activo
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {account.creator && (
        <Badge
          variant="outline"
          className="privacy-sensitive w-fit h-4 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
          style={getUserBadgeStyle(account.creator.avatar_color ?? undefined) as CSSProperties}
        >
          {account.creator.full_name}
        </Badge>
      )}

      <div className="space-y-0.5">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
          Total valorizado en {account.currency}
        </p>
        <div className="privacy-sensitive font-mono text-lg font-semibold leading-tight">
          {formatAmount(total, account.currency)}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px]">
        <span className="text-muted-foreground">Total efectivo</span>
        <span className="privacy-sensitive text-right font-mono">
          {formatAmount(effectiveCash, account.currency)}
        </span>
        <span className="text-muted-foreground">Efectivo USD</span>
        <span className="privacy-sensitive text-right font-mono">
          {account.currency === "USD" ? formatAmount(summary.cashNative, "USD") : "—"}
        </span>
        {account.currency === "USD" ? (
          <>
            <span className="text-muted-foreground">Efectivo ARS</span>
            <span className="privacy-sensitive text-right font-mono">
              {formatAmount(cashArs, "ARS")}
            </span>
          </>
        ) : (
          <>
            <span className="text-muted-foreground">Efectivo ARS</span>
            <span className="privacy-sensitive text-right font-mono">
              {formatAmount(summary.cashNative, "ARS")}
            </span>
          </>
        )}
        <span className="text-muted-foreground">Desplegado</span>
        <span className="privacy-sensitive text-right font-mono">
          {deployed > 0 ? formatAmount(deployed, account.currency) : "—"}
        </span>
      </div>

      {account.currency === "USD" && cashArs > 0 && (
        <p className="text-[10px] leading-tight text-muted-foreground">
          Total efectivo incluye ARS convertido a USD.
        </p>
      )}

      <div className="h-1 overflow-hidden rounded-full bg-border">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${deployedPct}%`, backgroundColor: account.color }}
        />
      </div>

      <div className="flex justify-between text-[10px] text-muted-foreground">
        <span>{cashPct}% efectivo</span>
        <span>
          {assets.length > 0
            ? `${assets.length} activo${assets.length !== 1 ? "s" : ""}`
            : "sin activos"}
        </span>
      </div>
    </Card>
  )
}
