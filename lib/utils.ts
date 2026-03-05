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
