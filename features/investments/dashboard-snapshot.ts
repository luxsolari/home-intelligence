import { resolveAssetUnitPrice, resolveAssetValuation, resolveDualInvestmentLockedValue, resolveInvestmentRates } from "@/features/investments/rules"
import type { Asset, CryptoPrice, DualInvestment, ExchangeRate, MarketPrice } from "@/lib/types"

export type DashboardInvestmentInput = {
  future_event_review: boolean
  cash_ars: number
  cash_usd: number
  cash_ars_partial: boolean
  cash_usd_partial: boolean
  assets: Asset[]
  duals: DualInvestment[]
  crypto_coins: CryptoPrice[]
  crypto_symbols: CryptoPrice[]
  market_quotes: MarketPrice[]
  exchange_rates: ExchangeRate[]
}

export function deriveDashboardInvestment(input: DashboardInvestmentInput) {
  if (input.future_event_review !== false) throw new Error("Inversiones no disponibles: una cartera requiere revisión manual")
  const rates = resolveInvestmentRates(input.exchange_rates)
  if (!rates || !Number.isFinite(input.cash_ars) || !Number.isFinite(input.cash_usd)) {
    throw new Error("No hay cotizaciones válidas de USD Oficial y Cripto")
  }
  const byCoin = new Map(input.crypto_coins.map((price) => [price.coin_id, Number(price.price_usd)]))
  const bySymbol = new Map(input.crypto_symbols.map((price) => [price.symbol.trim().toUpperCase(), Number(price.price_usd)]))
  const byMarket = new Map(input.market_quotes.map((price) => [
    `${price.asset_class}:${price.asset_class === "fci" ? price.symbol.trim().toLowerCase() : price.symbol.trim().toUpperCase()}`,
    Number(price.price_ars),
  ]))
  const cryptoPrice = (coinId: string | null, symbol: string | null) => coinId
    ? byCoin.get(coinId) ?? null
    : bySymbol.get(symbol?.trim().toUpperCase() ?? "") ?? null
  const assetMap = new Map(input.assets.map((asset) => [asset.id, asset]))
  const total = { cash_ars: input.cash_ars, cash_usd: input.cash_usd, value_ars: 0, value_usd: 0, unpriced_asset_count: 0 }

  for (const asset of input.assets) {
    if (asset.status === "closed") continue
    const symbol = asset.type === "fci" ? asset.name.trim().toLowerCase() : asset.ticker?.trim().toUpperCase()
    const unit = resolveAssetUnitPrice(asset.type, {
      cryptoPriceUsd: cryptoPrice(asset.coin_id, asset.ticker),
      marketPriceArs: symbol ? byMarket.get(`${asset.type}:${symbol}`) : null,
      manualUnitPriceUsd: asset.current_unit_price_usd,
      manualUnitPriceArs: asset.current_unit_price_ars,
    })
    const value = resolveAssetValuation(asset, unit)
    total.value_ars += value.value_ars
    total.value_usd += value.value_usd
    if (value.price_unavailable) total.unpriced_asset_count += 1
  }
  for (const dual of input.duals) {
    const source = assetMap.get(dual.source_asset_id)
    const locked = resolveDualInvestmentLockedValue({
      direction: dual.direction,
      principalQuantity: Number(dual.principal_quantity),
      strikePrice: Number(dual.strike_price),
      principalCostBasisArs: Number(dual.principal_cost_basis_ars),
      principalCostBasisUsd: Number(dual.principal_cost_basis_usd),
    }, {
      sourceUnitPriceUsd: source ? cryptoPrice(source.coin_id, source.ticker) : null,
      counterUnitPriceUsd: cryptoPrice(dual.counter_coin_id, dual.counter_ticker),
    })
    if (locked.price_unavailable) {
      total.unpriced_asset_count += 1
    } else {
      total.value_ars += locked.value_ars
      total.value_usd += locked.value_usd
    }
  }
  return { total, rates, exchangeRates: input.exchange_rates, cashPartial: { ars: input.cash_ars_partial !== false, usd: input.cash_usd_partial !== false } }
}
