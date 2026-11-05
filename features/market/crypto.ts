export const COIN_META: Record<string, { symbol: string; name: string }> = {
  bitcoin: { symbol: "BTC", name: "Bitcoin" },
  ethereum: { symbol: "ETH", name: "Ethereum" },
  tether: { symbol: "USDT", name: "Tether" },
  "usd-coin": { symbol: "USDC", name: "USD Coin" },
  binancecoin: { symbol: "BNB", name: "BNB" },
  solana: { symbol: "SOL", name: "Solana" },
  ripple: { symbol: "XRP", name: "Ripple" },
  dogecoin: { symbol: "DOGE", name: "Dogecoin" },
  cardano: { symbol: "ADA", name: "Cardano" },
  polkadot: { symbol: "DOT", name: "Polkadot" },
  chainlink: { symbol: "LINK", name: "Chainlink" },
  "avalanche-2": { symbol: "AVAX", name: "Avalanche" },
  "matic-network": { symbol: "MATIC", name: "Polygon" },
  "the-open-network": { symbol: "TON", name: "TON" },
  "shiba-inu": { symbol: "SHIB", name: "Shiba Inu" },
  "wrapped-bitcoin": { symbol: "WBTC", name: "Wrapped Bitcoin" },
  "dai": { symbol: "DAI", name: "Dai" },
  "litecoin": { symbol: "LTC", name: "Litecoin" },
  "uniswap": { symbol: "UNI", name: "Uniswap" },
  "cosmos": { symbol: "ATOM", name: "Cosmos" },
  "near": { symbol: "NEAR", name: "NEAR Protocol" },
  "aptos": { symbol: "APT", name: "Aptos" },
  "arbitrum": { symbol: "ARB", name: "Arbitrum" },
  "optimism": { symbol: "OP", name: "Optimism" },
  "sui": { symbol: "SUI", name: "Sui" },
  "pepe": { symbol: "PEPE", name: "Pepe" },
}

export const DEFAULT_TRACKED_CRYPTOS = "bitcoin,ethereum,solana,ripple,cardano,polkadot,chainlink,avalanche-2"

export function parseCryptoMetadata(value: string | null | undefined): Record<string, { symbol: string; name: string }> {
  try {
    const parsed: unknown = JSON.parse(value || "[]")
    if (!Array.isArray(parsed)) return {}
    return Object.fromEntries(parsed.filter((coin) => coin && typeof coin.id === "string" && typeof coin.symbol === "string" && typeof coin.name === "string")
      .map((coin) => [coin.id, { symbol: coin.symbol.trim().toUpperCase(), name: coin.name }]))
  } catch {
    return {}
  }
}

/** Quote sync covers personal watchlists and held positions, not just global defaults. */
export function collectTrackedCoinIds(values: (string | null | undefined)[], heldCoinIds: (string | null)[] = []): string[] {
  return [...new Set([...values.flatMap((value) => value?.split(",") ?? []), ...heldCoinIds]
    .map((id) => id?.trim() ?? "").filter((id) => /^[a-z0-9][a-z0-9-]{0,79}$/.test(id)))]
}

export function toFallbackSymbol(coinId: string) {
  return coinId
    .split("-")
    .filter(Boolean)
    .map((part) => part.slice(0, 3))
    .join("")
    .toUpperCase()
    .slice(0, 8)
}

export function toFallbackName(coinId: string) {
  return coinId
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

