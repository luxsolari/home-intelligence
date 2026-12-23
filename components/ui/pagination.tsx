"use client"

import Link from "next/link"
import { Button } from "@/components/ui/form-basics"

interface PaginationProps {
  page: number
  totalPages: number
  label: string
  previousHref?: string
  nextHref?: string
  onPrevious?: () => void
  onNext?: () => void
  disabled?: boolean
}

export function Pagination({ page, totalPages, label, previousHref, nextHref, onPrevious, onNext, disabled = false }: PaginationProps) {
  const total = Math.max(1, totalPages)
  const current = Math.min(Math.max(1, page), total)
  if (current <= 1 && total <= 1) return null
  const hasPrevious = current > 1
  const hasNext = current < total

  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm">
      <span className="font-mono text-xs text-muted-foreground" aria-live="polite">Página {current} de {total}</span>
      <div className="flex gap-2">
        {onPrevious
          ? <Button type="button" variant="outline" size="sm" disabled={!hasPrevious || disabled} onClick={onPrevious}>Anterior</Button>
          : hasPrevious && previousHref
            ? <Button asChild variant="outline" size="sm"><Link href={previousHref}>Anterior</Link></Button>
            : null}
        {onNext
          ? <Button type="button" variant="outline" size="sm" disabled={!hasNext || disabled} onClick={onNext}>Siguiente</Button>
          : hasNext && nextHref
            ? <Button asChild variant="outline" size="sm"><Link href={nextHref}>Siguiente</Link></Button>
            : null}
      </div>
    </nav>
  )
}
