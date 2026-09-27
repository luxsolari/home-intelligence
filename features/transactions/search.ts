/**
 * Normalización de la búsqueda libre de transacciones.
 *
 * El término entra tal como lo escribe la persona y termina dentro de un filtro
 * `or(...)` de PostgREST, cuya sintaxis usa comas, paréntesis y puntos como
 * separadores. Además `%`, `_` y `*` son comodines de `ilike`. Todo eso se
 * elimina acá para que un término no pueda alterar la consulta ni convertirse
 * en un comodín involuntario.
 */

/** Caracteres con significado en la sintaxis `or(...)` de PostgREST o en `ilike`. */
const RESERVED = /[,()*%_\\"'.:]/g

/** Máximo de términos considerados; evita una consulta por cada palabra tipeada. */
export const MAX_SEARCH_TOKENS = 5

/** Largo máximo de cada término, para acotar el patrón enviado a la base. */
const MAX_TOKEN_LENGTH = 40

/**
 * Convierte un término de búsqueda en la lista de tokens a aplicar.
 * Cada token debe aparecer en algún campo (AND entre tokens, OR entre campos).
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

/** Normaliza el valor que viaja en la URL (`?q=`), o `undefined` si queda vacío. */
export function normalizeSearchParam(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim()
  if (!trimmed) return undefined
  return tokenizeSearch(trimmed).length > 0 ? trimmed : undefined
}
