import { ExchangeRatesPanel } from "@/features/dashboard/ui/financial-cards"
import { CryptoPricesPanel } from "@/features/market/ui/price-panels"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import type { CryptoPrice, ExchangeRate } from "@/lib/types"
import {
  DOLAR_CASA_TO_RATE_TYPE,
  buildExchangeSparklineByType,
  fetchLiveCryptoFallbackByIds,
  fetchProviderCryptoSparklines,
  fetchProviderExchangeSparklines,
} from "@/features/market/dashboard-price-series"

const CRYPTO_COLORS: Record<string, string> = {
  bitcoin: "#F7931A",
  ethereum: "#627EEA",
  solana: "#9945FF",
  ripple: "#23292F",
  cardano: "#0033AD",
  polkadot: "#E6007A",
  chainlink: "#2A5ADA",
  "avalanche-2": "#E84142",
  "matic-network": "#8247E5",
  "the-open-network": "#0098EA",
}

const RATE_LABELS: Record<string, string> = {
  usd_oficial: "Oficial",
  usd_crypto: "Crypto",
  usd_tarjeta: "Tarjeta",
  usd_mep: "MEP",
}

interface MarketSectionProps {
  exchangeRates: ExchangeRate[]
  exchangeHistory: ExchangeRate[]
  cryptoPrices: CryptoPrice[]
  cryptoLatestTimestamp: string | null
  cryptoSparklineFallback: Record<string, { usd: number[]; ars: number[] }>
  trackedCryptosSetting: string | null
  customCryptosSetting: string | null
  refreshInterval: number
  userTimezone: string
}

function parseCustomCryptoMeta(setting: string | null): Record<string, { symbol?: string; name?: string }> {
  try {
    const parsed = JSON.parse(setting || "[]") as Array<{ id: string; symbol?: string; name?: string }>
    if (!Array.isArray(parsed)) return {}
    return Object.fromEntries(
      parsed
        .filter((item) => item?.id)
        .map((item) => [item.id, { symbol: item.symbol, name: item.name }]),
    ) as Record<string, { symbol?: string; name?: string }>
  } catch {
    return {}
  }
}

export async function MarketSection({
  exchangeRates,
  exchangeHistory,
  cryptoPrices,
  cryptoLatestTimestamp,
  cryptoSparklineFallback,
  trackedCryptosSetting,
  customCryptosSetting,
  refreshInterval,
  userTimezone,
}: MarketSectionProps) {
  const trackedCoinIds = (trackedCryptosSetting || "")
    .split(",")
    .map((coin) => coin.trim())
    .filter(Boolean)
  const customCryptoMetaById = parseCustomCryptoMeta(customCryptosSetting)

  const latestExchangeTimestamp = exchangeRates
    .map((rate) => rate.created_at)
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0]
  const lastUpdated = latestExchangeTimestamp
    ? formatDateTimeInTZ(latestExchangeTimestamp, userTimezone)
    : "-"
  const formattedRates = exchangeRates.map((rate) => ({
    type: rate.rate_type,
    label: RATE_LABELS[rate.rate_type] || rate.rate_type,
    buy: rate.buy_rate,
    sell: rate.sell_rate,
    spread: rate.spread,
  }))

  const filteredLatestCryptoPrices = trackedCoinIds.length > 0
    ? cryptoPrices.filter((price) => trackedCoinIds.includes(price.coin_id))
    : cryptoPrices
  const missingTrackedCoinIds = trackedCoinIds.length > 0
    ? trackedCoinIds.filter((coinId) => !filteredLatestCryptoPrices.some((price) => price.coin_id === coinId))
    : []

  const [liveMissingCryptoPrices, exchangeSparklineProvider, initialCryptoSparklineProvider] = await Promise.all([
    fetchLiveCryptoFallbackByIds(missingTrackedCoinIds),
    fetchProviderExchangeSparklines(),
    fetchProviderCryptoSparklines(filteredLatestCryptoPrices),
  ])
  const cryptoSparklineProvider = liveMissingCryptoPrices.length > 0
    ? { ...initialCryptoSparklineProvider, ...(await fetchProviderCryptoSparklines(liveMissingCryptoPrices)) }
    : initialCryptoSparklineProvider
  const mergedLatestCryptoPrices = [...filteredLatestCryptoPrices, ...liveMissingCryptoPrices].sort(
    (a, b) => (b.market_cap_usd || 0) - (a.market_cap_usd || 0),
  )

  const exchangeSparklineFallback = buildExchangeSparklineByType(exchangeHistory, latestExchangeTimestamp)
  const exchangeSparklineByType = Object.fromEntries(
    Object.keys(DOLAR_CASA_TO_RATE_TYPE).map((casa) => {
      const rateType = DOLAR_CASA_TO_RATE_TYPE[casa]
      const provider = exchangeSparklineProvider[rateType] || []
      const fallback = exchangeSparklineFallback[rateType] || []
      return [rateType, provider.length > 1 ? provider : fallback]
    }),
  ) as Record<string, number[]>

  const latestCryptoPricesWithSparklines = mergedLatestCryptoPrices.map((price) => {
    const customMeta = customCryptoMetaById[price.coin_id]
    return {
      id: price.coin_id,
      symbol: customMeta?.symbol || price.symbol,
      name: customMeta?.name || price.name,
      color: CRYPTO_COLORS[price.coin_id] || "#888888",
      price_usd: price.price_usd,
      price_ars: price.price_ars,
      market_cap_usd: price.market_cap_usd || 0,
      change_24h_usd: price.change_24h_usd || 0,
      change_24h_ars: price.change_24h_ars || 0,
      sparkline_usd:
        (cryptoSparklineProvider[price.coin_id]?.usd?.length || 0) > 1
          ? cryptoSparklineProvider[price.coin_id].usd
          : cryptoSparklineFallback[price.coin_id]?.usd || [],
      sparkline_ars:
        (cryptoSparklineProvider[price.coin_id]?.ars?.length || 0) > 1
          ? cryptoSparklineProvider[price.coin_id].ars
          : cryptoSparklineFallback[price.coin_id]?.ars || [],
    }
  })

  const latestCryptoUpdated = cryptoLatestTimestamp
    ? formatDateTimeInTZ(cryptoLatestTimestamp, userTimezone)
    : null

  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <ExchangeRatesPanel rates={formattedRates} lastUpdated={lastUpdated} sparklineByType={exchangeSparklineByType} />
      <CryptoPricesPanel
        refreshInterval={refreshInterval}
        mode="history"
        initialPrices={latestCryptoPricesWithSparklines}
        lastUpdated={latestCryptoUpdated}
        trackedCoinIds={trackedCoinIds}
      />
    </div>
  )
}
