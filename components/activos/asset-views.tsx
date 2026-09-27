"use client"

import { Badge } from "@/components/ui/display"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import type { Account, AssetView, Category } from "@/lib/types"
import { cn } from "@/lib/utils"
import { AssetActions } from "./asset-actions"
import { OwnerBadge } from "@/components/identity"
import { ASSET_TYPE_BADGE, ASSET_TYPE_LABELS, fmtArs, fmtSignedUsd, fmtUsd, pnl, pnlColor, toUsd } from "./constants"

interface AssetDetailModalProps {
  asset: AssetView | null
  rate: number
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AssetDetailModal({ asset, rate, open, onOpenChange }: AssetDetailModalProps) {
  if (!asset) return null
  const u = pnl(asset.current_value_ars, asset.current_value_usd, Number(asset.cost_basis_ars), Number(asset.cost_basis_usd), rate)
  const hasCost = Number(asset.cost_basis_ars) + Number(asset.cost_basis_usd) > 0

  const row = (label: string, value: string) => (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="privacy-sensitive font-mono">{value}</span>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-privacy-scope max-w-lg" overlayClassName="bg-black/45 backdrop-blur-sm">
        <DialogHeader>
          <DialogTitle className="privacy-sensitive font-display text-lg">{asset.name}</DialogTitle>
          <DialogDescription>Detalle de posición, valuación, costo base y rendimiento del activo.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={cn("text-xs", ASSET_TYPE_BADGE[asset.type])}>{ASSET_TYPE_LABELS[asset.type]}</Badge>
            {asset.ticker && <Badge variant="outline" className="text-xs font-mono">{asset.ticker}</Badge>}
            {asset.status === "closed" && <Badge variant="secondary" className="text-xs">Cerrada</Badge>}
            <OwnerBadge creator={asset.creator} />
          </div>

          <div className="border-t pt-4 space-y-1 text-sm">
            {asset.quantity != null && row("Cantidad", String(asset.quantity))}
            {row("Valor actual USD", fmtUsd(asset.current_value_usd))}
            {asset.current_value_ars > 0 && row("Valor actual ARS", fmtArs(asset.current_value_ars))}
          </div>

          <div className="border-t pt-4 space-y-1 text-sm">
            <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Costo base</p>
            {row("USD", fmtUsd(Number(asset.cost_basis_usd)))}
            {row("ARS", fmtArs(Number(asset.cost_basis_ars)))}
            {hasCost && asset.status === "open" && (
              <div className="flex justify-between pt-1">
                <span className="text-muted-foreground">P&L no realizada</span>
                <span className={cn("privacy-sensitive font-mono", pnlColor(u.abs))}>
                  {fmtSignedUsd(u.abs)} ({u.pct >= 0 ? "+" : ""}{u.pct.toFixed(1)}%)
                </span>
              </div>
            )}
          </div>

          {asset.cedear_ratio != null && (
            <div className="border-t pt-4 text-sm">{row("Ratio CEDEAR", String(asset.cedear_ratio))}</div>
          )}

          <div className="border-t pt-4 space-y-1 text-sm">
            {row("Apertura", formatDateOnlyCompactAR(asset.opened_at))}
            {asset.closed_at && row("Cierre", formatDateOnlyCompactAR(asset.closed_at))}
          </div>

          {asset.notes && (
            <div className="border-t pt-4">
              <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">Notas</p>
              <p className="privacy-sensitive text-sm text-muted-foreground">{asset.notes}</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

interface AssetsListProps {
  assets: AssetView[]
  accountNames: Record<string, string>
  investmentAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  currentUserId: string | null
  rate: number
  isAdmin: boolean
  isViewer: boolean
  canDeleteOwnedAssetsDirectly: boolean
  expenseCategories: Category[]
  incomeCategories: Category[]
  onSelect: (asset: AssetView) => void
}

export function AssetsList({
  assets,
  accountNames,
  investmentAccounts,
  investmentCashByAccount,
  currentUserId,
  rate,
  isAdmin,
  isViewer,
  canDeleteOwnedAssetsDirectly,
  expenseCategories,
  incomeCategories,
  onSelect,
}: AssetsListProps) {
  if (assets.length === 0) {
    return (
      <div className="border border-dashed p-8 text-center text-sm text-muted-foreground">
        No hay activos registrados todavía. Agregá tu primer activo con el botón “Nuevo Activo”.
      </div>
    )
  }

  const groups = new Map<string, AssetView[]>()
  for (const a of assets) {
    if (!groups.has(a.account_id)) groups.set(a.account_id, [])
    groups.get(a.account_id)!.push(a)
  }

  return (
    <div className="space-y-6">
      {[...groups.entries()].map(([accountId, items]) => {
        const subtotalUsd = items.reduce((s, a) => s + toUsd(a.current_value_ars, a.current_value_usd, rate), 0)
        return (
          <div key={accountId}>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-medium text-muted-foreground">
                {accountNames[accountId] ?? "Cartera"} ({items.length})
              </h4>
              <span className="privacy-sensitive font-mono text-xs text-muted-foreground">{fmtUsd(subtotalUsd)}</span>
            </div>
            <div className="overflow-x-auto border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Nombre</TableHead>
                    <TableHead className="text-right">USD</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">ARS</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((asset) => {
                    const valueArs = asset.current_value_ars > 0 ? asset.current_value_ars : asset.current_value_usd * rate
                    return (
                      <TableRow
                        key={asset.id}
                        className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelect(asset)}
                        onKeyDown={(event) => {
                          // Los diálogos de AssetActions se renderizan dentro de esta fila.
                          // Aunque Radix los portalea al <body>, los eventos de React siguen
                          // burbujeando por el árbol de componentes, no por el DOM: sin este
                          // guard, un espacio tipeado en cualquier input del diálogo abriría
                          // el detalle del activo y se comería la tecla.
                          if (event.target !== event.currentTarget) return
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault()
                            onSelect(asset)
                          }
                        }}
                      >
                        <TableCell>
                          <Badge className={cn("text-[10px]", ASSET_TYPE_BADGE[asset.type])}>{ASSET_TYPE_LABELS[asset.type]}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="privacy-sensitive font-medium">{asset.name}</span>
                            <OwnerBadge creator={asset.creator} className="hidden md:inline-flex" />
                          </div>
                          {asset.quantity != null && asset.ticker && (
                            <div className="privacy-sensitive font-mono text-xs text-muted-foreground">{asset.quantity} {asset.ticker}</div>
                          )}
                        </TableCell>
                        <TableCell className="privacy-sensitive text-right font-mono">{fmtUsd(asset.current_value_usd || toUsd(asset.current_value_ars, 0, rate))}</TableCell>
                        <TableCell className="privacy-sensitive hidden text-right font-mono sm:table-cell">{fmtArs(valueArs)}</TableCell>
                        <TableCell
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <AssetActions
                            asset={asset}
                            isViewer={isViewer}
                            canMutate={isAdmin || (currentUserId != null && asset.created_by === currentUserId)}
                            canDeleteDirectly={isAdmin || (
                              canDeleteOwnedAssetsDirectly
                              && currentUserId != null
                              && asset.created_by === currentUserId
                            )}
                            investmentAccounts={investmentAccounts}
                            accountCash={investmentCashByAccount[asset.account_id]}
                            expenseCategories={expenseCategories}
                            incomeCategories={incomeCategories}
                          />
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        )
      })}
    </div>
  )
}
