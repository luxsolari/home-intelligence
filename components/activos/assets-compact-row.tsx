"use client"

import type { CSSProperties } from "react"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { TableCell, TableRow } from "@/components/ui/table"
import { cn, getUserBadgeStyle, getAssetTypeBadgeStyle } from "@/lib/utils"
import { MoreHorizontal, Edit, Trash2 } from "lucide-react"
import { AssetForm, ASSET_TYPE_LABELS } from "./asset-form"
import type { Asset, Account, CryptoPrice, ExchangeRate } from "@/lib/types"

interface AssetsCompactRowProps {
  asset: Asset
  deletingId: string | null
  onDelete: (id: string) => void
  onOpenDetail: (asset: Asset) => void
  investmentAccounts?: Account[]
  cryptoPrices?: CryptoPrice[]
  accountBalances?: Record<string, number>
  exchangeRates?: ExchangeRate[]
}

export function AssetsCompactRow({ asset, deletingId, onDelete, onOpenDetail, investmentAccounts = [], cryptoPrices = [], accountBalances = {}, exchangeRates = [] }: AssetsCompactRowProps) {
  const [deleteOpen, setDeleteOpen] = useState(false)

  return (
    <>
      {/* AlertDialog rendered outside DropdownMenu to avoid Radix nesting issue */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar activo?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente{" "}
              <strong>{asset.name}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => onDelete(asset.id)}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TableRow
        className="cursor-pointer hover:bg-muted/50"
        onClick={() => onOpenDetail(asset)}
      >
        <TableCell className="w-[100px]">
          {asset.asset_type ? (
            <Badge className={cn("text-[10px]", getAssetTypeBadgeStyle(asset.asset_type))}>
              {ASSET_TYPE_LABELS[asset.asset_type] ?? asset.asset_type}
            </Badge>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </TableCell>

        <TableCell className="font-medium truncate max-w-[200px]">
          <div className="min-w-0">
            <span className="privacy-sensitive block truncate font-medium leading-snug">{asset.name}</span>
            {asset.ticker && asset.quantity != null && (
              <span className="privacy-sensitive block font-mono text-xs text-muted-foreground">
                {asset.quantity.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 8 })} {asset.ticker}
              </span>
            )}
            {asset.creator && (
              <div className="mt-1">
                <Badge
                  variant="outline"
                  className="privacy-sensitive h-4 px-1 py-0 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                  style={getUserBadgeStyle(asset.creator.avatar_color ?? undefined) as CSSProperties}
                >
                  {asset.creator.full_name}
                </Badge>
              </div>
            )}
          </div>
        </TableCell>

        <TableCell className="hidden sm:table-cell truncate max-w-[150px]">
          <span className="privacy-sensitive text-sm text-muted-foreground">{asset.platform || "—"}</span>
        </TableCell>

        <TableCell className="hidden md:table-cell">
          <span className={cn("font-mono text-sm", asset.amount_usd > 0 ? "privacy-sensitive font-medium" : "text-muted-foreground")}>
            {asset.amount_usd > 0 ? `$${asset.amount_usd.toFixed(2)}` : "—"}
          </span>
        </TableCell>

        <TableCell className="hidden lg:table-cell">
          <span className={cn("font-mono text-sm", asset.amount_ars > 0 ? "privacy-sensitive font-medium" : "text-muted-foreground")}>
            {asset.amount_ars > 0 ? `$${asset.amount_ars.toLocaleString("es-AR")}` : "—"}
          </span>
        </TableCell>

        <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <AssetForm
                asset={asset}
                investmentAccounts={investmentAccounts}
                cryptoPrices={cryptoPrices}
                accountBalances={accountBalances}
                exchangeRates={exchangeRates}
                trigger={
                  <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                    <Edit className="mr-2 h-4 w-4" />
                    Editar
                  </DropdownMenuItem>
                }
              />
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                disabled={deletingId === asset.id}
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Eliminar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>
      </TableRow>
    </>
  )
}
