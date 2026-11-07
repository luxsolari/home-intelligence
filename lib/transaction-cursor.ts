import { isDateOnlyString } from "@/lib/date-utils"

type CursorRow = {
  id: string
  transaction_date: string | null
  transaction_occurred_at?: string | null
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/

function isRealDate(value: string): boolean {
  return isDateOnlyString(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}

export function encodeTransactionCursor(row: CursorRow): string {
  return Buffer.from(JSON.stringify([row.transaction_date, row.transaction_occurred_at ?? null, row.id])).toString("base64url")
}

export function transactionCursorFilter(cursor: string): string | null {
  if (cursor.length > 256 || !/^[A-Za-z0-9_-]+$/.test(cursor)) return null
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"))
    if (!Array.isArray(value) || value.length !== 3) return null
    const [date, occurredAt, id]: unknown[] = value
    if (!(date === null || (typeof date === "string" && isRealDate(date)))) return null
    if (!(occurredAt === null || (typeof occurredAt === "string" && timestampPattern.test(occurredAt) && isRealDate(occurredAt.slice(0, 10)) && Number.isFinite(Date.parse(occurredAt))))) return null
    if (typeof id !== "string" || !uuidPattern.test(id)) return null

    const sameDate = occurredAt === null
      ? `and(transaction_occurred_at.is.null,id.lt.${id})`
      : `transaction_occurred_at.lt."${occurredAt}",transaction_occurred_at.is.null,and(transaction_occurred_at.eq."${occurredAt}",id.lt.${id})`
    return date === null
      ? `and(transaction_date.is.null,or(${sameDate}))`
      : `transaction_date.lt.${date},transaction_date.is.null,and(transaction_date.eq.${date},or(${sameDate}))`
  } catch {
    return null
  }
}
