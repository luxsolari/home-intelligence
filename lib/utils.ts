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

function darkenHexColor(color: string, factor = 0.45): string {
  const normalized = normalizeHexColor(color)
  if (!normalized) return "#334155"

  const red = Math.max(0, Math.floor(parseInt(normalized.slice(0, 2), 16) * factor))
  const green = Math.max(0, Math.floor(parseInt(normalized.slice(2, 4), 16) * factor))
  const blue = Math.max(0, Math.floor(parseInt(normalized.slice(4, 6), 16) * factor))

  return `#${red.toString(16).padStart(2, "0")}${green.toString(16).padStart(2, "0")}${blue.toString(16).padStart(2, "0")}`
}

function hexToRgb(color: string) {
  const normalized = normalizeHexColor(color)
  if (!normalized) return { r: 100, g: 116, b: 139 }

  return {
    r: parseInt(normalized.slice(0, 2), 16),
    g: parseInt(normalized.slice(2, 4), 16),
    b: parseInt(normalized.slice(4, 6), 16),
  }
}

export function getUserBadgeStyle(color?: string) {
  const baseColor = color || "#64748b"
  const darkColor = darkenHexColor(baseColor, 0.45)
  const { r, g, b } = hexToRgb(baseColor)

  return {
    "--user-badge-bg-light": darkColor,
    "--user-badge-border-light": darkColor,
    "--user-badge-text-light": "#ffffff",
    "--user-badge-bg-dark": `rgba(${r}, ${g}, ${b}, 0.25)`,
    "--user-badge-border-dark": `rgba(${r}, ${g}, ${b}, 0.45)`,
    "--user-badge-text-dark": baseColor,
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
