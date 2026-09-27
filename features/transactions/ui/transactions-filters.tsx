"use client"

import { useEffect, useMemo, useRef, useState, useTransition } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/pickers"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/text-fields"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/pickers"
import { X, CalendarIcon, CalendarClock, Search, SlidersHorizontal, Loader2 } from "lucide-react"
import type { DateRange } from "react-day-picker"
import type { Account, Category } from "@/lib/types"
import type { Profile } from "@/features/people/profiles"

interface TransactionsFiltersProps {
  categories: Category[]
  profiles: Profile[]
  accounts: Account[]
  showProjected: boolean
  resultCount: number
}

/** Espera antes de navegar mientras se escribe en la búsqueda. */
const SEARCH_DEBOUNCE_MS = 350

// Parsea "YYYY-MM-DD" como fecha local (sin conversión UTC)
function parseDateOnly(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number)
  return new Date(year, month - 1, day)
}

// Formatea Date a "YYYY-MM-DD" para URL params
function formatDateOnlyForURL(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

// Formatea "YYYY-MM-DD" a "DD/MM/YY" para mostrar en el botón
function formatDateOnlyCompact(dateStr: string): string {
  const [year, month, day] = dateStr.split("-")
  return `${day}/${month}/${year.slice(2)}`
}

const MONTHS = [
  { value: "1", label: "Enero" },
  { value: "2", label: "Febrero" },
  { value: "3", label: "Marzo" },
  { value: "4", label: "Abril" },
  { value: "5", label: "Mayo" },
  { value: "6", label: "Junio" },
  { value: "7", label: "Julio" },
  { value: "8", label: "Agosto" },
  { value: "9", label: "Septiembre" },
  { value: "10", label: "Octubre" },
  { value: "11", label: "Noviembre" },
  { value: "12", label: "Diciembre" },
]

const TYPE_LABELS: Record<string, string> = {
  expense: "Gastos",
  income: "Ingresos",
  transfer: "Transferencias",
}

/** Filtros que viven en el panel desplegable, no en la barra principal. */
const ADVANCED_KEYS = ["type", "category", "account", "createdBy", "updatedBy"] as const

/** Campo etiquetado del panel desplegable. */
function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="tri-label">{label}</span>
      {children}
    </label>
  )
}

/** Resumen removible de un filtro activo. */
function ActiveChip({ label, value, onRemove, pending }: { label: string; value: string; onRemove: () => void; pending: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 border border-border bg-muted/40 py-1 pl-2 pr-1 text-xs">
      <span className="font-mono uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <span className="max-w-[12rem] truncate">{value}</span>
      <Button unstyled size="icon-sm" pending={pending}
        type="button"
        onClick={onRemove}
        disabled={pending}
        aria-label={`Quitar filtro ${label}: ${value}`}
        className="flex h-4 w-4 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
      >
        <X className="h-3 w-3" />
      </Button>
    </span>
  )
}

export function TransactionsFilters({
  categories,
  profiles,
  accounts,
  showProjected,
  resultCount,
}: TransactionsFiltersProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [isPending, startTransition] = useTransition()

  const currentYear = searchParams.get("year") || new Date().getFullYear().toString()
  const currentMonth = searchParams.get("month") || ""
  const currentType = searchParams.get("type") || ""
  const currentCategory = searchParams.get("category") || ""
  const currentCreatedBy = searchParams.get("createdBy") || ""
  const currentUpdatedBy = searchParams.get("updatedBy") || ""
  const currentAccount = searchParams.get("account") || ""
  const currentDateFrom = searchParams.get("dateFrom") || ""
  const currentDateTo = searchParams.get("dateTo") || ""
  const currentSearch = searchParams.get("q") || ""

  const hasDateRange = !!(currentDateFrom || currentDateTo)

  // El input se maneja localmente para que escribir no espere al servidor; la
  // URL se actualiza con un pequeño retraso.
  const [searchDraft, setSearchDraft] = useState(currentSearch)
  const lastPushedSearch = useRef(currentSearch)

  // Si la URL cambia por fuera del input (limpiar filtros, volver atrás),
  // el borrador se resincroniza.
  useEffect(() => {
    if (currentSearch !== lastPushedSearch.current) {
      lastPushedSearch.current = currentSearch
      setSearchDraft(currentSearch)
    }
  }, [currentSearch])

  const advancedCount = ADVANCED_KEYS.filter((key) => searchParams.get(key)).length
  const [advancedOpen, setAdvancedOpen] = useState(advancedCount > 0)

  function pushParams(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString())
    mutate(params)
    const query = params.toString()
    startTransition(() => {
      router.push(query ? `/transacciones?${query}` : "/transacciones")
    })
  }

  // Navegación diferida de la búsqueda.
  useEffect(() => {
    if (searchDraft === lastPushedSearch.current) return
    const timer = setTimeout(() => {
      lastPushedSearch.current = searchDraft
      pushParams((params) => {
        if (searchDraft.trim()) params.set("q", searchDraft.trim())
        else params.delete("q")
      })
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
    // `pushParams` se recrea en cada render; el efecto sólo depende del borrador.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft])

  function updateFilter(key: string, value: string) {
    pushParams((params) => {
      if (value && value !== "all") params.set(key, value)
      else params.delete(key)
      // Al cambiar año o mes, limpiar el rango de fechas
      if (key === "year" || key === "month") {
        params.delete("dateFrom")
        params.delete("dateTo")
      }
    })
  }

  function handleDateRangeSelect(range: DateRange | undefined) {
    if (range?.to) setDatePickerOpen(false)
    pushParams((params) => {
      if (range?.from) params.set("dateFrom", formatDateOnlyForURL(range.from))
      else params.delete("dateFrom")
      if (range?.to) params.set("dateTo", formatDateOnlyForURL(range.to))
      else params.delete("dateTo")
    })
  }

  function handleToggleProjected() {
    pushParams((params) => {
      if (showProjected) params.delete("showProjected")
      else params.set("showProjected", "true")
    })
  }

  function clearFilters() {
    lastPushedSearch.current = ""
    setSearchDraft("")
    setAdvancedOpen(false)
    startTransition(() => router.push("/transacciones"))
  }

  const dateRangeValue: DateRange | undefined = currentDateFrom
    ? { from: parseDateOnly(currentDateFrom), to: currentDateTo ? parseDateOnly(currentDateTo) : undefined }
    : undefined

  let dateRangeLabel = "Fechas"
  if (currentDateFrom && currentDateTo) {
    dateRangeLabel = `${formatDateOnlyCompact(currentDateFrom)} – ${formatDateOnlyCompact(currentDateTo)}`
  } else if (currentDateFrom) {
    dateRangeLabel = `Desde ${formatDateOnlyCompact(currentDateFrom)}`
  }

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; value: string }> = []
    if (currentSearch) chips.push({ key: "q", label: "Busca", value: currentSearch })
    if (currentMonth) {
      const month = MONTHS.find((m) => m.value === currentMonth)
      if (month) chips.push({ key: "month", label: "Mes", value: month.label })
    }
    if (hasDateRange) chips.push({ key: "dateRange", label: "Fechas", value: dateRangeLabel })
    if (currentType) chips.push({ key: "type", label: "Tipo", value: TYPE_LABELS[currentType] ?? currentType })
    if (currentCategory) {
      const category = categories.find((c) => c.id === currentCategory)
      if (category) chips.push({ key: "category", label: "Categoría", value: category.name })
    }
    if (currentAccount) {
      const account = accounts.find((a) => a.id === currentAccount)
      if (account) chips.push({ key: "account", label: "Cuenta", value: account.name })
    }
    if (currentCreatedBy) {
      const profile = profiles.find((p) => p.id === currentCreatedBy)
      if (profile) chips.push({ key: "createdBy", label: "Creador", value: profile.full_name })
    }
    if (currentUpdatedBy) {
      const profile = profiles.find((p) => p.id === currentUpdatedBy)
      if (profile) chips.push({ key: "updatedBy", label: "Editor", value: profile.full_name })
    }
    if (showProjected) chips.push({ key: "showProjected", label: "Incluye", value: "Proyecciones" })
    return chips
  }, [
    currentSearch, currentMonth, hasDateRange, dateRangeLabel, currentType, currentCategory,
    currentAccount, currentCreatedBy, currentUpdatedBy, showProjected, categories, accounts, profiles,
  ])

  function removeChip(key: string) {
    if (key === "q") {
      lastPushedSearch.current = ""
      setSearchDraft("")
    }
    pushParams((params) => {
      if (key === "dateRange") {
        params.delete("dateFrom")
        params.delete("dateTo")
      } else {
        params.delete(key)
      }
    })
  }

  const years = Array.from({ length: 5 }, (_, i) => {
    const year = new Date().getFullYear() - i
    return { value: year.toString(), label: year.toString() }
  })

  return (
    <div className="space-y-3">
      {/* Barra principal: búsqueda y período */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder="Buscar por descripción, categoría, cuenta o persona..."
            aria-label="Buscar transacciones"
            className="h-9 pl-9 pr-9"
          />
          {isPending && (
            <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={currentYear} onValueChange={(v) => updateFilter("year", v)} disabled={hasDateRange}>
            <SelectTrigger className="h-9 w-[86px] shrink-0" aria-label="Año">
              <SelectValue placeholder="Año" />
            </SelectTrigger>
            <SelectContent>
              {years.map((year) => (
                <SelectItem key={year.value} value={year.value}>{year.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={currentMonth || "all"} onValueChange={(v) => updateFilter("month", v)} disabled={hasDateRange}>
            <SelectTrigger className="h-9 w-[132px] shrink-0" aria-label="Mes">
              <SelectValue placeholder="Mes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo el año</SelectItem>
              {MONTHS.map((month) => (
                <SelectItem key={month.value} value={month.value}>{month.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
            <PopoverTrigger asChild>
              <Button
                variant={hasDateRange ? "default" : "outline"}
                size="sm"
                className="h-9 shrink-0 gap-1.5 font-normal"
              >
                <CalendarIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{dateRangeLabel}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="range"
                selected={dateRangeValue}
                onSelect={handleDateRangeSelect}
                numberOfMonths={2}
                captionLayout="label"
              />
            </PopoverContent>
          </Popover>

          <Button
            type="button"
            variant={advancedOpen ? "secondary" : "outline"}
            size="sm"
            onClick={() => setAdvancedOpen((open) => !open)}
            aria-expanded={advancedOpen}
            className="h-9 shrink-0 gap-1.5"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filtros
            {advancedCount > 0 && (
              <span className="ml-0.5 border border-current px-1 font-mono text-[10px] leading-4">
                {advancedCount}
              </span>
            )}
          </Button>
        </div>
      </div>

      {/* Panel desplegable con los filtros de detalle */}
      {advancedOpen && (
        <div className="grid gap-3 border border-border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <FilterField label="Tipo">
            <Select value={currentType || "all"} onValueChange={(v) => updateFilter("type", v)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Todos" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="expense">Gastos</SelectItem>
                <SelectItem value="income">Ingresos</SelectItem>
                <SelectItem value="transfer">Transferencias</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Categoría">
            <Select value={currentCategory || "all"} onValueChange={(v) => updateFilter("category", v)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Todas" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Cuenta">
            <Select value={currentAccount || "all"} onValueChange={(v) => updateFilter("account", v)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Todas" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}{!account.is_active ? " (inactiva)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Creador">
            <Select value={currentCreatedBy || "all"} onValueChange={(v) => updateFilter("createdBy", v)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Cualquiera" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Cualquiera</SelectItem>
                {profiles.map((profile) => (
                  <SelectItem key={profile.id} value={profile.id}>{profile.full_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Editor">
            <Select value={currentUpdatedBy || "all"} onValueChange={(v) => updateFilter("updatedBy", v)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Cualquiera" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Cualquiera</SelectItem>
                {profiles.map((profile) => (
                  <SelectItem key={profile.id} value={profile.id}>{profile.full_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        </div>
      )}

      {/* Resumen del recorte activo */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
        <span className="tri-label shrink-0">
          {resultCount} {resultCount === 1 ? "registro" : "registros"}
        </span>

        {activeChips.length > 0 && <span className="text-muted-foreground/40">·</span>}

        {activeChips.map((chip) => (
          <ActiveChip
            key={chip.key}
            label={chip.label}
            value={chip.value}
            pending={isPending}
            onRemove={() => (chip.key === "showProjected" ? handleToggleProjected() : removeChip(chip.key))}
          />
        ))}

        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:flex-nowrap">
          <Button
            type="button"
            variant={showProjected ? "secondary" : "ghost"}
            size="sm"
            onClick={handleToggleProjected}
            pending={isPending}
            className="h-8 gap-1.5"
          >
            <CalendarClock className="h-3.5 w-3.5" />
            {showProjected ? "Ocultar proyecciones" : "Mostrar proyecciones"}
          </Button>

          {activeChips.length > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters} pending={isPending} className="h-8">
              <X className="mr-1 h-3.5 w-3.5" />
              Limpiar
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
