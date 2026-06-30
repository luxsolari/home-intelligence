export const LARGE_AMOUNT_FALLBACK = 100000
export const LARGE_AMOUNT_MIN_COUNT = 10
export const LARGE_AMOUNT_WINDOWS = [3, 6, 12] as const
export const LARGE_AMOUNT_MULTIPLIERS = [2, 3, 5] as const
export type LargeAmountWindow = (typeof LARGE_AMOUNT_WINDOWS)[number]
export type LargeAmountMultiplier = (typeof LARGE_AMOUNT_MULTIPLIERS)[number]
export interface WindowAvg { avg: number; count: number }
