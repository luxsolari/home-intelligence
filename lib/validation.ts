import { z } from "zod"

/** Reject oversized arrays before visiting any child, independent of parser version. */
export function boundedArray<T extends z.ZodType>(element: T, limit: number, message: string) {
  return z.preprocess((value, context) => {
    if (Array.isArray(value) && value.length > limit) {
      context.addIssue({ code: "custom", message, fatal: true })
      return z.NEVER
    }
    return value
  }, z.array(element).max(limit, message))
}

export function exceedsArrayBudget(input: unknown, fields: readonly string[], limit: number): boolean {
  if (!input || typeof input !== "object") return false
  let count = 0
  for (const field of fields) {
    const value = (input as Record<string, unknown>)[field]
    if (Array.isArray(value)) count += value.length
    if (count > limit) return true
  }
  return false
}
