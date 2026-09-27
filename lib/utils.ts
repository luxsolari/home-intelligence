import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const AR_SHORT_MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

type CompactDateOptions = {
  includeYear?: boolean
  includeTime?: boolean
}

function toValidDate(input: Date | string | number): Date {
  if (input instanceof Date) return input

  if (typeof input === "string") {
    const dateOnlyMatch = input.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (dateOnlyMatch) {
      const [, year, month, day] = dateOnlyMatch
      return new Date(Number(year), Number(month) - 1, Number(day))
    }
  }

  return new Date(input)
}

export function formatDateCompactAR(input: Date | string | number, options: CompactDateOptions = {}): string {
  const { includeYear = true, includeTime = false } = options
  const date = toValidDate(input)

  if (Number.isNaN(date.getTime())) return "-"

  const day = String(date.getDate()).padStart(2, "0")
  const month = AR_SHORT_MONTHS[date.getMonth()] || ""
  const year = date.getFullYear()

  let result = includeYear ? `${day} ${month} ${year}` : `${day} ${month}`

  if (includeTime) {
    const hours = String(date.getHours()).padStart(2, "0")
    const minutes = String(date.getMinutes()).padStart(2, "0")
    result += ` ${hours}:${minutes}`
  }

  return result
}

function normalizeHexColor(color: string): string | null {
  const hex = color.trim().replace("#", "")

  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    return hex
      .split("")
      .map((char) => char + char)
      .join("")
      .toLowerCase()
  }

  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    return hex.toLowerCase()
  }

  return null
}


function hexToHsl(color: string): { h: number; s: number; l: number } {
  const normalized = normalizeHexColor(color)
  if (!normalized) return { h: 215, s: 16, l: 47 } // slate-500 fallback

  const r = parseInt(normalized.slice(0, 2), 16) / 255
  const g = parseInt(normalized.slice(2, 4), 16) / 255
  const b = parseInt(normalized.slice(4, 6), 16) / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min

  let h = 0
  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6
    else if (max === g) h = (b - r) / delta + 2
    else h = (r - g) / delta + 4
    h = Math.round(h * 60)
    if (h < 0) h += 360
  }

  const l = (max + min) / 2
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1))

  return { h, s: Math.round(s * 100), l: Math.round(l * 100) }
}

export function getUserBadgeStyle(color?: string) {
  // Keep avatar hue; fix saturation and lightness for readable badges.
  const { h } = hexToHsl(color || "#64748b")

  const lightBg   = `hsl(${h}, 70%, 32%)`
  const lightText = `#ffffff`

  const darkText   = `hsl(${h}, 75%, 72%)`
  const darkBorder = `hsl(${h}, 60%, 50%)`
  const darkBg     = `hsla(${h}, 65%, 40%, 0.15)`

  return {
    "--user-badge-bg-light":     lightBg,
    "--user-badge-border-light": lightBg,
    "--user-badge-text-light":   lightText,
    "--user-badge-bg-dark":      darkBg,
    "--user-badge-border-dark":  darkBorder,
    "--user-badge-text-dark":    darkText,
  }
}

/** Warning uses a dashed border; danger uses a filled badge. */
export type SeverityLevel = "neutral" | "success" | "warning" | "danger"

export function getSeverityBadgeStyle(level: SeverityLevel = "neutral"): string {
  switch (level) {
    case "success":
      return "border-income bg-income text-income-foreground"
    case "warning":
      return "border-dashed border-foreground/60 bg-transparent text-foreground"
    case "danger":
      return "border-destructive bg-destructive text-destructive-foreground"
    case "neutral":
    default:
      return "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"
  }
}

export function getTransactionTypeBadgeStyle(type: string) {
  switch (type) {
    case "income":
      return "border-income bg-income text-income-foreground"
    case "expense":
      return "border-expense bg-expense text-expense-foreground"
    case "transfer":
      return "border-transfer bg-transfer text-transfer-foreground"
    default:
      return ""
  }
}


export function getCategoryBadgeStyle() {
  return "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"
}

// Account type is taxonomy, not severity; its label carries the meaning.
export const ACCOUNT_TYPE_BADGE_CLASS = "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"


export function getStatusBadgeStyle(variant: "default" | "info" | "success" | "warning" | "danger" = "default") {
  switch (variant) {
    case "success":
      return getSeverityBadgeStyle("success")
    case "warning":
      return getSeverityBadgeStyle("warning")
    case "danger":
      return getSeverityBadgeStyle("danger")
    case "info":
    case "default":
    default:
      return getSeverityBadgeStyle("neutral")
  }
}


export function getChangeBadgeStyle(isPositive: boolean, isFavorable?: boolean) {
  const favorable = isFavorable !== undefined ? isFavorable : isPositive
  
  if (favorable) {
    return "bg-income/90 text-white border-income/90 dark:bg-income/25 dark:text-income dark:border-income/45"
  } else {
    return "bg-expense/90 text-white border-expense/90 dark:bg-expense/25 dark:text-expense dark:border-expense/45"
  }
}


export function getMetricBadgeStyle() {
  return "bg-muted/80 text-foreground border-border/80 dark:bg-muted/30 dark:text-foreground dark:border-border/60"
}


export function getSubscriptionStatusStyle(status: string) {
  switch (status) {
    case "activo":
      return getSeverityBadgeStyle("success")
    case "inactivo":
      return getSeverityBadgeStyle("danger")
    // Trials become paid; other non-active states are informational.
    case "en_prueba":
      return getSeverityBadgeStyle("warning")
    case "cancelado_pagado":
    case "gratis":
    case "exploracion":
    default:
      return getSeverityBadgeStyle("neutral")
  }
}


export function getAlertBadgeStyle(severity: "info" | "warning" | "danger" = "info") {
  switch (severity) {
    case "warning":
      return getSeverityBadgeStyle("warning")
    case "danger":
      return getSeverityBadgeStyle("danger")
    case "info":
    default:
      return getSeverityBadgeStyle("neutral")
  }
}

export function isDynamicServerUsageError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false

  const maybeError = error as { digest?: string; message?: string; description?: string }

  return (
    maybeError.digest === "DYNAMIC_SERVER_USAGE" ||
    (typeof maybeError.message === "string" && maybeError.message.includes("Dynamic server usage")) ||
    (typeof maybeError.description === "string" && maybeError.description.includes("Dynamic server usage"))
  )
}

/** Missing or expired sessions are expected anonymous requests. */
export function isMissingAuthSessionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false

  const maybeError = error as { name?: string; code?: string }

  return (
    maybeError.name === "AuthSessionMissingError" ||
    maybeError.code === "refresh_token_not_found"
  )
}

export function logServerError(context: string, error: unknown) {
  if (isDynamicServerUsageError(error)) return
  if (isMissingAuthSessionError(error)) return
  console.error(context, error)
}

/** Log noncritical client errors only in development. */
export function logClientError(context: string, error: unknown) {
  if (process.env.NODE_ENV === "development") {
    console.error(context, error)
  }
}

/** Ancho interno del `viewBox`; el SVG se estira al ancho disponible. */
export const SPARKLINE_VIEWBOX_WIDTH = 100

/** Aire vertical para que los extremos no queden pegados al borde. */
export const SPARKLINE_VERTICAL_PADDING = 0.15

export interface SparklinePoint {
  x: number
  y: number
}

/** SVG y grows downward; flat series is centered. */
export function buildSparklinePoints(values: number[], height: number): SparklinePoint[] {
  if (values.length === 0) return []

  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min
  const isFlat = !Number.isFinite(range) || range === 0

  const top = height * SPARKLINE_VERTICAL_PADDING
  const usable = height * (1 - SPARKLINE_VERTICAL_PADDING * 2)

  return values.map((value, index) => {
    const x =
      values.length === 1 ? 0 : (index / (values.length - 1)) * SPARKLINE_VIEWBOX_WIDTH
    const ratio = isFlat ? 0.5 : (value - min) / range
    return { x, y: top + (1 - ratio) * usable }
  })
}

/** `true` cuando la serie no varía y hay que dibujarla centrada. */
export function isFlatSeries(values: number[]): boolean {
  if (values.length === 0) return true
  const range = Math.max(...values) - Math.min(...values)
  return !Number.isFinite(range) || range === 0
}
