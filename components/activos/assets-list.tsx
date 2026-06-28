"use client"

import type { CSSProperties } from "react"
import { useState, useEffect } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { TrendingUp, LayoutList, LayoutGrid, MoreHorizontal, Edit, Trash2, Layers, Tags, ExternalLink, Pencil, Plus, Power, PowerOff } from "lucide-react"
import { deleteAsset } from "@/lib/actions/assets"
import { deleteAccount, updateAccount } from "@/lib/actions/accounts"
import { logClientError } from "@/lib/server-error-utils"
import type { Asset, Account, CryptoPrice, ExchangeRate } from "@/lib/types"
import { AssetForm, ASSET_TYPE_LABELS } from "./asset-form"
import { AssetsCompactRow } from "./assets-compact-row"
import { AssetDetailsModal } from "./asset-details-modal"
import { PortfolioForm } from "./portfolio-form"
import { PortfolioCard } from "./portfolio-card"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import Link from "next/link"
import { cn, getUserBadgeStyle, getAssetTypeBadgeStyle } from "@/lib/utils"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"
import { calculatePortfolioCashSummary } from "@/lib/portfolio-utils"

const VIEW_MODE_KEY  = "assets_view_mode"
const GROUP_MODE_KEY = "assets_group_mode"
type ViewMode  = "compact" | "card"
type GroupMode = "type" | "account"

const TYPE_ORDER = ["crypto", "stocks", "savings", "other"] as const

interface Section {
  key: string | null
  label: string
  assets: Asset[]
  accountColor?: string
  account?: Account | null
  subtotalARS?: number
  subtotalUSD?: number
}

function buildSections(assets: Asset[]): Section[] {
  const grouped = new Map<string | null, Asset[]>()
  for (const asset of assets) {
    const key = asset.asset_type ?? null
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(asset)
  }
  return [
    ...TYPE_ORDER
      .filter((t) => grouped.has(t))
      .map((t) => ({ key: t as string, label: ASSET_TYPE_LABELS[t], assets: grouped.get(t)! })),
    ...(grouped.has(null) ? [{ key: null, label: "Sin tipo", assets: grouped.get(null)! }] : []),
  ]
}

function calcSubtotals(assets: Asset[]) {
  return assets.reduce(
    (acc, a) => ({ ars: acc.ars + a.amount_ars, usd: acc.usd + a.amount_usd }),
    { ars: 0, usd: 0 },
  )
}

function buildAccountSections(assets: Asset[], investmentAccounts: Account[]): Section[] {
  const accountMap = new Map(investmentAccounts.map((a) => [a.id, a]))
  const grouped = new Map<string | null, Asset[]>()
  for (const asset of assets) {
    const key = asset.account_id ?? null
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(asset)
  }
  const sections: Section[] = []
  for (const acc of investmentAccounts) {
    const list = grouped.get(acc.id) ?? []
    const { ars, usd } = calcSubtotals(list)
    sections.push({
      key: acc.id,
      label: acc.name,
      assets: list,
      accountColor: acc.color,
      account: acc,
      subtotalARS: ars,
      subtotalUSD: usd,
    })
  }
  if (grouped.has(null)) {
    const list = grouped.get(null)!
    const { ars, usd } = calcSubtotals(list)
    sections.push({ key: null, label: "Sin cartera asignada", assets: list, subtotalARS: ars, subtotalUSD: usd })
  }
  for (const [key, list] of grouped.entries()) {
    if (key !== null && !accountMap.has(key)) {
      const { ars, usd } = calcSubtotals(list)
      sections.push({ key, label: "Cartera desconocida", assets: list, subtotalARS: ars, subtotalUSD: usd })
    }
  }
  return sections
}

interface AssetsListProps {
  assets: Asset[]
  isAdmin?: boolean
  investmentAccounts?: Account[]
  accountBalances?: Record<string, number>
  cryptoPrices?: CryptoPrice[]
  exchangeRates?: ExchangeRate[]
}

export function AssetsList({ assets, investmentAccounts = [], accountBalances = {}, cryptoPrices = [], exchangeRates = [] }: AssetsListProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  const router = useRouter()
  const { toast } = useToast()
  const [viewMode, setViewMode] = useState<ViewMode>("compact")
  const [groupMode, setGroupMode] = useState<GroupMode>("account")
  const [detailAsset, setDetailAsset] = useState<Asset | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [cardDeleteId, setCardDeleteId] = useState<string | null>(null)
  const [portfolioToDelete, setPortfolioToDelete] = useState<Account | null>(null)
  const [closingPortfolioId, setClosingPortfolioId] = useState<string | null>(null)
  const [portfolioLifecycle, setPortfolioLifecycle] = useState<Account | null>(null)
  const arsPerUsd = exchangeRates.find((rate) => rate.rate_type === "usd_crypto")?.sell_rate
    ?? exchangeRates.find((rate) => rate.rate_type === "usd_crypto")?.buy_rate
    ?? exchangeRates.find((rate) => rate.rate_type === "usd_oficial")?.sell_rate
    ?? exchangeRates.find((rate) => rate.rate_type === "usd_oficial")?.buy_rate
    ?? 0

  useEffect(() => {
    const savedView = localStorage.getItem(VIEW_MODE_KEY) as ViewMode | null
    if (savedView === "compact" || savedView === "card") setViewMode(savedView)
    const savedGroup = localStorage.getItem(GROUP_MODE_KEY) as GroupMode | null
    if (savedGroup === "type" || savedGroup === "account") setGroupMode(savedGroup)
    else if (savedGroup === null) setGroupMode("account") // default on first visit
  }, [])

  const handleViewMode = (mode: ViewMode) => {
    setViewMode(mode)
    localStorage.setItem(VIEW_MODE_KEY, mode)
  }

  const handleGroupMode = (mode: GroupMode) => {
    setGroupMode(mode)
    localStorage.setItem(GROUP_MODE_KEY, mode)
  }

  const handleDelete = async (id: string) => {
    setDeletingId(id)
    try {
      const result = await deleteAsset(id)
      if (result.success && !result.pending) {
        router.refresh()
        toast({ title: "Activo eliminado", description: "El activo se eliminó correctamente" })
      } else if (result.pending) {
        toast({ title: "Solicitud enviada", description: "Tu pedido de eliminación fue enviado al administrador" })
      } else {
        toast({ title: "Error al eliminar activo", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error deleting asset:", error)
    } finally {
      setDeletingId(null)
    }
  }

  const handleTogglePortfolio = async (account: Account) => {
    setClosingPortfolioId(account.id)
    const nextActive = !account.is_active
    try {
      const result = await updateAccount(account.id, {
        name: account.name,
        type: "investment",
        currency: account.currency,
        initial_balance: Number(account.initial_balance),
        initial_balance_date: account.initial_balance_date,
        impacts_balance: account.impacts_balance,
        color: account.color,
        icon: account.icon,
        is_active: nextActive,
        notes: account.notes,
      })
      if (result.success) {
        router.refresh()
        const isPending = "pending" in result && result.pending
        toast({
          title: isPending
            ? "Solicitud enviada"
            : nextActive ? "Cartera reabierta" : "Cartera cerrada",
          description: isPending
            ? "El cambio quedó pendiente de aprobación"
            : nextActive
              ? "La cartera vuelve a aceptar transferencias y activos"
              : "La cartera conserva su historial, pero no acepta nuevos movimientos",
        })
      } else {
        toast({ title: "Error al actualizar cartera", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error closing portfolio:", error)
    } finally {
      setClosingPortfolioId(null)
      setPortfolioLifecycle(null)
    }
  }

  const handleDeletePortfolio = async (id: string) => {
    try {
      const result = await deleteAccount(id)
      if (result.success && !result.pending) {
        router.refresh()
        toast({ title: "Cartera eliminada", description: "La cartera se eliminó correctamente" })
      } else if (result.pending) {
        router.refresh()
        toast({ title: "Solicitud enviada", description: "Tu pedido de eliminación fue enviado al administrador" })
      } else {
        toast({ title: "Error al eliminar cartera", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error deleting portfolio:", error)
    } finally {
      setPortfolioToDelete(null)
    }
  }

  if (assets.length === 0 && investmentAccounts.length === 0) {
    return (
      <Card className="p-12 text-center">
        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <TrendingUp className="h-12 w-12 opacity-20" />
          <p className="text-lg">No hay activos registrados</p>
          <p className="text-sm">Comienza agregando tu primer activo</p>
        </div>
      </Card>
    )
  }

  const sections = groupMode === "account" && investmentAccounts.length > 0
    ? buildAccountSections(assets, investmentAccounts)
    : buildSections(assets)

  const renderSectionHeader = (section: Section) => (
    <div className="mb-3 flex items-center justify-between gap-2 flex-wrap">
      <h4 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        {section.accountColor && (
          <span className="inline-block h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: section.accountColor }} />
        )}
        {section.label}{" "}
        <span className="text-xs font-normal">({section.assets.length})</span>
        {section.account && !section.account.impacts_balance && (
          <span className="text-[10px] font-normal text-muted-foreground border rounded px-1 py-0.5">excluida del balance</span>
        )}
      </h4>
      <div className="flex items-center gap-3 flex-wrap">
        {/* Subtotales de cartera */}
        {groupMode === "account" && ((section.subtotalARS ?? 0) > 0 || (section.subtotalUSD ?? 0) > 0) && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {(section.subtotalARS ?? 0) > 0 && (
              <span className="privacy-sensitive font-mono">
                ${(section.subtotalARS!).toLocaleString("es-AR", { minimumFractionDigits: 0 })} ARS
              </span>
            )}
            {(section.subtotalARS ?? 0) > 0 && (section.subtotalUSD ?? 0) > 0 && (
              <span className="opacity-40">·</span>
            )}
            {(section.subtotalUSD ?? 0) > 0 && (
              <span className="privacy-sensitive font-mono">
                US${(section.subtotalUSD!).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
              </span>
            )}
          </div>
        )}
        {/* Acciones de cartera */}
        {groupMode === "account" && section.account && (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-6 w-6" title="Ver movimientos" asChild>
              <Link href={`/cuentas/${section.account.id}`}>
                <ExternalLink className="h-3 w-3" />
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-6 w-6" title="Gestionar cartera">
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <PortfolioForm
                  account={section.account}
                  trigger={
                    <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                      <Pencil className="mr-2 h-3.5 w-3.5" />
                      Editar cartera
                    </DropdownMenuItem>
                  }
                />
                <DropdownMenuItem asChild>
                  <Link href={`/cuentas/${section.account.id}`}>
                    <ExternalLink className="mr-2 h-3.5 w-3.5" />
                    Ver movimientos
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={closingPortfolioId === section.account.id}
                  onSelect={() => setPortfolioLifecycle(section.account!)}
                >
                  {section.account.is_active
                    ? <PowerOff className="mr-2 h-3.5 w-3.5" />
                    : <Power className="mr-2 h-3.5 w-3.5" />}
                  {section.account.is_active ? "Cerrar cartera" : "Reabrir cartera"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => setPortfolioToDelete(section.account!)}
                >
                  <Trash2 className="mr-2 h-3.5 w-3.5" />
                  Eliminar cartera
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
    </div>
  )

  const renderCompactSection = (section: Section) => {
    const summary = section.account
      ? calculatePortfolioCashSummary(section.account, section.assets, arsPerUsd)
      : null
    const cashBalance = summary ? summary.cashNative + summary.cashArsInNative : null
    const currency = section.account?.currency ?? "ARS"
    return (
      <div key={section.key ?? "sin-tipo"}>
        {renderSectionHeader(section)}
        {cashBalance !== null && cashBalance > 0 && (
          <div className="mb-2 flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-sm">
            <div className="flex items-center gap-2 text-muted-foreground">
              <span>💵</span>
              <span>Efectivo disponible</span>
              <span className="hidden sm:inline text-xs">· no desplegado</span>
            </div>
            <span className="privacy-sensitive font-mono font-medium">
              {currency === "ARS"
                ? `$${cashBalance.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })} ARS`
                : `US$${cashBalance.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`}
            </span>
          </div>
        )}
        {section.assets.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[100px]">Tipo</TableHead>
                <TableHead>Nombre</TableHead>
                <TableHead className="hidden sm:table-cell">Plataforma</TableHead>
                <TableHead className="hidden md:table-cell">USD</TableHead>
                <TableHead className="hidden lg:table-cell">ARS</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {section.assets.map((asset) => (
                <AssetsCompactRow
                  key={asset.id}
                  asset={asset}
                  deletingId={deletingId}
                  onDelete={handleDelete}
                  onOpenDetail={setDetailAsset}
                  investmentAccounts={investmentAccounts}
                  cryptoPrices={cryptoPrices}
                  accountBalances={accountBalances}
                  exchangeRates={exchangeRates}
                />
              ))}
            </TableBody>
          </Table>
        ) : section.account ? (
          <div className="flex items-center justify-between rounded-md border border-dashed px-3 py-3 text-sm text-muted-foreground">
            <span>Sin activos desplegados</span>
            <AssetForm
              investmentAccounts={investmentAccounts}
              defaultAccountId={section.account.id}
              cryptoPrices={cryptoPrices}
              accountBalances={accountBalances}
              exchangeRates={exchangeRates}
              trigger={
                <Button variant="ghost" size="sm" className="h-7 text-xs">
                  <Plus className="mr-1 h-3 w-3" />
                  Agregar activo
                </Button>
              }
            />
          </div>
        ) : null}
      </div>
    )
  }

  const renderCardSection = (section: Section) => {
    const summary = section.account
      ? calculatePortfolioCashSummary(section.account, section.assets, arsPerUsd)
      : null
    const cashBalance = summary ? summary.cashNative + summary.cashArsInNative : null
    const currency = section.account?.currency ?? "ARS"
    return (
    <div key={section.key ?? "sin-tipo"}>
      {renderSectionHeader(section)}
      {cashBalance !== null && cashBalance > 0 && (
        <div className="mb-3 flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-sm">
          <div className="flex items-center gap-2 text-muted-foreground">
            <span>💵</span>
            <span>Efectivo disponible · no desplegado</span>
          </div>
          <span className="privacy-sensitive font-mono font-medium">
            {currency === "ARS"
              ? `$${cashBalance.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })} ARS`
              : `US$${cashBalance.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`}
          </span>
        </div>
      )}
      {section.assets.length > 0 ? (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {section.assets.map((asset) => (
          <Card
            key={asset.id}
            className="cursor-pointer p-4 transition-colors hover:bg-muted/30"
            onClick={() => setDetailAsset(asset)}
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between">
                <div className="min-w-0 flex-1">
                  <h4 className="privacy-sensitive truncate font-semibold">{asset.name}</h4>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {asset.asset_type && (
                      <Badge className={cn("text-[10px]", getAssetTypeBadgeStyle(asset.asset_type))}>
                        {ASSET_TYPE_LABELS[asset.asset_type] ?? asset.asset_type}
                      </Badge>
                    )}
                    {asset.creator && (
                      <Badge
                        variant="outline"
                        className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                        style={getUserBadgeStyle(asset.creator.avatar_color ?? undefined) as CSSProperties}
                      >
                        {asset.creator.full_name}
                      </Badge>
                    )}
                  </div>
                </div>
                <div onClick={(e) => e.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0">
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
                        onSelect={(e) => {
                          e.preventDefault()
                          setCardDeleteId(asset.id)
                        }}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Eliminar
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <div className="space-y-1 text-sm">
                {asset.ticker && asset.quantity != null && (
                  <div className="flex justify-between items-baseline">
                    <span className="text-xs font-semibold tracking-wider uppercase text-muted-foreground">{asset.ticker}</span>
                    <span className="privacy-sensitive font-mono text-base font-bold">
                      {asset.quantity.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 8 })}
                    </span>
                  </div>
                )}
                {asset.amount_usd > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">USD</span>
                    <span className="privacy-sensitive font-mono font-semibold">${asset.amount_usd.toFixed(2)}</span>
                  </div>
                )}
                {asset.amount_ars > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">ARS</span>
                    <span className="privacy-sensitive font-mono font-semibold">${asset.amount_ars.toLocaleString("es-AR")}</span>
                  </div>
                )}
                {asset.platform && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Plataforma</span>
                    <span className="privacy-sensitive">{asset.platform}</span>
                  </div>
                )}
              </div>

              {asset.notes && (
                <p className="privacy-sensitive line-clamp-2 text-xs text-muted-foreground">{asset.notes}</p>
              )}

              <div className="text-xs text-muted-foreground">
                Actualizado: {formatDateTimeInTZ(asset.last_updated, timezone, { timeFormat })}
              </div>
            </div>
          </Card>
        ))}
      </div>
      ) : section.account ? (
        <div className="flex items-center justify-between rounded-md border border-dashed px-3 py-3 text-sm text-muted-foreground">
          <span>Sin activos desplegados</span>
          <AssetForm
            investmentAccounts={investmentAccounts}
            defaultAccountId={section.account.id}
            cryptoPrices={cryptoPrices}
            accountBalances={accountBalances}
            exchangeRates={exchangeRates}
            trigger={
              <Button variant="ghost" size="sm" className="h-7 text-xs">
                <Plus className="mr-1 h-3 w-3" />
                Agregar activo
              </Button>
            }
          />
        </div>
      ) : null}
    </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-serif text-lg font-semibold">
          Activos (<span className="privacy-sensitive">{assets.length}</span>)
        </h3>
        <div className="flex items-center gap-1.5">
          {investmentAccounts.length > 0 && (
            <div className="flex items-center gap-1 rounded-md border p-0.5">
              <Button
                variant={groupMode === "type" ? "secondary" : "ghost"}
                size="icon"
                className="h-7 w-7"
                onClick={() => handleGroupMode("type")}
                aria-label="Agrupar por tipo"
                title="Agrupar por tipo"
              >
                <Tags className="h-4 w-4" />
              </Button>
              <Button
                variant={groupMode === "account" ? "secondary" : "ghost"}
                size="icon"
                className="h-7 w-7"
                onClick={() => handleGroupMode("account")}
                aria-label="Agrupar por cuenta"
                title="Agrupar por cuenta"
              >
                <Layers className="h-4 w-4" />
              </Button>
            </div>
          )}
          <div className="flex items-center gap-1 rounded-md border p-0.5">
            <Button
              variant={viewMode === "compact" ? "secondary" : "ghost"}
              size="icon"
              className="h-7 w-7"
              onClick={() => handleViewMode("compact")}
              aria-label="Vista compacta"
            >
              <LayoutList className="h-4 w-4" />
            </Button>
            <Button
              variant={viewMode === "card" ? "secondary" : "ghost"}
              size="icon"
              className="h-7 w-7"
              onClick={() => handleViewMode("card")}
              aria-label="Vista tarjetas"
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Portfolio strip */}
      {investmentAccounts.length > 0 && (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {investmentAccounts.map((account) => {
            const accountAssets = assets.filter((a) => a.account_id === account.id)
            const summary = calculatePortfolioCashSummary(account, accountAssets, arsPerUsd)

            return (
              <div
                key={account.id}
                className="flex-shrink-0 cursor-pointer"
                onClick={() => router.push(`/activos/${account.id}`)}
              >
                <PortfolioCard
                  account={account}
                  cashBalance={summary.cashNative}
                  cashArs={summary.cashArs}
                  arsPerUsd={arsPerUsd}
                  assets={accountAssets}
                  onToggleActive={() => setPortfolioLifecycle(account)}
                  onDelete={() => setPortfolioToDelete(account)}
                />
              </div>
            )
          })}
          <PortfolioForm
            trigger={
              <div className="flex min-w-[140px] flex-shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed p-3 text-muted-foreground opacity-60 hover:opacity-90 transition-opacity">
                <Plus className="h-5 w-5" />
                <span className="text-xs">Nueva cartera</span>
              </div>
            }
          />
        </div>
      )}

      <div className="space-y-8">
        {viewMode === "compact"
          ? sections.map(renderCompactSection)
          : sections.map(renderCardSection)}
      </div>

      <AssetDetailsModal
        asset={detailAsset}
        open={detailAsset !== null}
        onOpenChange={(open) => { if (!open) setDetailAsset(null) }}
      />

      <AlertDialog
        open={portfolioLifecycle !== null}
        onOpenChange={(open) => { if (!open) setPortfolioLifecycle(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {portfolioLifecycle?.is_active ? "¿Cerrar cartera?" : "¿Reabrir cartera?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {portfolioLifecycle?.is_active
                ? "La cartera conservará todo su historial, pero dejará de aceptar transferencias y nuevos activos. Podrás reabrirla más adelante."
                : "La cartera volverá a aceptar transferencias y nuevos activos."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => portfolioLifecycle && handleTogglePortfolio(portfolioLifecycle)}
            >
              {portfolioLifecycle?.is_active ? "Cerrar cartera" : "Reabrir cartera"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* AlertDialog confirmación para eliminar cartera */}
      <AlertDialog
        open={portfolioToDelete !== null}
        onOpenChange={(open) => { if (!open) setPortfolioToDelete(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar cartera?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará la cartera{" "}
              <strong>{portfolioToDelete?.name}</strong>. Los activos vinculados quedarán
              sin cartera asignada y la transacción de despliegue será eliminada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => portfolioToDelete && handleDeletePortfolio(portfolioToDelete.id)}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* AlertDialog para eliminar en vista tarjetas — fuera del DropdownMenu para evitar conflicto de portales Radix */}
      <AlertDialog
        open={cardDeleteId !== null}
        onOpenChange={(open) => { if (!open) setCardDeleteId(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar activo?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente{" "}
              <strong>{assets.find((a) => a.id === cardDeleteId)?.name}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (cardDeleteId) {
                handleDelete(cardDeleteId)
                setCardDeleteId(null)
              }
            }}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
