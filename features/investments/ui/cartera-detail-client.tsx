"use client"

import useSWR from "swr"
import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  ArrowRightLeft,
  Archive,
  RotateCcw,
  Pencil,
  Trash2,
  Loader2,
  CreditCard,
  Gift,
  Landmark,
  MoreHorizontal,
} from "lucide-react"
import { Card, Badge, OwnerBadge } from "@/components/ui/display"
import { Button, Input, Label } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/floating"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/dialog"
import { CryptoTrackingDialog } from "@/features/market/ui/crypto-tracking"
import { toast } from "@/lib/toast"
import { getInvestmentOperationHistory, deleteInvestmentAccount, setInvestmentAccountActive } from "@/features/investments/actions/portfolio"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { AssetsList, AssetDetailModal, AssetForm } from "./asset-ui"
import { DualInvestmentForm, DualInvestmentCard, DualInvestmentClosedRow } from "./dual-investment"
import { CarteraForm, ValuationChart } from "./overview"
import { CarteraCardDialog, CashFlowDialog, ConversionDialog, TransferBetweenDialog } from "./cash-operations"
import { HistoryCorrectionDialog } from "./history-correction-dialog"
import { isAssetLinkedCardMovement, filterInvestmentHistory, INVESTMENT_HISTORY_LABELS as HISTORY_LABELS, getActiveInvestmentOperationAccounts, type HistoryCorrectionAction } from "@/features/investments/rules"
import { cn } from "@/lib/utils"
import { RATE_LABELS, rateValue, fmtArs, fmtSignedUsd, fmtUsd, pnl, pnlColor, toUsd, type RateKey } from "./constants"
import type {
  Account,
  AssetView,
  Category,
  InvestmentAccountDetail,
  InvestmentHistoryEntry,
  ValuationSnapshotPoint,
} from "@/lib/types"

const RATE_STORAGE_KEY = "investments_display_rate"

interface Props {
  detail: InvestmentAccountDetail
  accounts: Account[]
  currentUserId: string | null
  isAdmin: boolean
  isViewer: boolean
  canDeleteOwnedAssetsDirectly: boolean
  canDeleteCarteraDirectly: boolean
  valuationHistory: ValuationSnapshotPoint[]
  expenseCategories: Category[]
  incomeCategories: Category[]
  transferCategories: Category[]
}

export function CarteraDetailClient({
  detail,
  accounts,
  currentUserId,
  isAdmin,
  isViewer,
  canDeleteOwnedAssetsDirectly,
  canDeleteCarteraDirectly,
  valuationHistory,
  expenseCategories,
  incomeCategories,
  transferCategories,
}: Props) {
  const router = useRouter()
  const [rateKey, setRateKey] = useState<RateKey>(() => {
    if (typeof window === "undefined") return "crypto"
    const saved = localStorage.getItem(RATE_STORAGE_KEY)
    return saved === "crypto" || saved === "oficial" || saved === "mep" ? saved : "crypto"
  })
  const [selected, setSelected] = useState<AssetView | null>(null)
  const [historyCorrection, setHistoryCorrection] = useState<{ entry: InvestmentHistoryEntry; action: HistoryCorrectionAction } | null>(null)
  const [historyEntry, setHistoryEntry] = useState<InvestmentHistoryEntry | null>(null)
  const [historyFilters, setHistoryFilters] = useState({ query: "", type: "", assetId: "", from: "", to: "" })
  const filteredHistory = useMemo(() => filterInvestmentHistory(detail.history, historyFilters), [detail.history, historyFilters])
  const historyAssets = useMemo(() => Array.from(new Map(detail.history.flatMap((entry) => [
    entry.asset_id ? [entry.asset_id, entry.asset_name ?? "Activo eliminado"] as const : null,
    entry.counter_asset_id ? [entry.counter_asset_id, entry.counter_asset_name ?? "Activo eliminado"] as const : null,
  ].filter((item) => item != null))).entries()), [detail.history])
  const { data: operationHistory, error: operationHistoryError, isLoading: operationHistoryLoading, mutate: reloadOperationHistory } = useSWR(
    historyEntry?.operation_id ? ["investment-operation", currentUserId, Object.keys(detail.cash_by_account).sort().join(","), historyEntry.operation_id, detail.summary.account.id] as const : null,
    ([, , , operationId, accountId]) => getInvestmentOperationHistory(operationId, accountId), { revalidateOnFocus: false },
  )
  const operationEntries = operationHistory?.success ? operationHistory.data ?? [] : detail.history.filter((entry) => entry.operation_id && entry.operation_id === historyEntry?.operation_id)
  const operationCash = operationEntries.filter((entry) => entry.account_id === detail.summary.account.id && !isAssetLinkedCardMovement(entry.type, entry.asset_id ?? null))
    .reduce((total, entry) => ({ ars: total.ars + entry.amount_ars, usd: total.usd + entry.amount_usd }), { ars: 0, usd: 0 })
  const operationUnits = (assetId: string) => operationEntries.reduce((total, entry) => total
    + (entry.asset_id === assetId ? entry.quantity_delta ?? 0 : 0)
    + (entry.counter_asset_id === assetId ? entry.counter_quantity_delta ?? 0 : 0), 0)
  const [deleting, setDeleting] = useState(false)
  const [statusLoading, setStatusLoading] = useState(false)


  async function handleSetActive(isActive: boolean) {
    setStatusLoading(true)
    try {
      const result = await setInvestmentAccountActive(detail.summary.account.id, isActive)
      if (result.success) {
        toast({
          title: isActive ? "Cartera reactivada" : "Cartera cerrada",
          description: isActive
            ? "La cartera vuelve a admitir movimientos."
            : "La cartera conserva su historial, pero no admitirá nuevos movimientos.",
        })
        router.refresh()
        return
      }
      toast({ title: "Error", description: result.error, variant: "destructive" })
    } finally {
      setStatusLoading(false)
    }
  }

  async function handleDeleteCartera() {
    setDeleting(true)
    try {
      const result = await deleteInvestmentAccount(detail.summary.account.id)
      if (result.success && result.pending) {
        toast({ title: "Solicitud enviada", description: "Pendiente de aprobación del administrador." })
        return
      }
      if (result.success) {
        toast({ title: "Cartera eliminada" })
        router.push("/activos")
        return
      }
      toast({ title: "Error", description: result.error, variant: "destructive" })
    } finally {
      setDeleting(false)
    }
  }

  const rate = rateValue(detail.rates, rateKey)
  const { summary } = detail
  const account = summary.account

  const investmentAccounts = useMemo(() => accounts.filter((a) => a.type === "investment"), [accounts])
  const activeInvestmentAccounts = useMemo(
    () => getActiveInvestmentOperationAccounts(investmentAccounts),
    [investmentAccounts],
  )
  const accountIsActive = account.is_active
  const canOperate = accountIsActive && activeInvestmentAccounts.some((a) => a.id === account.id)
  const counterpartyAccounts = useMemo(
    () => accounts.filter((a) => a.type !== "investment" && a.is_active),
    [accounts],
  )
  const accountNames = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, a.name])), [accounts])
  // The selector can switch portfolios; detail data includes all visible balances.
  const investmentCashByAccount = detail.cash_by_account

  const totalUsd = toUsd(summary.cash_ars + summary.value_ars, summary.cash_usd + summary.value_usd, rate)
  const unrealized = pnl(summary.value_ars, summary.value_usd, summary.cost_ars, summary.cost_usd, rate)
  const realizedAbs =
    toUsd(summary.realized_proceeds_ars, summary.realized_proceeds_usd, rate) -
    toUsd(summary.realized_cost_ars, summary.realized_cost_usd, rate)
  const hasDeployed = summary.cost_ars + summary.cost_usd > 0
  const hasRealized =
    summary.realized_proceeds_ars + summary.realized_proceeds_usd +
    summary.realized_cost_ars + summary.realized_cost_usd !== 0

  // Compute section indices after filtering so optional duals leave no gaps.
  const hasActiveDuals = detail.dual_investments.length > 0
  const sectionIndex = {
    resumen: "01",
    posiciones: "02",
    duales: "03",
    historial: hasActiveDuals ? "04" : "03",
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Cotización</span>
          <Select value={rateKey} onValueChange={(v) => { setRateKey(v as RateKey); localStorage.setItem(RATE_STORAGE_KEY, v) }}>
            <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(["crypto", "oficial", "mep"] as RateKey[]).map((k) => <SelectItem key={k} value={k}>{RATE_LABELS[k]}</SelectItem>)}
            </SelectContent>
          </Select>
          <CryptoTrackingDialog userId={currentUserId} />
        </div>
        {!isViewer && (
          <div className="flex flex-wrap gap-2">
            {canOperate && <AssetForm assets={detail.assets} accounts={activeInvestmentAccounts} investmentCashByAccount={investmentCashByAccount} defaultAccountId={account.id} rates={detail.rates} />}
            {canOperate && expenseCategories.length > 0 && (
              <CarteraCardDialog incomeCategories={incomeCategories} assets={detail.assets} rates={detail.rates} mode="expense" investmentAccounts={activeInvestmentAccounts} investmentCashByAccount={investmentCashByAccount} categories={expenseCategories} defaultAccountId={account.id}
                trigger={<Button variant="outline" size="sm" className="gap-2"><CreditCard className="h-4 w-4" /> Gasto en efectivo</Button>} />
            )}
            {canOperate && incomeCategories.length > 0 && (
              <CarteraCardDialog incomeCategories={incomeCategories} assets={detail.assets} rates={detail.rates} mode="income" investmentAccounts={activeInvestmentAccounts} investmentCashByAccount={investmentCashByAccount} categories={incomeCategories} defaultAccountId={account.id}
                trigger={<Button variant="outline" size="sm" className="gap-2"><Gift className="h-4 w-4" /> Ingreso en efectivo</Button>} />
            )}
            {canOperate && (
              <details className="relative">
                <summary className="cursor-pointer border px-3 py-1.5 text-xs font-medium">Más operaciones</summary>
                <div className="mt-2 flex max-w-xl flex-wrap gap-2 border p-3">
                  <p className="w-full text-xs text-muted-foreground">Mové efectivo entre cuentas, cambiá de moneda o abrí una inversión dual.</p>
            {canOperate && (
              <DualInvestmentForm
                accounts={[account]}
                assets={detail.assets}
                defaultAccountId={account.id}
                trigger={<Button variant="outline" size="sm" className="gap-2"><Landmark className="h-4 w-4" /> Inversión dual</Button>}
              />
            )}
            {canOperate && counterpartyAccounts.length > 0 && (
              <>
                <CashFlowDialog assets={detail.assets} rates={detail.rates} mode="deposit" investmentAccounts={activeInvestmentAccounts} counterpartyAccounts={counterpartyAccounts} defaultInvestmentId={account.id}
                  investmentCashByAccount={investmentCashByAccount}
                  trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowDownToLine className="h-4 w-4" /> Depositar</Button>} />
                <CashFlowDialog assets={detail.assets} rates={detail.rates} mode="withdraw" investmentAccounts={activeInvestmentAccounts} counterpartyAccounts={counterpartyAccounts} defaultInvestmentId={account.id}
                  investmentCashByAccount={investmentCashByAccount}
                  trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowUpFromLine className="h-4 w-4" /> Retirar</Button>} />
              </>
            )}
            {canOperate && (
              <ConversionDialog assets={detail.assets} investmentAccounts={activeInvestmentAccounts} defaultInvestmentId={account.id}
                investmentCashByAccount={investmentCashByAccount} rates={detail.rates}
                trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowLeftRight className="h-4 w-4" /> Convertir</Button>} />
            )}
            {canOperate && activeInvestmentAccounts.length > 1 && (
              <TransferBetweenDialog assets={detail.assets} rates={detail.rates} investmentAccounts={activeInvestmentAccounts} defaultFromId={account.id}
                investmentCashByAccount={investmentCashByAccount}
                trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowRightLeft className="h-4 w-4" /> Entre carteras</Button>} />
            )}
                </div>
              </details>
            )}
            <details>
              <summary className="cursor-pointer px-3 py-1.5 text-xs text-muted-foreground">Administrar cartera</summary>
              <div className="mt-2 flex flex-wrap gap-2 border p-3">
            <CarteraForm
              cartera={account}
              openingArs={detail.opening_cash.ars}
              openingUsd={detail.opening_cash.usd}
              currentCash={{ ars: summary.cash_ars, usd: summary.cash_usd }}
              trigger={<Button variant="ghost" size="sm" className="gap-2"><Pencil className="h-4 w-4" /> Editar</Button>}
            />
            <Button pending={statusLoading}
              variant="ghost"
              size="sm"
              className="gap-2"
              disabled={statusLoading}
              onClick={() => handleSetActive(!accountIsActive)}
            >
              {statusLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : accountIsActive ? <Archive className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
              {accountIsActive ? "Cerrar" : "Reactivar"}
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2 text-destructive hover:text-destructive">
                  <Trash2 className="h-4 w-4" /> {canDeleteCarteraDirectly ? "Eliminar" : "Solicitar baja"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{canDeleteCarteraDirectly ? "¿Eliminar cartera?" : "¿Solicitar baja de la cartera?"}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {canDeleteCarteraDirectly
                      ? `Se eliminará "${account.name}" junto con sus posiciones, movimientos y depósitos/retiros asociados. Esta acción no se puede deshacer. Si querés conservar el historial, usá Cerrar en vez de Eliminar.`
                      : "Se enviará una solicitud de eliminación al administrador."}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDeleteCartera} disabled={deleting} className="gap-2 bg-destructive text-destructive-foreground hover:bg-destructive/90">
                    {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                    {canDeleteCarteraDirectly ? "Eliminar" : "Enviar solicitud"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
              </div>
            </details>
          </div>
        )}
      </div>

      {canOperate && !isViewer && <p className="text-xs text-muted-foreground">Los gastos e ingresos de arriba usan el efectivo de la cartera. Para pagar con cripto u otro activo, abrí las acciones de esa posición.</p>}

      {/* Resumen */}
      <h2 className="tri-section-heading">{sectionIndex.resumen} — Resumen</h2>
      <Card className="p-4">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ backgroundColor: account.color }} />
          <h2 className="font-display text-lg font-semibold">{account.name}</h2>
          {!account.is_active && <Badge variant="outline" className="text-[9px]">cerrada</Badge>}
          {!account.impacts_balance && <Badge variant="secondary" className="text-[9px]">excluida del balance</Badge>}
          <OwnerBadge creator={account.creator} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          <div><p className="text-[10px] uppercase text-muted-foreground">Total valorizado</p><p className="privacy-sensitive font-mono text-xl font-bold">{fmtUsd(totalUsd)}</p></div>
          <div><p className="text-[10px] uppercase text-muted-foreground">Efectivo USD</p><p className="privacy-sensitive font-mono text-lg">{fmtUsd(summary.cash_usd)}</p></div>
          <div><p className="text-[10px] uppercase text-muted-foreground">Efectivo ARS</p><p className="privacy-sensitive font-mono text-lg">{fmtArs(summary.cash_ars)}</p></div>
          <div><p className="text-[10px] uppercase text-muted-foreground">Desplegado</p><p className="privacy-sensitive font-mono text-lg">{fmtUsd(toUsd(summary.cost_ars, summary.cost_usd, rate))}</p></div>
          {(summary.locked_ars !== 0 || summary.locked_usd !== 0) && (
            <div><p className="text-[10px] uppercase text-muted-foreground">Bloqueado en inversiones duales</p><p className="privacy-sensitive font-mono text-lg">{fmtUsd(toUsd(summary.locked_ars, summary.locked_usd, rate))}</p></div>
          )}
        </div>
        {(hasDeployed || hasRealized) && (
          <div className="mt-4 flex flex-wrap gap-8 border-t pt-4">
            {hasDeployed && (
              <div>
                <p className="text-[10px] uppercase text-muted-foreground">P&L no realizada</p>
                <p className={cn("privacy-sensitive font-mono text-lg", pnlColor(unrealized.abs))}>
                  {fmtSignedUsd(unrealized.abs)} <span className="text-sm">({unrealized.pct >= 0 ? "+" : ""}{unrealized.pct.toFixed(1)}%)</span>
                </p>
              </div>
            )}
            {hasRealized && (
              <div>
                <p className="text-[10px] uppercase text-muted-foreground">P&L realizada</p>
                <p className={cn("privacy-sensitive font-mono text-lg", pnlColor(realizedAbs))}>{fmtSignedUsd(realizedAbs)}</p>
              </div>
            )}
          </div>
        )}
      </Card>

      <ValuationChart title="Valuación de la cartera" data={valuationHistory} />

      {/* Posiciones abiertas */}
      <div>
        <h3 className="tri-section-heading mb-3">{sectionIndex.posiciones} — Posiciones ({detail.assets.length})</h3>
        <AssetsList
          assets={detail.assets}
          accountNames={accountNames}
          investmentAccounts={activeInvestmentAccounts}
          investmentCashByAccount={investmentCashByAccount}
          currentUserId={currentUserId}
          rate={rate}
          rates={detail.rates}
          isAdmin={isAdmin}
          isViewer={isViewer}
          canDeleteOwnedAssetsDirectly={canDeleteOwnedAssetsDirectly}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
          onSelect={setSelected}
        />
      </div>

      {/* Inversiones duales activas */}
      {detail.dual_investments.length > 0 && (
        <div>
          <h3 className="tri-section-heading mb-3">{sectionIndex.duales} — Inversiones duales activas ({detail.dual_investments.length})</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {detail.dual_investments.map((di) => (
              <DualInvestmentCard
                key={di.id}
                dualInvestment={di}
                heldAssets={detail.assets}
                isViewer={isViewer}
                canMutate={isAdmin || (currentUserId != null && di.created_by === currentUserId)}
                rate={rate}
              />
            ))}
          </div>
        </div>
      )}

      {/* Posiciones cerradas */}
      {detail.closed_assets.length > 0 && (
        <details className="border p-4">
          <summary className="cursor-pointer text-sm font-medium text-muted-foreground">Posiciones cerradas ({detail.closed_assets.length})</summary>
          <div className="mt-3 space-y-1 text-sm">
            {detail.closed_assets.map((a) => (
              <button key={a.id} type="button" onClick={() => setSelected(a)} className="flex w-full justify-between py-1 text-left hover:text-foreground">
                <span className="privacy-sensitive">{a.name}</span>
                <span className="text-xs text-muted-foreground">{a.closed_at ? formatDateOnlyCompactAR(a.closed_at) : ""}</span>
              </button>
            ))}
          </div>
        </details>
      )}

      {/* Inversiones duales liquidadas */}
      {detail.dual_investments_closed.length > 0 && (
        <details className="border p-4">
          <summary className="cursor-pointer text-sm font-medium text-muted-foreground">Inversiones duales liquidadas ({detail.dual_investments_closed.length})</summary>
          <div className="mt-3 divide-y">
            {detail.dual_investments_closed.map((di) => (
              <DualInvestmentClosedRow
                key={di.id}
                dualInvestment={di}
                canMutate={isAdmin || (currentUserId != null && di.source_asset?.created_by === currentUserId)}
                canDeleteDirectly={isAdmin || (
                  canDeleteOwnedAssetsDirectly
                  && currentUserId != null
                  && di.source_asset?.created_by === currentUserId
                )}
              />
            ))}
          </div>
        </details>
      )}

      {/* Historial */}
      <div>
        <h3 className="tri-section-heading mb-3">{sectionIndex.historial} — Historial</h3>
        <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1"><Label htmlFor="history-search">Buscar movimientos</Label><Input id="history-search" type="search" placeholder="Operación, activo, categoría o notas" value={historyFilters.query} onChange={(e) => setHistoryFilters({ ...historyFilters, query: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="history-type">Tipo de operación</Label><Select value={historyFilters.type || "all"} onValueChange={(value) => setHistoryFilters({ ...historyFilters, type: value === "all" ? "" : value })}><SelectTrigger id="history-type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos los tipos</SelectItem>{Object.entries(HISTORY_LABELS).map(([type, label]) => <SelectItem key={type} value={type}>{label}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label htmlFor="history-asset">Activo</Label><Select value={historyFilters.assetId || "all"} onValueChange={(value) => setHistoryFilters({ ...historyFilters, assetId: value === "all" ? "" : value })}><SelectTrigger id="history-asset"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos los activos</SelectItem>{historyAssets.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label htmlFor="history-from">Desde</Label><Input id="history-from" type="date" value={historyFilters.from} onChange={(e) => setHistoryFilters({ ...historyFilters, from: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="history-to">Hasta</Label><Input id="history-to" type="date" value={historyFilters.to} onChange={(e) => setHistoryFilters({ ...historyFilters, to: e.target.value })} /></div>
        </div>
        {historyFilters.from && historyFilters.to && historyFilters.from > historyFilters.to && <p className="mb-2 text-xs text-destructive">La fecha de inicio debe ser anterior o igual a la fecha de fin.</p>}
        <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground" aria-live="polite"><span>{filteredHistory.length} de {detail.history.length} movimientos</span>{Object.values(historyFilters).some(Boolean) && <Button variant="ghost" size="sm" onClick={() => setHistoryFilters({ query: "", type: "", assetId: "", from: "", to: "" })}>Limpiar filtros</Button>}</div>
        {filteredHistory.length === 0 ? (
          <p className="text-sm text-muted-foreground">{detail.history.length ? "No hay movimientos para estos filtros." : "Sin movimientos."}</p>
        ) : (
          <div className="divide-y border">
            {filteredHistory.map((h) => {
              const historyLabel = h.operation_component === "cashback" ? "Cashback acreditado" : h.type === "fee" && h.fee_terms?.coverage === "free" ? "Comisión sin cargo" : h.type === "fee" && h.fee_terms?.coverage === "subsidized" ? "Comisión bonificada" : HISTORY_LABELS[h.type] ?? h.type
              const amount = h.type === "fee" && h.asset_id && h.quantity_delta != null ? `${Math.abs(h.quantity_delta).toLocaleString("es-AR", { maximumFractionDigits: 8 })} unidades` : [h.amount_ars !== 0 ? fmtArs(h.amount_ars) : "", h.amount_usd !== 0 ? fmtUsd(h.amount_usd) : ""].filter(Boolean).join(" · ") || fmtUsd(0)
              const positive = h.type !== "fee" && (h.amount_usd || h.amount_ars) >= 0
              return (
                <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <button type="button" className="text-left font-medium underline underline-offset-4" onClick={() => setHistoryEntry(h)} aria-label={`Ver detalle de ${historyLabel}`}>{historyLabel}</button>
                    {h.asset_name && <span className="privacy-sensitive text-muted-foreground"> · {h.asset_name}</span>}
                    {h.category_name && <span className="text-muted-foreground"> · {h.category_name}</span>}
                    {h.description && <span className="text-muted-foreground"> · {h.description}</span>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`privacy-sensitive font-mono ${positive ? "text-income" : "text-foreground"}`}>{amount}</span>
                    <span className="text-xs text-muted-foreground">{formatDateOnlyCompactAR(h.date)}</span>
                    {!isViewer && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Acciones de ${historyLabel}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setHistoryCorrection({ entry: h, action: "edit" })}>
                            <Pencil className="mr-2 h-4 w-4" /> Editar
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setHistoryCorrection({ entry: h, action: "delete" })}>
                            <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <Dialog open={historyEntry != null} onOpenChange={(open) => { if (!open) setHistoryEntry(null) }}>
        <DialogContent className="app-privacy-scope max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Detalle del movimiento</DialogTitle><DialogDescription>Valores guardados de la operación. Las cotizaciones actuales no modifican este registro.</DialogDescription></DialogHeader>
          {historyEntry && <dl className="privacy-sensitive grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm [&_dd]:break-words">
            <dt>Operación</dt><dd>{historyEntry.operation_component === "cashback" ? "Cashback acreditado" : HISTORY_LABELS[historyEntry.type] ?? historyEntry.type}</dd>
            <dt>Fecha</dt><dd>{formatDateOnlyCompactAR(historyEntry.date)}</dd>
            {historyEntry.asset_name && <><dt>Activo</dt><dd>{historyEntry.asset_name}</dd></>}
            {historyEntry.counter_asset_name && <><dt>Otro activo</dt><dd>{historyEntry.counter_asset_name}</dd></>}
            {historyEntry.type === "fee" && historyEntry.asset_id && historyEntry.amount_ars === 0 && historyEntry.amount_usd === 0 ? <><dt>Cargo</dt><dd>En unidades, sin débito de efectivo.</dd></> : <>
            <dt>{historyEntry.type === "fee" && historyEntry.asset_id ? "Referencia ARS" : "Importe ARS"}</dt><dd className="font-mono">{fmtArs(historyEntry.amount_ars)}</dd>
            <dt>{historyEntry.type === "fee" && historyEntry.asset_id ? "Referencia USD" : "Importe USD"}</dt><dd className="font-mono">{fmtUsd(historyEntry.amount_usd)}</dd>
            </>}
            {historyEntry.quantity_delta != null && <><dt>Cambio de unidades</dt><dd className="font-mono">{historyEntry.quantity_delta.toLocaleString("es-AR", { maximumFractionDigits: 8 })}</dd></>}
            {historyEntry.operation_id && operationHistory?.success && historyEntry.asset_id && <><dt>Cambio neto de unidades</dt><dd className="font-mono">{operationUnits(historyEntry.asset_id).toLocaleString("es-AR", { maximumFractionDigits: 8 })}</dd></>}
            {historyEntry.counter_quantity_delta != null && <><dt>Unidades recibidas</dt><dd className="font-mono">{historyEntry.counter_quantity_delta.toLocaleString("es-AR", { maximumFractionDigits: 8 })}</dd></>}
            {(historyEntry.cost_basis_removed_ars != null || historyEntry.cost_basis_removed_usd != null) && <><dt>Costo base retirado</dt><dd className="font-mono">{fmtArs(historyEntry.cost_basis_removed_ars ?? 0)} · {fmtUsd(historyEntry.cost_basis_removed_usd ?? 0)}</dd></>}
            {historyEntry.fee_terms && <><dt>Cobro</dt><dd>{historyEntry.fee_terms.coverage === "free" ? "Sin cargo" : historyEntry.fee_terms.coverage === "subsidized" ? "Bonificado o subsidiado" : "A tu cargo"}</dd><dt>Comisión informada</dt><dd>{historyEntry.fee_terms.reported.toLocaleString("es-AR", { maximumFractionDigits: 8 })} {historyEntry.fee_terms.denomination}</dd>{historyEntry.fee_terms.covered > 0 && <><dt>Parte cubierta</dt><dd>{historyEntry.fee_terms.covered.toLocaleString("es-AR", { maximumFractionDigits: 8 })} {historyEntry.fee_terms.denomination}</dd></>}<dt>A tu cargo</dt><dd>{(historyEntry.fee_terms.reported - historyEntry.fee_terms.covered).toLocaleString("es-AR", { maximumFractionDigits: 8 })} {historyEntry.fee_terms.denomination}</dd></>}
            {historyEntry.category_name && <><dt>Categoría</dt><dd>{historyEntry.category_name}</dd></>}
            {historyEntry.description && <><dt>Notas y comisiones</dt><dd className="whitespace-pre-wrap">{historyEntry.description}</dd></>}
          </dl>}
          {historyEntry?.operation_id && <div className="space-y-2 border-t pt-3">
            <h4 className="font-medium text-sm">Comisiones, cashback y movimientos vinculados</h4>
            {operationHistoryLoading && <p role="status" className="text-xs">Cargando la operación completa…</p>}
            {(operationHistoryError || operationHistory && !operationHistory.success) && <div className="space-y-2"><p role="alert" className="text-xs text-destructive">No se pudieron cargar todos los movimientos vinculados.</p><Button type="button" variant="outline" size="sm" onClick={() => reloadOperationHistory()}>Reintentar</Button></div>}
            {operationHistory?.success && <p className="privacy-sensitive text-xs">Cambio neto de efectivo en esta cartera: {fmtArs(operationCash.ars)} · {fmtUsd(operationCash.usd)}.</p>}
            {operationEntries.filter((entry) => entry.id !== historyEntry.id).map((entry) => <div key={entry.id} className="privacy-sensitive space-y-1 border p-2 text-xs">
              <p className="font-medium">{entry.operation_component === "cashback" ? "Cashback acreditado" : HISTORY_LABELS[entry.type] ?? entry.type}{entry.asset_name ? ` · ${entry.asset_name}` : ""}</p>
              {entry.account_name && <p>Cartera: {entry.account_name}</p>}
              <p className="font-mono">{entry.type === "fee" && entry.asset_id && entry.amount_ars === 0 && entry.amount_usd === 0 ? "Cargo en unidades" : `${fmtArs(entry.amount_ars)} · ${fmtUsd(entry.amount_usd)}`}{entry.quantity_delta != null ? ` · ${entry.quantity_delta.toLocaleString("es-AR", { maximumFractionDigits: 8 })} unidades` : ""}</p>
              {entry.fee_terms && <p>{entry.fee_terms.reported === entry.fee_terms.covered ? "Sin cargo efectivo" : "A tu cargo"}: {(entry.fee_terms.reported - entry.fee_terms.covered).toLocaleString("es-AR", { maximumFractionDigits: 8 })} {entry.fee_terms.denomination}{entry.fee_terms.covered > 0 ? ` · Parte cubierta: ${entry.fee_terms.covered.toLocaleString("es-AR", { maximumFractionDigits: 8 })}` : ""}.</p>}
              {entry.operation_component === "fee_acquisition" && <p>Solo la parte a tu cargo se incluye en el costo de adquisición.</p>}
              {entry.operation_component === "fee_received" && <p>Solo se retienen las unidades a tu cargo; se conserva el costo de adquisición.</p>}
              {entry.description && <p>{entry.description}</p>}
            </div>)}
          </div>}
          <p className="text-xs text-muted-foreground">Los importes de un gasto o ingreso con un activo describen la operación; no modifican el efectivo de la cartera. Las comisiones y el cashback se muestran con sus importes y unidades registrados.</p>
        </DialogContent>
      </Dialog>
      <AssetDetailModal asset={selected} rate={rate} open={selected !== null} onOpenChange={(o) => { if (!o) setSelected(null) }} />
      {historyCorrection && (
        <HistoryCorrectionDialog
          key={`${historyCorrection.entry.id}-${historyCorrection.action}`}
          entry={historyCorrection.entry}
          label={HISTORY_LABELS[historyCorrection.entry.type] ?? "Movimiento"}
          action={historyCorrection.action}
          open
          onOpenChange={(open) => { if (!open) { setHistoryCorrection(null); router.refresh() } }}
          categories={[...expenseCategories, ...incomeCategories]}
          transferCategories={transferCategories}
          accounts={accounts}
        />
      )}
    </div>
  )
}
