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
import { TrendingUp, LayoutList, LayoutGrid, MoreHorizontal, Edit, Trash2, Layers, Tags } from "lucide-react"
import { deleteAsset } from "@/lib/actions/assets"
import { logClientError } from "@/lib/server-error-utils"
import type { Asset, Account } from "@/lib/types"
import { AssetForm, ASSET_TYPE_LABELS } from "./asset-form"
import { AssetsCompactRow } from "./assets-compact-row"
import { AssetDetailsModal } from "./asset-details-modal"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { cn, getUserBadgeStyle, getAssetTypeBadgeStyle } from "@/lib/utils"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"

const VIEW_MODE_KEY = "assets_view_mode"
const GROUP_MODE_KEY = "assets_group_mode"
type ViewMode = "compact" | "card"
type GroupMode = "type" | "account"

const TYPE_ORDER = ["crypto", "stocks", "savings", "other"] as const

interface Section {
  key: string | null
  label: string
  assets: Asset[]
  accountColor?: string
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
    if (grouped.has(acc.id)) {
      sections.push({ key: acc.id, label: acc.name, assets: grouped.get(acc.id)!, accountColor: acc.color })
    }
  }
  if (grouped.has(null)) {
    sections.push({ key: null, label: "Sin cuenta asignada", assets: grouped.get(null)! })
  }
  // Include any account_id that doesn't match a known account
  for (const [key, list] of grouped.entries()) {
    if (key !== null && !accountMap.has(key)) {
      sections.push({ key, label: "Cuenta desconocida", assets: list })
    }
  }
  return sections
}

interface AssetsListProps {
  assets: Asset[]
  isAdmin?: boolean
  investmentAccounts?: Account[]
}

export function AssetsList({ assets, investmentAccounts = [] }: AssetsListProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  const router = useRouter()
  const { toast } = useToast()
  const [viewMode, setViewMode] = useState<ViewMode>("compact")
  const [groupMode, setGroupMode] = useState<GroupMode>("type")
  const [detailAsset, setDetailAsset] = useState<Asset | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [cardDeleteId, setCardDeleteId] = useState<string | null>(null)

  useEffect(() => {
    const savedView = localStorage.getItem(VIEW_MODE_KEY) as ViewMode | null
    if (savedView === "compact" || savedView === "card") setViewMode(savedView)
    const savedGroup = localStorage.getItem(GROUP_MODE_KEY) as GroupMode | null
    if (savedGroup === "type" || savedGroup === "account") setGroupMode(savedGroup)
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

  if (assets.length === 0) {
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

  const renderCompactSection = (section: Section) => (
    <div key={section.key ?? "sin-tipo"}>
      <h4 className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
        {section.accountColor && (
          <span className="inline-block h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: section.accountColor }} />
        )}
        {section.label} ({section.assets.length})
      </h4>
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
            />
          ))}
        </TableBody>
      </Table>
    </div>
  )

  const renderCardSection = (section: Section) => (
    <div key={section.key ?? "sin-tipo"}>
      <h4 className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
        {section.accountColor && (
          <span className="inline-block h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: section.accountColor }} />
        )}
        {section.label} ({section.assets.length})
      </h4>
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
    </div>
  )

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
