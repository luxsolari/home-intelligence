"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowDownToLine, ArrowUpFromLine, ArrowLeftRight, ArrowRightLeft, Archive, RotateCcw, Pencil, Trash2, Loader2, CreditCard, Gift, Landmark, MoreHorizontal } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { useToast } from "@/hooks/use-toast"
import { deleteInvestmentAccount, setInvestmentAccountActive } from "@/lib/actions/investments"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { AssetsList } from "./assets-list"
import { AssetDetailModal } from "./asset-detail-modal"
import { AssetForm } from "./asset-form"
import { DualInvestmentForm } from "./dual-investment-form"
import { DualInvestmentCard, DualInvestmentClosedRow } from "./dual-investment-card"
import { CarteraForm } from "./cartera-form"
import { CarteraCardDialog } from "./cartera-card-dialog"
import { CashFlowDialog } from "./cash-flow-dialog"
import { ConversionDialog } from "./conversion-dialog"
import { TransferBetweenDialog } from "./transfer-between-dialog"
import { HistoryCorrectionDialog } from "./history-correction-dialog"
import { OwnerBadge } from "./owner-badge"
import { ValuationChart } from "./valuation-chart"
import { getActiveInvestmentOperationAccounts } from "@/lib/investment-transfer-utils"
import { cn } from "@/lib/utils"
import { RATE_LABELS, rateValue, fmtArs, fmtSignedUsd, fmtUsd, pnl, pnlColor, toUsd, type RateKey } from "./constants"
import type { Account, AssetView, Category, InvestmentAccountDetail, InvestmentHistoryEntry, ValuationSnapshotPoint } from "@/lib/types"
import type { HistoryCorrectionAction } from "@/lib/investment-history-correction-types"

const RATE_STORAGE_KEY = "investments_display_rate"

const HISTORY_LABELS: Record<string, string> = {
  deposit: "Depósito",
  withdraw: "Retiro",
  opening: "Efectivo inicial",
  buy: "Compra",
  sell: "Venta",
  conversion: "Conversión",
  swap: "Swap",
  move: "Movimiento entre carteras",
  valuation: "Revaluación",
  expense: "Gasto",
  income: "Ingreso",
  dual_lock: "Bloqueo inversión dual",
  dual_settle: "Liquidación inversión dual",
}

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
  const { toast } = useToast()
  const [rateKey, setRateKey] = useState<RateKey>(() => {
    if (typeof window === "undefined") return "crypto"
    const saved = localStorage.getItem(RATE_STORAGE_KEY)
    return saved === "crypto" || saved === "oficial" || saved === "mep" ? saved : "crypto"
  })
  const [selected, setSelected] = useState<AssetView | null>(null)
  const [historyCorrection, setHistoryCorrection] = useState<{ entry: InvestmentHistoryEntry; action: HistoryCorrectionAction } | null>(null)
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
    () => accounts.filter((a) => a.type !== "investment" && a.type !== "legacy" && a.is_active),
    [accounts],
  )
  const accountNames = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, a.name])), [accounts])
  // El selector puede cambiar de cartera; el detalle ya incluye los saldos de todas las visibles.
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

  // La sección de duales activas es condicional; los índices se calculan para
  // que la numeración no deje huecos cuando no se muestra.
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
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Cotización</span>
          <Select value={rateKey} onValueChange={(v) => { setRateKey(v as RateKey); localStorage.setItem(RATE_STORAGE_KEY, v) }}>
            <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(["crypto", "oficial", "mep"] as RateKey[]).map((k) => <SelectItem key={k} value={k}>{RATE_LABELS[k]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {!isViewer && (
          <div className="flex flex-wrap gap-2">
            {canOperate && <AssetForm accounts={activeInvestmentAccounts} investmentCashByAccount={investmentCashByAccount} defaultAccountId={account.id} />}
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
                <CashFlowDialog mode="deposit" investmentAccounts={activeInvestmentAccounts} counterpartyAccounts={counterpartyAccounts} defaultInvestmentId={account.id}
                  investmentCashByAccount={investmentCashByAccount}
                  trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowDownToLine className="h-4 w-4" /> Depositar</Button>} />
                <CashFlowDialog mode="withdraw" investmentAccounts={activeInvestmentAccounts} counterpartyAccounts={counterpartyAccounts} defaultInvestmentId={account.id}
                  investmentCashByAccount={investmentCashByAccount}
                  trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowUpFromLine className="h-4 w-4" /> Retirar</Button>} />
              </>
            )}
            {canOperate && (
              <ConversionDialog investmentAccounts={activeInvestmentAccounts} defaultInvestmentId={account.id}
                investmentCashByAccount={investmentCashByAccount} rates={detail.rates}
                trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowLeftRight className="h-4 w-4" /> Convertir</Button>} />
            )}
            {canOperate && activeInvestmentAccounts.length > 1 && (
              <TransferBetweenDialog investmentAccounts={activeInvestmentAccounts} defaultFromId={account.id}
                investmentCashByAccount={investmentCashByAccount}
                trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowRightLeft className="h-4 w-4" /> Entre carteras</Button>} />
            )}
            {canOperate && expenseCategories.length > 0 && (
              <CarteraCardDialog mode="expense" investmentAccounts={activeInvestmentAccounts} investmentCashByAccount={investmentCashByAccount} categories={expenseCategories} defaultAccountId={account.id}
                trigger={<Button variant="outline" size="sm" className="gap-2"><CreditCard className="h-4 w-4" /> Gasto</Button>} />
            )}
            {canOperate && incomeCategories.length > 0 && (
              <CarteraCardDialog mode="income" investmentAccounts={activeInvestmentAccounts} investmentCashByAccount={investmentCashByAccount} categories={incomeCategories} defaultAccountId={account.id}
                trigger={<Button variant="outline" size="sm" className="gap-2"><Gift className="h-4 w-4" /> Ingreso</Button>} />
            )}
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
        )}
      </div>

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
        {detail.history.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin movimientos.</p>
        ) : (
          <div className="divide-y border">
            {detail.history.map((h) => {
              const amount = h.amount_usd !== 0 ? fmtUsd(h.amount_usd) : fmtArs(h.amount_ars)
              const positive = (h.amount_usd || h.amount_ars) >= 0
              return (
                <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <span className="font-medium">{HISTORY_LABELS[h.type] ?? h.type}</span>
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
                          <Button variant="ghost" size="icon-sm" aria-label={`Acciones de ${HISTORY_LABELS[h.type] ?? h.type}`}>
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
