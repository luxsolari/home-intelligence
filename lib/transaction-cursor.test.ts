import { describe, expect, it } from "vitest"
import { encodeTransactionCursor, transactionCursorFilter } from "./transaction-cursor"

const id = "10000000-0000-4000-8000-000000000001"

describe("transaction cursor", () => {
  it("continues after a timestamp using id to break ties and includes null times", () => {
    const cursor = encodeTransactionCursor({ id, transaction_date: "2026-09-09", transaction_occurred_at: "2026-09-09T18:00:00+00:00" })
    expect(transactionCursorFilter(cursor)).toContain(`transaction_occurred_at.is.null,and(transaction_occurred_at.eq."2026-09-09T18:00:00+00:00",id.lt.${id})`)
  })

  it("continues through null dates and null timestamps", () => {
    const cursor = encodeTransactionCursor({ id, transaction_date: null, transaction_occurred_at: null })
    expect(transactionCursorFilter(cursor)).toBe(`and(transaction_date.is.null,or(and(transaction_occurred_at.is.null,id.lt.${id})))`)
  })

  it("rejects impossible cursor dates rather than generating invalid database filters", () => {
    const invalid = encodeTransactionCursor({ id, transaction_date: "2026-02-30" })
    expect(transactionCursorFilter(invalid)).toBeNull()
  })

  it("rejects impossible dates in cursor timestamps", () => {
    const invalid = encodeTransactionCursor({ id, transaction_date: "2026-03-01", transaction_occurred_at: "2026-02-30T12:00:00Z" })
    expect(transactionCursorFilter(invalid)).toBeNull()
  })

  it("rejects malformed and injected cursors", () => {
    expect(transactionCursorFilter("invalid")).toBeNull()
    expect(transactionCursorFilter(encodeTransactionCursor({ id: "x),id.not.is.null", transaction_date: "2026-09-09" }))).toBeNull()
  })
})
