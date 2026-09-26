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

// El tipo de activo es taxonomía, no severidad: la etiqueta ya dice "Cripto" o
// "CEDEAR", así que los siete tonos no aportaban lectura y competían con la
// paleta. Se mantienen como mapa por si un tipo llega a necesitar tratamiento
// propio, pero hoy todos comparten el badge neutro.
const NEUTRAL_BADGE =
  "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"

export const ASSET_TYPE_BADGE: Record<AssetType, string> = {
  crypto: NEUTRAL_BADGE,
  stock: NEUTRAL_BADGE,
  cedear: NEUTRAL_BADGE,
  bond: NEUTRAL_BADGE,
  fci: NEUTRAL_BADGE,
  real_estate: NEUTRAL_BADGE,
  hard_asset: NEUTRAL_BADGE,
}

/** Tipos con cantidad × precio (vs. valor declarado). Definición única en lib/asset-valuation-utils. */
export { QUANTITY_ASSET_TYPES } from "@/lib/asset-valuation-utils"

export type RateKey = "crypto" | "oficial" | "mep"

export const RATE_LABELS: Record<RateKey, string> = {
  crypto: "Cripto",
  oficial: "Oficial",
  mep: "MEP",
}

export function rateValue(rates: InvestmentRates, key: RateKey): number {
  const v = rates[key]
  if (!Number.isFinite(v) || v <= 0) throw new Error("Cotización no disponible")
  return v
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

export function fmtSignedUsd(n: number): string {
  const sign = n >= 0 ? "+" : "-"
  return `${sign}US$${Math.abs(n).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Ganancia/pérdida en USD y % entre un valor actual y su costo base (vía FX). */
export function pnl(
  valueArs: number,
  valueUsd: number,
  costArs: number,
  costUsd: number,
  rate: number,
): { abs: number; pct: number } {
  const value = toUsd(valueArs, valueUsd, rate)
  const cost = toUsd(costArs, costUsd, rate)
  const abs = value - cost
  return { abs, pct: cost > 0 ? (abs / cost) * 100 : 0 }
}

/** Clase de color para una cifra de P&L. */
export function pnlColor(n: number): string {
  if (n > 0) return "text-income"
  if (n < 0) return "text-destructive"
  return "text-muted-foreground"
}

/** Fecha local de hoy en formato YYYY-MM-DD (sin parseo de strings de fecha). */
export function todayDateOnly(): string {
  return new Date().toLocaleDateString("en-CA")
}
