import type { AssetType, InvestmentRates } from "@/lib/types"

// Etiquetas y estilos compartidos por el módulo de inversiones.

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  crypto: "Cripto",
  stock: "Acción",
  cedear: "CEDEAR",
  bond: "Bono",
  fci: "FCI",
  real_estate: "Inmueble",
  hard_asset: "Activo físico",
}

export const ASSET_TYPE_ORDER: AssetType[] = [
  "crypto",
  "stock",
  "cedear",
  "fci",
  "bond",
  "real_estate",
  "hard_asset",
]

export const ASSET_TYPE_BADGE: Record<AssetType, string> = {
  crypto: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  stock: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  cedear: "bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300",
  bond: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300",
  fci: "bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300",
  real_estate: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300",
  hard_asset: "bg-stone-100 text-stone-800 dark:bg-stone-800/40 dark:text-stone-300",
}

/** Tipos con cantidad × precio (vs. valor declarado). */
export const QUANTITY_ASSET_TYPES: AssetType[] = ["crypto", "stock", "cedear", "fci", "bond"]

export type RateKey = "crypto" | "oficial" | "mep"

export const RATE_LABELS: Record<RateKey, string> = {
  crypto: "Cripto",
  oficial: "Oficial",
  mep: "MEP",
}

export function rateValue(rates: InvestmentRates, key: RateKey): number {
  const v = rates[key]
  return v && v > 0 ? v : rates.oficial || 1
}

/** Convierte un par (ARS, USD) a un total en USD usando el tipo de cambio (ARS por USD). */
export function toUsd(ars: number, usd: number, rate: number): number {
  return usd + (rate > 0 ? ars / rate : 0)
}

/** Convierte un par (ARS, USD) a un total en ARS. */
export function toArs(ars: number, usd: number, rate: number): number {
  return ars + usd * rate
}

export function fmtUsd(n: number): string {
  return `US$${Number(n).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function fmtArs(n: number): string {
  return `$${Number(n).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Fecha local de hoy en formato YYYY-MM-DD (sin parseo de strings de fecha). */
export function todayDateOnly(): string {
  return new Date().toLocaleDateString("en-CA")
}
