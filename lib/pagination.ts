export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

export type PageSize = (typeof PAGE_SIZE_OPTIONS)[number]

export const DEFAULT_PAGE_SIZE: PageSize = 25

export function isPageSize(value: unknown): value is PageSize {
  return typeof value === "number" && PAGE_SIZE_OPTIONS.includes(value as PageSize)
}

export function parsePageSize(value: string | number | null | undefined): PageSize | null {
  if (typeof value === "number") return isPageSize(value) ? value : null
  if (typeof value !== "string" || !value.trim()) return null
  const parsed = Number(value)
  return isPageSize(parsed) ? parsed : null
}

export function normalizePageSize(value: string | number | null | undefined): PageSize {
  return parsePageSize(value) ?? DEFAULT_PAGE_SIZE
}

export function clampPage(page: number, totalPages: number): number {
  return Math.min(Math.max(1, page), Math.max(1, totalPages))
}

export function buildPageHref(baseHref: string, page: number): string {
  const [path, query = ""] = baseHref.split("?")
  const params = new URLSearchParams(query)
  if (page > 1) params.set("page", String(page))
  else params.delete("page")
  const search = params.toString()
  return search ? `${path}?${search}` : path
}
