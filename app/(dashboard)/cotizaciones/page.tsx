import { Header } from "@/components/layout/header"
import { getLatestExchangeRates, getExchangeRateHistory } from "@/lib/actions/exchange-rates"
import { getCryptoPriceHistory } from "@/lib/actions/crypto-prices"
import { ExchangeRateForm } from "@/components/cotizaciones/exchange-rate-form"
import { ExchangeRateHistory } from "@/components/cotizaciones/exchange-rate-history"
import { CryptoPricesHistory } from "@/components/cotizaciones/crypto-prices-history"
import { CryptoPricesPanel } from "@/components/cotizaciones/crypto-prices-panel"
import { Card } from "@/components/ui/card"
import { AlertCircle } from "lucide-react"
import { getSetting } from "@/lib/actions/settings"

export default async function CotizacionesPage() {
  const [ratesResult, historyResult, cryptoHistoryResult, refreshIntervalSetting, trackedCryptosSetting] = await Promise.all([
    getLatestExchangeRates(),
    getExchangeRateHistory(120),
    getCryptoPriceHistory(200),
    getSetting("rates_refresh_interval"),
    getSetting("tracked_cryptos"),
  ])

  const refreshInterval = parseInt(refreshIntervalSetting || "5")
  const trackedCoinIds = (trackedCryptosSetting || "")
    .split(",")
    .map((coin) => coin.trim())
    .filter(Boolean)

  const rates = ratesResult.success ? ratesResult.data : []
  const history = historyResult.success ? historyResult.data : []

  const currentRates = {
    oficial: {
      buy: rates.find((r) => r.rate_type === "usd_oficial")?.buy_rate || 0,
      sell: rates.find((r) => r.rate_type === "usd_oficial")?.sell_rate || 0,
    },
    crypto: {
      buy: rates.find((r) => r.rate_type === "usd_crypto")?.buy_rate || 0,
      sell: rates.find((r) => r.rate_type === "usd_crypto")?.sell_rate || 0,
    },
    tarjeta: {
      buy: rates.find((r) => r.rate_type === "usd_tarjeta")?.buy_rate || 0,
      sell: rates.find((r) => r.rate_type === "usd_tarjeta")?.sell_rate || 0,
    },
    mep: {
      buy: rates.find((r) => r.rate_type === "usd_mep")?.buy_rate || 0,
      sell: rates.find((r) => r.rate_type === "usd_mep")?.sell_rate || 0,
    },
  }

  const hasNoRates = rates.length === 0

  return (
    <div className="flex flex-col">
      <Header title="Cotizaciones" subtitle="Dolar, criptomonedas y tipos de cambio en vivo" />

      <div className="space-y-6 p-6">
        {hasNoRates && (
          <Card className="border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950">
            <div className="flex items-center gap-3 p-4">
              <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="text-sm font-medium text-amber-900 dark:text-amber-100">Sin cotizaciones registradas</p>
                <p className="text-sm text-amber-700 dark:text-amber-300">
                  Usa el boton &quot;Sincronizar y guardar&quot; para obtener las cotizaciones actuales automaticamente desde dolarapi.com.
                </p>
              </div>
            </div>
          </Card>
        )}

          <ExchangeRateForm currentRates={currentRates} refreshInterval={refreshInterval} />

        <CryptoPricesPanel refreshInterval={refreshInterval} trackedCoinIds={trackedCoinIds} />

        {history.length > 0 && <ExchangeRateHistory history={history} />}

        <CryptoPricesHistory history={cryptoHistoryResult.success ? cryptoHistoryResult.data : []} />
      </div>
    </div>
  )
}
