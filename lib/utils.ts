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

/**
 * Convert a Date to YYYY-MM-DD format using local timezone (not UTC)
 * Essential for date-only fields to avoid timezone-induced off-by-one errors
 * (e.g., recording tomorrow's date when it's still today locally)
 */
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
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
  // Avatar colors are extracted from photos and can be very desaturated
  // (e.g. warm-toned skin tones all cluster around hue 20-30°, s ~15%).
  // We therefore USE the hue as a unique per-user identity signal but
  // IGNORE the source saturation/lightness entirely, substituting fixed
  // values that guarantee vibrant, readable, visually-distinct badges in
  // both themes.
  const { h } = hexToHsl(color || "#64748b")

  // Light mode: rich, saturated pill with white text.
  // Fixed 70% saturation ensures the hue is always vivid and identifiable.
  const lightBg   = `hsl(${h}, 70%, 32%)`
  const lightText = `#ffffff`

  // Dark mode: bright coloured text on a very faint tinted background.
  // We nudge saturation slightly higher than light mode so the text pops
  // against the dark surface.  No opacity trick needed on the border.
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

export function getTransactionTypeBadgeStyle(type: string) {
  switch (type) {
    case "income":
      return "bg-income/90 text-white border-income/90 dark:bg-income/25 dark:text-income dark:border-income/45"
    case "expense":
      return "bg-expense/90 text-white border-expense/90 dark:bg-expense/25 dark:text-expense dark:border-expense/45"
    case "transfer":
      return "bg-transfer/90 text-white border-transfer/90 dark:bg-transfer/25 dark:text-transfer dark:border-transfer/45"
    default:
      return ""
  }
}

/**
 * Returns theme-aware badge classes for category badges
 * Light mode: dark border + muted background
 * Dark mode: transparent background with border
 */
export function getCategoryBadgeStyle() {
  return "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"
}

export function getAccountTypeBadgeStyle(type: string | null): string {
  switch (type) {
    case "cash":
      return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
    case "bank":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
    case "digital_wallet":
      return "bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300"
    case "credit_card":
      return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
    case "investment":
      return "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300"
    case "legacy":
      return "border-border bg-muted/60 text-muted-foreground dark:bg-muted/20"
    default:
      return "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"
  }
}

/**
 * Returns theme-aware badge classes for asset type badges
 * Light mode: colored background + dark text
 * Dark mode: dark tinted background + light text
 */
export function getAssetTypeBadgeStyle(type: string | null): string {
  switch (type) {
    case "crypto":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
    case "stocks":
      return "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300"
    case "savings":
      return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
    case "other":
      return "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300"
    default:
      return "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"
  }
}

/**
 * Returns theme-aware badge classes for status/info badges
 * Light mode: medium fill + white text
 * Dark mode: tinted background + colored text
 */
export function getStatusBadgeStyle(variant: "default" | "info" | "success" | "warning" | "danger" = "default") {
  switch (variant) {
    case "info":
      return "bg-blue-600 text-white border-blue-600 dark:bg-blue-500/25 dark:text-blue-400 dark:border-blue-500/45"
    case "success":
      return "bg-income/90 text-white border-income/90 dark:bg-income/25 dark:text-income dark:border-income/45"
    case "warning":
      return "bg-amber-600 text-white border-amber-600 dark:bg-amber-500/25 dark:text-amber-400 dark:border-amber-500/45"
    case "danger":
      return "bg-expense/90 text-white border-expense/90 dark:bg-expense/25 dark:text-expense dark:border-expense/45"
    case "default":
    default:
      return "bg-slate-600 text-white border-slate-600 dark:bg-slate-500/25 dark:text-slate-300 dark:border-slate-500/45"
  }
}

/**
 * Returns theme-aware badge classes for change indicators (positive/negative)
 * Light mode: dark fill + white text
 * Dark mode: tinted background + colored text
 */
export function getChangeBadgeStyle(isPositive: boolean, isFavorable?: boolean) {
  // If isFavorable is not specified, default based on positive/negative
  const favorable = isFavorable !== undefined ? isFavorable : isPositive
  
  if (favorable) {
    return "bg-income/90 text-white border-income/90 dark:bg-income/25 dark:text-income dark:border-income/45"
  } else {
    return "bg-expense/90 text-white border-expense/90 dark:bg-expense/25 dark:text-expense dark:border-expense/45"
  }
}

/**
 * Returns theme-aware badge classes for metric/secondary badges
 * Light mode: subtle fill + dark text
 * Dark mode: subtle tinted background + light text
 */
export function getMetricBadgeStyle() {
  return "bg-muted/80 text-foreground border-border/80 dark:bg-muted/30 dark:text-foreground dark:border-border/60"
}

/**
 * Returns theme-aware badge classes for subscription status badges
 */
export function getSubscriptionStatusStyle(status: string) {
  switch (status) {
    case "activo":
      return "bg-income/90 text-white border-income/90 dark:bg-income/25 dark:text-income dark:border-income/45"
    case "cancelado_pagado":
      return "bg-amber-600 text-white border-amber-600 dark:bg-amber-500/25 dark:text-amber-400 dark:border-amber-500/45"
    case "inactivo":
      return "bg-expense/90 text-white border-expense/90 dark:bg-expense/25 dark:text-expense dark:border-expense/45"
    case "en_prueba":
      return "bg-orange-700 text-white border-orange-700 dark:bg-orange-600/25 dark:text-orange-400 dark:border-orange-600/45"
    case "gratis":
      return "bg-teal-600 text-white border-teal-600 dark:bg-teal-500/25 dark:text-teal-400 dark:border-teal-500/45"
    case "exploracion":
      return "bg-slate-500 text-white border-slate-500 dark:bg-slate-400/25 dark:text-slate-300 dark:border-slate-400/45"
    default:
      return "bg-slate-600 text-white border-slate-600 dark:bg-slate-500/25 dark:text-slate-300 dark:border-slate-500/45"
  }
}

/**
 * Returns theme-aware badge classes for alert badges (trials, renewals, etc.)
 * Light mode: colored background + dark text
 * Dark mode: dark background + light colored text
 */
export function getAlertBadgeStyle(severity: "info" | "warning" | "danger" = "info") {
  switch (severity) {
    case "info":
      return "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950 dark:text-blue-200 dark:border-blue-800"
    case "warning":
      return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-800"
    case "danger":
      return "bg-red-100 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-200 dark:border-red-800"
    default:
      return "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950 dark:text-blue-200 dark:border-blue-800"
  }
}
