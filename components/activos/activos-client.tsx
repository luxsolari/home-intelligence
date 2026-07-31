"use client"

import { useMemo, useState } from "react"
import { ArrowDownToLine, ArrowUpFromLine, ArrowLeftRight, ArrowRightLeft, CreditCard, Gift } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AccountCard } from "./account-card"
import { AssetsList } from "./assets-list"
import { AssetDetailModal } from "./asset-detail-modal"
import { CarteraForm } from "./cartera-form"
import { CarteraCardDialog } from "./cartera-card-dialog"
import { CashFlowDialog } from "./cash-flow-dialog"
import { ConversionDialog } from "./conversion-dialog"
import { TransferBetweenDialog } from "./transfer-between-dialog"
import { ValuationChart } from "./valuation-chart"
import { getActiveInvestmentOperationAccounts } from "@/lib/investment-transfer-utils"
import { cn } from "@/lib/utils"
import { RATE_LABELS, rateValue, fmtArs, fmtSignedUsd, fmtUsd, pnl, pnlColor, toArs, toUsd, type RateKey } from "./constants"
import type { Account, AssetView, Category, InvestmentOverview, ValuationSnapshotPoint } from "@/lib/types"

const RATE_STORAGE_KEY = "investments_display_rate"

interface ActivosClientProps {
  overview: InvestmentOverview
  accounts: Account[]
  currentUserId: string | null
  isAdmin: boolean
  isViewer: boolean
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
    () => accounts.filter((a) => a.type !== "investment" && a.type !== "legacy" && a.is_active),
    [accounts],
  )
  const accountNames = useMemo(
    () => Object.fromEntries(accounts.map((a) => [a.id, a.name])),
    [accounts],
  )
  // Efectivo por cartera de inversión, para mostrar saldo disponible en los diálogos de movimiento.
  const investmentCashByAccount = useMemo(
    () => Object.fromEntries(overview.accounts.map((s) => [s.account.id, { ars: s.cash_ars, usd: s.cash_usd }])),
    [overview.accounts],
  )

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
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Cotización</span>
          <Select value={rateKey} onValueChange={(v) => changeRate(v as RateKey)}>
            <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(["crypto", "oficial", "mep"] as RateKey[]).map((k) => (
                <SelectItem key={k} value={k}>{RATE_LABELS[k]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!isViewer && activeInvestmentAccounts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {counterpartyAccounts.length > 0 && (
              <>
                <CashFlowDialog
                  mode="deposit"
                  investmentAccounts={activeInvestmentAccounts}
                  counterpartyAccounts={counterpartyAccounts}
                  investmentCashByAccount={investmentCashByAccount}
                  trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowDownToLine className="h-4 w-4" /> Depositar</Button>}
                />
                <CashFlowDialog
                  mode="withdraw"
                  investmentAccounts={activeInvestmentAccounts}
                  counterpartyAccounts={counterpartyAccounts}
                  investmentCashByAccount={investmentCashByAccount}
                  trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowUpFromLine className="h-4 w-4" /> Retirar</Button>}
                />
              </>
            )}
            <ConversionDialog
              investmentAccounts={activeInvestmentAccounts}
              investmentCashByAccount={investmentCashByAccount}
              rates={overview.rates}
              trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowLeftRight className="h-4 w-4" /> Convertir</Button>}
            />
            {activeInvestmentAccounts.length > 1 && (
              <TransferBetweenDialog
                investmentAccounts={activeInvestmentAccounts}
                investmentCashByAccount={investmentCashByAccount}
                trigger={<Button variant="outline" size="sm" className="gap-2"><ArrowRightLeft className="h-4 w-4" /> Entre carteras</Button>}
              />
            )}
            {expenseCategories.length > 0 && (
              <CarteraCardDialog
                mode="expense"
                investmentAccounts={activeInvestmentAccounts}
                categories={expenseCategories}
                trigger={<Button variant="outline" size="sm" className="gap-2"><CreditCard className="h-4 w-4" /> Gasto</Button>}
              />
            )}
            {incomeCategories.length > 0 && (
              <CarteraCardDialog
                mode="income"
                investmentAccounts={activeInvestmentAccounts}
                categories={incomeCategories}
                trigger={<Button variant="outline" size="sm" className="gap-2"><Gift className="h-4 w-4" /> Ingreso</Button>}
              />
            )}
          </div>
        )}
      </div>

      {/* Resumen */}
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
      </div>

      <ValuationChart title="Patrimonio en inversiones" data={valuationHistory} />

      {/* Carteras */}
      {overview.accounts.length > 0 ? (
        <div>
          <h3 className="mb-3 font-serif text-lg font-semibold">Carteras</h3>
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
          <h3 className="mb-3 font-serif text-lg font-semibold">Activos ({overview.asset_count})</h3>
          <AssetsList
            assets={overview.assets}
            accountNames={accountNames}
            investmentAccounts={activeInvestmentAccounts}
            investmentCashByAccount={investmentCashByAccount}
            currentUserId={currentUserId}
            rate={rate}
            isAdmin={isAdmin}
            isViewer={isViewer}
            expenseCategories={expenseCategories}
            incomeCategories={incomeCategories}
            onSelect={setSelected}
          />
        </div>
      )}

      <AssetDetailModal asset={selected} rate={rate} open={selected !== null} onOpenChange={(o) => { if (!o) setSelected(null) }} />
    </div>
  )
}
