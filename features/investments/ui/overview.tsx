"use client"

import { useInvestmentRequest } from "./operation-request"

import { useMemo, useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRightLeft,
  ArrowUpFromLine,
  CreditCard,
  Gift,
  Landmark,
  Loader2,
  Plus,
} from "lucide-react"
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { OwnerBadge, Badge, Card } from "@/components/ui/display"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Button, Input, Label, Textarea } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import { updateAccount } from "@/features/accounts/actions"
import { setInvestmentOpeningCash } from "@/features/investments/actions/portfolio"
import { getActiveInvestmentOperationAccounts } from "@/features/investments/rules"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { CryptoTrackingDialog } from "@/features/market/ui/crypto-tracking"
import { toast } from "@/lib/toast"
import type {
  Account,
  AssetView,
  Category,
  CurrencyType,
  DualInvestmentView,
  InvestmentAccountSummary,
  InvestmentOverview,
  ValuationSnapshotPoint,
} from "@/lib/types"
import { cn } from "@/lib/utils"
import { AssetDetailModal, AssetsList } from "./asset-ui"
import { CarteraCardDialog, CashFlowDialog, ConversionDialog, TransferBetweenDialog } from "./cash-operations"
import {
  RATE_LABELS,
  fmtArs,
  fmtSignedUsd,
  fmtUsd,
  pnl,
  pnlColor,
  rateValue,
  toArs,
  toUsd,
  todayDateOnly,
  type RateKey,
} from "./constants"
import { DualInvestmentCard, DualInvestmentForm } from "./dual-investment"

const RATE_STORAGE_KEY = "investments_display_rate"

interface ActivosClientProps {
  overview: InvestmentOverview
  accounts: Account[]
  currentUserId: string | null
  isAdmin: boolean
  isViewer: boolean
  canDeleteOwnedAssetsDirectly: boolean
  valuationHistory: ValuationSnapshotPoint[]
  expenseCategories: Category[]
  incomeCategories: Category[]
}

export function ActivosClient({
  overview,
  accounts,
  currentUserId,
  isAdmin,
  isViewer,
  canDeleteOwnedAssetsDirectly,
  valuationHistory,
  expenseCategories,
  incomeCategories,
}: ActivosClientProps) {
  const [rateKey, setRateKey] = useState<RateKey>(() => {
    if (typeof window === "undefined") return "crypto"
    const saved = localStorage.getItem(RATE_STORAGE_KEY)
    return saved === "crypto" || saved === "oficial" || saved === "mep" ? saved : "crypto"
  })
  const [selected, setSelected] = useState<AssetView | null>(null)

  function changeRate(key: RateKey) {
    setRateKey(key)
    localStorage.setItem(RATE_STORAGE_KEY, key)
  }

  const rate = rateValue(overview.rates, rateKey)

  const investmentAccounts = useMemo(() => accounts.filter((a) => a.type === "investment"), [accounts])
  const activeInvestmentAccounts = useMemo(
    () => getActiveInvestmentOperationAccounts(investmentAccounts),
    [investmentAccounts],
  )
  const counterpartyAccounts = useMemo(
    () => accounts.filter((a) => a.type !== "investment" && a.is_active),
    [accounts],
  )
  const accountNames = useMemo(
    () => Object.fromEntries(accounts.map((a) => [a.id, a.name])),
    [accounts],
  )
  // Supply available cash per portfolio to movement dialogs.
  const investmentCashByAccount = useMemo(
    () => Object.fromEntries(overview.accounts.map((s) => [s.account.id, { ars: s.cash_ars, usd: s.cash_usd }])),
    [overview.accounts],
  )
  const dualByAccountId = useMemo(() => {
    const groups = new Map<string, DualInvestmentView[]>()
    for (const di of overview.dual_investments) {
      if (!groups.has(di.account_id)) groups.set(di.account_id, [])
      groups.get(di.account_id)!.push(di)
    }
    return groups
  }, [overview.dual_investments])

  const totalValueUsd = toUsd(
    overview.total.cash_ars + overview.total.value_ars,
    overview.total.cash_usd + overview.total.value_usd,
    rate,
  )
  const totalValueArs = toArs(
    overview.total.cash_ars + overview.total.value_ars,
    overview.total.cash_usd + overview.total.value_usd,
    rate,
  )
  const unrealized = pnl(overview.total.value_ars, overview.total.value_usd, overview.total.cost_ars, overview.total.cost_usd, rate)
  const hasDeployed = overview.total.cost_ars + overview.total.cost_usd > 0

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Cotización</span>
          <Select value={rateKey} onValueChange={(v) => changeRate(v as RateKey)}>
            <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(["crypto", "oficial", "mep"] as RateKey[]).map((k) => (
                <SelectItem key={k} value={k}>{RATE_LABELS[k]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <CryptoTrackingDialog userId={currentUserId} />
        </div>
        {!isViewer && activeInvestmentAccounts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {expenseCategories.length > 0 && (
              <CarteraCardDialog incomeCategories={incomeCategories} assets={overview.assets} rates={overview.rates}
                mode="expense"
                investmentAccounts={activeInvestmentAccounts}
                investmentCashByAccount={investmentCashByAccount}
                categories={expenseCategories}
                trigger={<Button variant="outline" size="sm" className="gap-2"><CreditCard className="h-4 w-4" /> Gasto en efectivo</Button>}
              />
            )}
            {incomeCategories.length > 0 && (
              <CarteraCardDialog incomeCategories={incomeCategories} assets={overview.assets} rates={overview.rates}
                mode="income"
                investmentAccounts={activeInvestmentAccounts}
                investmentCashByAccount={investmentCashByAccount}
                categories={incomeCategories}
                trigger={<Button variant="outline" size="sm" className="gap-2"><Gift className="h-4 w-4" /> Ingreso en efectivo</Button>}
              />
            )}
            <DualInvestmentForm
              accounts={activeInvestmentAccounts}
              assets={overview.assets}
              trigger={<Button variant="outline" size="sm" className="gap-2"><Landmark className="h-4 w-4" /> Inversión dual</Button>}
            />
            <details>
              <summary className="cursor-pointer border px-3 py-1.5 text-xs font-medium">Más operaciones</summary>
              <div className="mt-2 flex max-w-xl flex-wrap gap-2 border p-3">
                <p className="w-full text-xs text-muted-foreground">Depósitos, retiros, conversión de moneda y transferencias entre carteras.</p>
            {counterpartyAccounts.length > 0 && (
              <>
                <CashFlowDialog assets={overview.assets} rates={overview.rates}
                  mode="deposit"
                  investmentAccounts={activeInvestmentAccounts}
                  counterpartyAccounts={counterpartyAccounts}
                  investmentCashByAccount={investmentCashByAccount}
                  trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowDownToLine className="h-4 w-4" /> Depositar</Button>}
                />
                <CashFlowDialog assets={overview.assets} rates={overview.rates}
                  mode="withdraw"
                  investmentAccounts={activeInvestmentAccounts}
                  counterpartyAccounts={counterpartyAccounts}
                  investmentCashByAccount={investmentCashByAccount}
                  trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowUpFromLine className="h-4 w-4" /> Retirar</Button>}
                />
              </>
            )}
            <ConversionDialog assets={overview.assets}
              investmentAccounts={activeInvestmentAccounts}
              investmentCashByAccount={investmentCashByAccount}
              rates={overview.rates}
              trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowLeftRight className="h-4 w-4" /> Convertir</Button>}
            />
            {activeInvestmentAccounts.length > 1 && (
              <TransferBetweenDialog assets={overview.assets} rates={overview.rates}
                investmentAccounts={activeInvestmentAccounts}
                investmentCashByAccount={investmentCashByAccount}
                trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowRightLeft className="h-4 w-4" /> Entre carteras</Button>}
              />
            )}
              </div>
            </details>
          </div>
        )}
      </div>

      <h2 className="tri-section-heading">01 — Posición de inversión</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Total inversiones</p>
          <p className="privacy-sensitive font-mono text-2xl font-bold">{fmtUsd(totalValueUsd)}</p>
          <p className="privacy-sensitive text-[11px] text-muted-foreground">{fmtArs(totalValueArs)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">P&L no realizada</p>
          {hasDeployed ? (
            <>
              <p className={cn("privacy-sensitive font-mono text-2xl font-bold", pnlColor(unrealized.abs))}>{fmtSignedUsd(unrealized.abs)}</p>
              <p className={cn("text-[11px]", pnlColor(unrealized.abs))}>{unrealized.pct >= 0 ? "+" : ""}{unrealized.pct.toFixed(1)}%</p>
            </>
          ) : (
            <p className="font-mono text-2xl font-bold text-muted-foreground">—</p>
          )}
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Posiciones</p>
          <p className="font-mono text-2xl font-bold">{overview.asset_count}</p>
          <p className="text-[11px] text-muted-foreground">{overview.account_count} carteras</p>
        </Card>
        {(overview.total.locked_ars !== 0 || overview.total.locked_usd !== 0) && (
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Bloqueado en inversiones duales</p>
            <p className="privacy-sensitive font-mono text-2xl font-bold">{fmtUsd(toUsd(overview.total.locked_ars, overview.total.locked_usd, rate))}</p>
            <p className="text-[11px] text-muted-foreground">{overview.dual_investments.length} {overview.dual_investments.length === 1 ? "contrato activo" : "contratos activos"}</p>
          </Card>
        )}
      </div>

      <h2 className="tri-section-heading">02 — Evolución</h2>
      <ValuationChart title="Patrimonio en inversiones" data={valuationHistory} />

      {/* Carteras */}
      {overview.accounts.length > 0 ? (
        <div>
          <h2 className="tri-section-heading mb-4">03 — Carteras</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {overview.accounts.map((s) => (
              <AccountCard key={s.account.id} summary={s} rate={rate} />
            ))}
          </div>
        </div>
      ) : (
        <Card className="border-dashed p-8 text-center">
          <p className="text-sm text-muted-foreground">
            Todavía no tenés carteras de inversión.
          </p>
          {!isViewer && <div className="mt-4 flex justify-center"><CarteraForm /></div>}
        </Card>
      )}

      {/* Activos */}
      {overview.accounts.length > 0 && (
        <div>
          <h2 className="tri-section-heading mb-4">04 — Activos ({overview.asset_count})</h2>
          <AssetsList
            assets={overview.assets}
            accountNames={accountNames}
            investmentAccounts={activeInvestmentAccounts}
            investmentCashByAccount={investmentCashByAccount}
            currentUserId={currentUserId}
            rate={rate}
            rates={overview.rates}
            isAdmin={isAdmin}
            isViewer={isViewer}
            canDeleteOwnedAssetsDirectly={canDeleteOwnedAssetsDirectly}
            expenseCategories={expenseCategories}
            incomeCategories={incomeCategories}
            onSelect={setSelected}
          />
        </div>
      )}

      {/* Inversiones duales activas */}
      {overview.dual_investments.length > 0 && (
        <div>
          <h3 className="mb-3 font-display text-lg font-semibold">Inversiones duales activas ({overview.dual_investments.length})</h3>
          <div className="space-y-6">
            {[...dualByAccountId.entries()].map(([accountId, items]) => (
              <div key={accountId}>
                <h4 className="mb-2 text-sm font-medium text-muted-foreground">{accountNames[accountId] ?? "Cartera"} ({items.length})</h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  {items.map((di) => {
                    const heldAssets = overview.assets.filter((a) => a.account_id === accountId)
                    return (
                      <DualInvestmentCard
                        key={di.id}
                        dualInvestment={di}
                        heldAssets={heldAssets}
                        isViewer={isViewer}
                        canMutate={isAdmin || (currentUserId != null && di.created_by === currentUserId)}
                        rate={rate}
                      />
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <AssetDetailModal asset={selected} rate={rate} open={selected !== null} onOpenChange={(o) => { if (!o) setSelected(null) }} />
    </div>
  )
}

// Overview card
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

// Account creation and editing
interface CarteraFormProps {
  cartera?: Account
  openingArs?: number
  openingUsd?: number
  currentCash?: { ars: number; usd: number }
  trigger?: ReactNode
}

export function CarteraForm({ cartera, openingArs, openingUsd, currentCash, trigger }: CarteraFormProps) {
  const router = useRouter()
  const submit = useInvestmentRequest()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [name, setName] = useState(cartera?.name ?? "")
  const [currency, setCurrency] = useState<CurrencyType>(cartera?.currency ?? "USD")
  const [color, setColor] = useState(cartera?.color ?? "#7C3AED")
  const [notes, setNotes] = useState(cartera?.notes ?? "")
  const [cashArs, setCashArs] = useState(openingArs != null ? String(openingArs) : "")
  const [cashUsd, setCashUsd] = useState(openingUsd != null ? String(openingUsd) : "")

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    try {
      const input = {
        name: name.trim(),
        type: "investment" as const,
        currency,
        initial_balance: 0,
        initial_balance_date: cartera?.initial_balance_date ?? todayDateOnly(),
        impacts_balance: false,
        color,
        icon: cartera?.icon ?? "trending-up",
        is_active: cartera?.is_active ?? true,
        notes: notes.trim() ? notes.trim() : null,
      }

      const result = cartera
        ? await updateAccount(cartera.id, input)
        : await submit("createInvestmentAccount", { name: input.name, currency: input.currency, color: input.color, notes: input.notes,
          amountArs: Number.parseFloat(cashArs) || 0, amountUsd: Number.parseFloat(cashUsd) || 0, date: input.initial_balance_date })

      if (!result.success) {
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      if ("pending" in result && result.pending) {
        toast({ title: "Solicitud enviada", description: "Pendiente de aprobación del administrador." })
        setOpen(false)
        return
      }

      const accountId = cartera?.id ?? result.data?.id
      const ars = Number.parseFloat(cashArs) || 0
      const usd = Number.parseFloat(cashUsd) || 0
      if (accountId && cartera) {
        const openingResult = await setInvestmentOpeningCash({ accountId, amountArs: ars, amountUsd: usd })
        if (!openingResult.success) {
          toast({ title: "Error", description: openingResult.error, variant: "destructive" })
          return
        }
      }

      setOpen(false)
      router.refresh()
      toast({ title: cartera ? "Cartera actualizada" : "Cartera creada" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog warnOnUnsavedChanges onDiscard={() => {
      setName(cartera?.name ?? ""); setCurrency(cartera?.currency ?? "USD"); setColor(cartera?.color ?? "#7C3AED"); setNotes(cartera?.notes ?? "")
      setCashArs(openingArs != null ? String(openingArs) : ""); setCashUsd(openingUsd != null ? String(openingUsd) : "")
    }} open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm" className="gap-2">
            <Plus className="h-4 w-4" /> Nueva Cartera
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="app-privacy-scope max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">{cartera ? "Editar cartera" : "Nueva cartera de inversión"}</DialogTitle>
          <DialogDescription>
            Plataforma o cuenta donde mantenés efectivo y posiciones (Binance, Nexo, IOL…).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="cartera-name">Nombre *</Label>
            <Input id="cartera-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} placeholder="Binance" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Moneda principal</Label>
              <Select value={currency} onValueChange={(v) => setCurrency(v as CurrencyType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="ARS">ARS</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cartera-color">Color</Label>
              <Input id="cartera-color" type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 w-full cursor-pointer p-1" />
            </div>
          </div>

          <div className="space-y-3 border p-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Efectivo inicial en la cartera</p>
            {cartera && currentCash && (
              <p className="privacy-sensitive text-[11px] text-muted-foreground">
                Efectivo actual: {fmtArs(currentCash.ars)} ARS · {fmtUsd(currentCash.usd)} USD
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="cash-usd" className="text-xs">Efectivo USD</Label>
                <Input id="cash-usd" type="number" step="0.01" min="0" value={cashUsd} onChange={(e) => setCashUsd(e.target.value)} placeholder="0.00" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cash-ars" className="text-xs">Efectivo ARS</Label>
                <Input id="cash-ars" type="number" step="0.01" min="0" value={cashArs} onChange={(e) => setCashArs(e.target.value)} placeholder="0.00" />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Efectivo que ya tenías en la plataforma antes de empezar a registrar. No afecta el balance global.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="cartera-notes">Notas</Label>
            <Textarea id="cartera-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={2} />
          </div>

          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {cartera ? "Guardar" : "Crear cartera"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// Account valuation over time
type Range = "30d" | "90d" | "1y" | "all"
type Currency = "usd" | "ars"

const RANGE_LABELS: Record<Range, string> = { "30d": "30D", "90d": "90D", "1y": "1A", all: "Todo" }
const RANGE_DAYS: Record<Range, number | null> = { "30d": 30, "90d": 90, "1y": 365, all: null }

interface ValuationChartProps {
  title: string
  data: ValuationSnapshotPoint[]
}

export function ValuationChart({ title, data }: ValuationChartProps) {
  const [range, setRange] = useState<Range>("90d")
  const [currency, setCurrency] = useState<Currency>("usd")

  const filtered = useMemo(() => {
    const days = RANGE_DAYS[range]
    if (days === null) return data
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - days)
    const cutoffStr = cutoff.toISOString().slice(0, 10)
    return data.filter((d) => d.recorded_at >= cutoffStr)
  }, [data, range])

  const chartData = useMemo(
    () =>
      filtered.map((d) => ({
        recorded_at: d.recorded_at,
        value: currency === "usd" ? d.value_usd : d.value_ars,
        cost: currency === "usd" ? d.cost_usd : d.cost_ars,
      })),
    [filtered, currency],
  )

  const fmt = currency === "usd" ? fmtUsd : fmtArs
  const hasEnoughData = data.length >= 2

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">Valuación a lo largo del tiempo</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex gap-1">
            {(["ars", "usd"] as Currency[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrency(c)}
                className={cn(
                  "px-1.5 py-0.5 text-[10px] font-medium uppercase transition-colors",
                  currency === c ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(Object.keys(RANGE_LABELS) as Range[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={cn(
                  "px-1.5 py-0.5 text-[10px] font-medium transition-colors",
                  range === r ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {RANGE_LABELS[r]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!hasEnoughData ? (
        <p className="py-8 text-center text-xs text-muted-foreground">
          El historial se arma a partir de hoy — todavía no hay suficientes días registrados para graficar.
        </p>
      ) : (
        <div className="privacy-sensitive h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="recorded_at"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                tickFormatter={(v: string) => formatDateOnlyCompactAR(v, { includeYear: false })}
                minTickGap={24}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                domain={["auto", "auto"]}
                width={56}
                tickFormatter={(v: number) => (currency === "usd" ? `$${Math.round(v).toLocaleString("es-AR")}` : `${Math.round(v / 1000)}k`)}
              />
              <Tooltip
                cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null
                  const point = payload[0].payload as { recorded_at: string; value: number; cost: number }
                  return (
                    <div className="border border-foreground bg-background px-2.5 py-1.5 text-xs">
                      <p className="mb-1 font-medium">{formatDateOnlyCompactAR(label as string)}</p>
                      <p className="privacy-sensitive font-mono font-medium">{fmt(point.value)}</p>
                      {point.cost > 0 && (
                        <p className="privacy-sensitive text-muted-foreground">costo: {fmt(point.cost)}</p>
                      )}
                    </div>
                  )
                }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--foreground)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="cost"
                stroke="var(--muted-foreground)"
                strokeWidth={1}
                strokeDasharray="4 3"
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {hasEnoughData && (
        <div className="mt-2 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 bg-foreground" />
            valor
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 border-t border-dashed border-muted-foreground" />
            costo desplegado
          </span>
        </div>
      )}
    </Card>
  )
}
