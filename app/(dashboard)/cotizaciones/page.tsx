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
      <Header title="Cotizaciones" subtitle="Dólar, criptomonedas y tipos de cambio en vivo" />

      <div className="mx-auto w-full max-w-[1600px] space-y-10 p-4 sm:p-6 lg:p-8">
        {hasNoRates && (
          <Card className="border-border bg-muted/30">
            <div className="flex items-center gap-3 p-4">
              <AlertCircle className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium text-foreground">Sin cotizaciones registradas</p>
                <p className="text-sm text-muted-foreground">
                  Usá el botón &quot;Sincronizar y guardar&quot; para obtener las cotizaciones actuales automáticamente desde dolarapi.com.
                </p>
              </div>
            </div>
          </Card>
        )}

        <section aria-labelledby="cotizaciones-dolar" className="space-y-5">
          <h2 id="cotizaciones-dolar" className="tri-section-heading">01 — Tipos de cambio</h2>
          <ExchangeRateForm currentRates={currentRates} refreshInterval={refreshInterval} />
        </section>

        <section aria-labelledby="cotizaciones-cripto" className="space-y-5">
          <h2 id="cotizaciones-cripto" className="tri-section-heading">02 — Criptomonedas</h2>
          <CryptoPricesPanel refreshInterval={refreshInterval} trackedCoinIds={trackedCoinIds} />
        </section>

        <section aria-labelledby="cotizaciones-historial" className="space-y-5">
          <h2 id="cotizaciones-historial" className="tri-section-heading">03 — Historial</h2>
          {history.length > 0 && <ExchangeRateHistory history={history} />}

          <CryptoPricesHistory history={cryptoHistoryResult.success ? cryptoHistoryResult.data : []} />
        </section>
      </div>
    </div>
  )
}
