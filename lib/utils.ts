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
