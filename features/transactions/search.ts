/** Strip PostgREST separators and ilike wildcards from free-text search. */

/** Characters reserved by PostgREST `or(...)` or `ilike`. */
const RESERVED = /[,()*%_\\"'.:]/g

/** Limit search terms to bound the generated query. */
export const MAX_SEARCH_TOKENS = 5

/** Bound each term sent to the database. */
const MAX_TOKEN_LENGTH = 40

/**
 * Tokenize free-text search. Each token must match some field:
 * AND across tokens, OR across fields.
 */
export function tokenizeSearch(value: string | null | undefined): string[] {
  if (!value) return []

  const tokens: string[] = []
  for (const raw of value.split(/\s+/)) {
    const cleaned = raw.replace(RESERVED, "").trim().slice(0, MAX_TOKEN_LENGTH)
    if (cleaned.length === 0) continue
    if (tokens.includes(cleaned)) continue
    tokens.push(cleaned)
    if (tokens.length === MAX_SEARCH_TOKENS) break
  }
  return tokens
}

/** Normalize the `?q=` URL value, or return `undefined` when empty. */
export function normalizeSearchParam(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim()
  if (!trimmed) return undefined
  return tokenizeSearch(trimmed).length > 0 ? trimmed : undefined
}
