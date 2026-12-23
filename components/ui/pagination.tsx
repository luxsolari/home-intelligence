"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTransition, type ReactNode } from "react"
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/form-basics"
import { setPageSize } from "@/features/settings/actions"
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  buildPageHref,
  clampPage,
  normalizePageSize,
  type PageSize,
} from "@/lib/pagination"
import { cn } from "@/lib/utils"
import { toast } from "@/lib/toast"

interface PaginationProps {
  page: number
  totalPages: number
  totalCount: number
  pageSize?: PageSize
  itemLabels: { singular: string; plural: string }
  label: string
  baseHref?: string
  onPageChange?: (page: number) => void
  onPageSizeChange?: (pageSize: PageSize) => void
  loading?: boolean
}

type PageItem = number | "ellipsis"

function pageItems(current: number, total: number): PageItem[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  const pages = new Set<number>([1, total, current])
  for (const delta of [-1, 1]) {
    const candidate = current + delta
    if (candidate >= 1 && candidate <= total) pages.add(candidate)
  }
  if (current <= 3) {
    for (const candidate of [2, 3, 4]) pages.add(candidate)
  }
  if (current >= total - 2) {
    for (const candidate of [total - 3, total - 2, total - 1]) pages.add(candidate)
  }
  const sorted = [...pages].filter((candidate) => candidate >= 1 && candidate <= total).sort((a, b) => a - b)
  const items: PageItem[] = []
  for (let index = 0; index < sorted.length; index++) {
    if (index > 0 && sorted[index] - sorted[index - 1] > 1) items.push("ellipsis")
    items.push(sorted[index])
  }
  return items
}

export function Pagination({
  page,
  totalPages,
  totalCount,
  pageSize: requestedPageSize = DEFAULT_PAGE_SIZE,
  itemLabels,
  label,
  baseHref,
  onPageChange,
  onPageSizeChange,
  loading = false,
}: PaginationProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const pageSize = normalizePageSize(requestedPageSize)
  const total = Math.max(1, totalPages)
  const current = clampPage(page, total)
  const from = totalCount === 0 ? 0 : (current - 1) * pageSize + 1
  const to = Math.min(totalCount, current * pageSize)
  const busy = loading || isPending
  const hasPrevious = current > 1
  const hasNext = current < total

  function handlePageSizeChange(rawValue: string) {
    const next = normalizePageSize(rawValue)
    if (next === pageSize) return
    startTransition(async () => {
      const result = await setPageSize(next)
      if (!result.success) {
        toast({ title: "Error al guardar", description: result.error ?? "No se pudo cambiar la cantidad por página", variant: "destructive" })
        return
      }
      if (onPageSizeChange) {
        onPageSizeChange(next)
        return
      }
      if (baseHref && current > 1) {
        router.push(buildPageHref(baseHref, 1))
        return
      }
      router.refresh()
    })
  }

  function control(target: number, content: ReactNode, ariaLabel: string, disabled: boolean, active = false) {
    const key = `control-${ariaLabel}`
    const className = cn(buttonVariants({ variant: active ? "default" : "outline", size: "icon-sm" }), "h-8 w-8 px-0")
    const linkClassName = active ? className : undefined
    if (onPageChange) {
      if (active) return <span key={key} aria-current="page" aria-label={ariaLabel} className={className}>{content}</span>
      return (
        <Button
          key={key}
          type="button"
          variant="outline"
          size="icon-sm"
          className="h-8 w-8 px-0"
          aria-label={ariaLabel}
          disabled={disabled || busy}
          onClick={() => onPageChange(target)}
        >
          {content}
        </Button>
      )
    }
    if (active) return <span key={key} aria-current="page" aria-label={ariaLabel} className={className}>{content}</span>
    if (disabled || !baseHref) {
      return (
        <Button key={key} type="button" variant="outline" size="icon-sm" className="h-8 w-8 px-0" aria-label={ariaLabel} disabled>
          {content}
        </Button>
      )
    }
    return (
      <Button key={key} asChild variant="outline" size="icon-sm" className={linkClassName}>
        <Link href={buildPageHref(baseHref, target)} aria-label={ariaLabel}>{content}</Link>
      </Button>
    )
  }

  return (
    <nav
      aria-label={label}
      aria-busy={busy || undefined}
      className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-2.5 text-sm"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {totalCount === 0
            ? `Sin ${itemLabels.plural}`
            : `Mostrando ${from}–${to} de ${totalCount} ${totalCount === 1 ? itemLabels.singular : itemLabels.plural}`}
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
          Página {current} de {total}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
          <span>Por página</span>
          <select
            aria-label="Elementos por página"
            value={pageSize}
            disabled={busy}
            onChange={(event) => handlePageSizeChange(event.target.value)}
            className="h-8 border border-border bg-background px-1.5 font-mono text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] disabled:opacity-50"
          >
            {PAGE_SIZE_OPTIONS.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-1">
          {control(1, <ChevronsLeft className="h-3.5 w-3.5" />, "Primera página", !hasPrevious)}
          {control(current - 1, <ChevronLeft className="h-3.5 w-3.5" />, "Página anterior", !hasPrevious)}
          {pageItems(current, total).map((item, index) => item === "ellipsis"
            ? <span key={`ellipsis-${index}`} aria-hidden="true" className="px-1 font-mono text-xs text-muted-foreground">…</span>
            : control(item, item, `Página ${item}`, false, item === current))}
          {control(current + 1, <ChevronRight className="h-3.5 w-3.5" />, "Página siguiente", !hasNext)}
          {control(total, <ChevronsRight className="h-3.5 w-3.5" />, "Última página", !hasNext)}
        </div>
      </div>
    </nav>
  )
}
