export const MARKET_HISTORY_RETENTION_KEY = "market_history_retention_days"
export const DEFAULT_MARKET_HISTORY_RETENTION_DAYS = 90
export const MARKET_HISTORY_RETENTION_OPTIONS = [30, 90, 180, 365] as const

export function normalizeMarketHistoryRetentionDays(value: string | null | undefined): number {
  const parsed = Number.parseInt(value ?? "", 10)
  if (!Number.isFinite(parsed)) return DEFAULT_MARKET_HISTORY_RETENTION_DAYS
  return Math.min(365, Math.max(7, parsed))
}
