import { Header } from "@/components/layout/header"
import { getAssets } from "@/lib/actions/assets"
import { getAccounts, getAccountBalances } from "@/lib/actions/accounts"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getTrackedCryptoOptions } from "@/lib/actions/crypto-prices"
import { getLatestExchangeRates } from "@/lib/actions/exchange-rates"
import { AssetForm } from "@/components/activos/asset-form"
import { AssetsList } from "@/components/activos/assets-list"
import { PortfolioForm } from "@/components/activos/portfolio-form"
import { Card } from "@/components/ui/card"
import { AlertCircle } from "lucide-react"

export default async function ActivosPage() {
  const [result, profile, accountsResult, cryptoPricesResult, exchangeRatesResult] = await Promise.all([
    getAssets(),
    getCurrentProfile(),
    getAccounts(),
    getTrackedCryptoOptions(),
    getLatestExchangeRates(),
  ])

  if (!result.success || !result.data) {
    return (
      <div className="flex flex-col">
        <Header title="Activos" subtitle="Gestiona tus tenencias y patrimonio" />
        <div className="p-6">
          <Card className="border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <p className="text-red-900 dark:text-red-100">{result.error || "Error al cargar los activos"}</p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  const assets = result.data
  const includedAssets = assets.filter((asset) => asset.account?.impacts_balance !== false)
  const isAdmin = profile?.role === "admin"
  const investmentAccounts = (accountsResult.data ?? []).filter((a) => a.type === "investment")
  const activeInvestmentAccounts = investmentAccounts.filter((a) => a.is_active)
  const cryptoPrices = cryptoPricesResult.data ?? []
  const exchangeRates = exchangeRatesResult.data ?? []

  const balancesResult = await getAccountBalances(investmentAccounts)
  const accountBalances = balancesResult.balances

  // Calculate totals
  const totalUSD = includedAssets.reduce((sum, a) => sum + a.amount_usd, 0)
  const totalARS = includedAssets.reduce((sum, a) => sum + a.amount_ars, 0)
  const assetCount = assets.length
  const portfolioCount = investmentAccounts.length

  return (
    <div className="flex flex-col">
      <Header title="Activos" subtitle="Carteras de inversión y patrimonio">
        <div className="flex items-center gap-2">
          <PortfolioForm />
          <AssetForm
            investmentAccounts={activeInvestmentAccounts}
            accountBalances={accountBalances}
            cryptoPrices={cryptoPrices}
            exchangeRates={exchangeRates}
          />
        </div>
      </Header>

      <div className="space-y-6 p-6">
        {/* Summary Cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Total USD</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                US${totalUSD.toFixed(2)} <span className="text-sm font-normal text-muted-foreground">USD</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Total ARS</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${totalARS.toLocaleString("es-AR")} <span className="text-sm font-normal text-muted-foreground">ARS</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Activos</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                {assetCount} <span className="text-sm font-normal text-muted-foreground">registrados</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Carteras</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                {portfolioCount} <span className="text-sm font-normal text-muted-foreground">de inversión</span>
              </p>
            </div>
          </Card>
        </div>

        <AssetsList
          assets={assets}
          isAdmin={isAdmin}
          investmentAccounts={investmentAccounts}
          accountBalances={accountBalances}
          cryptoPrices={cryptoPrices}
          exchangeRates={exchangeRates}
        />
      </div>
    </div>
  )
}
