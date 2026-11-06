/** Reset pagination only on the movement screens that own this parameter. */
export function withoutMovementCursor(pathname: string, search: string, hash: string): string | null {
  if (pathname !== "/transacciones" && !/^\/cuentas\/[^/]+$/.test(pathname)) return null
  const params = new URLSearchParams(search)
  if (!params.has("after")) return null
  params.delete("after")
  const query = params.toString()
  return `${pathname}${query ? `?${query}` : ""}${hash}`
}
