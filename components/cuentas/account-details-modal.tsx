"use client"

import type { CSSProperties } from "react"
import Link from "next/link"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ArrowRight } from "lucide-react"
import { cn, getUserBadgeStyle, getAccountTypeBadgeStyle } from "@/lib/utils"
import { formatDateTimeInTZ, formatDateOnlyCompactAR } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"
import { ACCOUNT_TYPE_LABELS } from "./account-form"
import type { Account } from "@/lib/types"

interface AccountDetailsModalProps {
  account: Account | null
  open: boolean
  onOpenChange: (open: boolean) => void
  balance?: number
  assetTotal?: { ars: number; usd: number }
}

export function AccountDetailsModal({ account, open, onOpenChange, balance, assetTotal }: AccountDetailsModalProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  if (!account) return null

  const isCreditCard = account.type === "credit_card"
  const isInvestment = account.type === "investment"
  const currencySymbol = account.currency === "USD" ? "US$" : "$"

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-privacy-scope max-w-lg" overlayClassName="bg-black/45 backdrop-blur-sm">
        <DialogHeader>
          <DialogTitle className="privacy-sensitive font-serif text-lg flex items-center gap-2">
            <span
              className="inline-block h-3 w-3 rounded-full shrink-0"
              style={{ backgroundColor: account.color }}
            />
            {account.name}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {/* Tipo + moneda + link a detalle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Badge className={cn("text-xs", getAccountTypeBadgeStyle(account.type))}>
                {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
              </Badge>
              <Badge variant="outline" className="text-xs">{account.currency}</Badge>
              {!account.is_active && (
                <Badge variant="secondary" className="text-xs">Inactiva</Badge>
              )}
              {!account.impacts_balance && (
                <Badge variant="secondary" className="text-xs">Excluida del balance</Badge>
              )}
            </div>
            <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" asChild>
              <Link href={`/cuentas/${account.id}`}>
                Ver movimientos <ArrowRight className="h-3 w-3" />
              </Link>
            </Button>
          </div>

          {/* Saldo — cuentas estándar */}
          {!isInvestment && balance !== undefined && (
            <div className="border-t pt-4">
              <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">
                {isCreditCard ? "Deuda actual" : "Saldo actual"}
              </p>
              <p className={cn(
                "privacy-sensitive font-mono text-2xl font-bold",
                isCreditCard && balance < 0 ? "text-destructive" : "",
              )}>
                {balance < 0 ? "-" : ""}{currencySymbol}{Math.abs(balance).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                <span className="ml-1 text-sm font-normal text-muted-foreground">{account.currency}</span>
              </p>
              {isCreditCard && balance < 0 && (
                <p className="mt-1 text-xs text-destructive">Monto pendiente de pago</p>
              )}
              {isCreditCard && balance > 0 && (
                <p className="mt-1 text-xs text-income">Crédito a favor</p>
              )}
            </div>
          )}

          {/* Valor de activos — cuentas de inversión (dual moneda) */}
          {isInvestment && (
            <div className="border-t pt-4">
              <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">Valor de activos</p>
              {(!assetTotal || (assetTotal.ars === 0 && assetTotal.usd === 0)) ? (
                <p className="text-sm text-muted-foreground">Sin activos vinculados.</p>
              ) : (
                <div className="space-y-2">
                  {(assetTotal?.ars ?? 0) > 0 && (
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-muted-foreground">ARS</span>
                      <p className="privacy-sensitive font-mono text-xl font-bold">
                        ${assetTotal!.ars.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                        <span className="ml-1 text-sm font-normal text-muted-foreground">ARS</span>
                      </p>
                    </div>
                  )}
                  {(assetTotal?.usd ?? 0) > 0 && (
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-muted-foreground">USD</span>
                      <p className="privacy-sensitive font-mono text-xl font-bold">
                        US${assetTotal!.usd.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                        <span className="ml-1 text-sm font-normal text-muted-foreground">USD</span>
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Saldo inicial */}
          <div className="border-t pt-4">
            <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Saldo inicial</p>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Monto</span>
                <span className="privacy-sensitive font-mono">
                  {currencySymbol}{Number(account.initial_balance).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Fecha</span>
                <span className="privacy-sensitive font-mono text-xs">
                  {formatDateOnlyCompactAR(account.initial_balance_date)}
                </span>
              </div>
            </div>
          </div>

          {account.notes && (
            <div className="border-t pt-4">
              <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Notas</p>
              <p className="privacy-sensitive text-sm text-muted-foreground">{account.notes}</p>
            </div>
          )}

          {/* Sistema */}
          <div className="border-t pt-4">
            <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">Información del Sistema</p>
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>Creada</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">
                    {formatDateTimeInTZ(account.created_at, timezone, { timeFormat })}
                  </span>
                  {account.creator && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(account.creator.avatar_color ?? undefined) as CSSProperties}
                    >
                      {account.creator.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span>Modificada</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">
                    {formatDateTimeInTZ(account.updated_at, timezone, { timeFormat })}
                  </span>
                  {account.updater && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(account.updater.avatar_color ?? undefined) as CSSProperties}
                    >
                      {account.updater.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="privacy-sensitive flex justify-between break-all font-mono text-[10px]">
                <span className="mr-2">ID</span>
                <span>{account.id}</span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
