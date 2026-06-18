"use client"

import { useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { X, CalendarIcon, CalendarClock } from "lucide-react"
import type { DateRange } from "react-day-picker"
import type { Account, Category } from "@/lib/types"
import type { Profile } from "@/lib/actions/profiles"

interface TransactionsFiltersProps {
  categories: Category[]
  profiles: Profile[]
  accounts: Account[]
  showProjected: boolean
}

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

export function TransactionsFilters({ categories, profiles, accounts, showProjected }: TransactionsFiltersProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [datePickerOpen, setDatePickerOpen] = useState(false)

  const currentYear = searchParams.get("year") || new Date().getFullYear().toString()
  const currentMonth = searchParams.get("month") || ""
  const currentType = searchParams.get("type") || ""
  const currentCategory = searchParams.get("category") || ""
  const currentCreatedBy = searchParams.get("createdBy") || ""
  const currentUpdatedBy = searchParams.get("updatedBy") || ""
  const currentAccount = searchParams.get("account") || ""
  const currentDateFrom = searchParams.get("dateFrom") || ""
  const currentDateTo = searchParams.get("dateTo") || ""

  const hasDateRange = !!(currentDateFrom || currentDateTo)

  // Derivar el valor de DateRange desde los URL params para el Calendar
  const dateRangeValue: DateRange | undefined = currentDateFrom
    ? {
        from: parseDateOnly(currentDateFrom),
        to: currentDateTo ? parseDateOnly(currentDateTo) : undefined,
      }
    : undefined

  function updateFilter(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (value && value !== "all") {
      params.set(key, value)
    } else {
      params.delete(key)
    }
    // Al cambiar año o mes, limpiar el rango de fechas
    if (key === "year" || key === "month") {
      params.delete("dateFrom")
      params.delete("dateTo")
    }
    router.push(`/transacciones?${params.toString()}`)
  }

  function handleDateRangeSelect(range: DateRange | undefined) {
    const params = new URLSearchParams(searchParams.toString())
    if (range?.from) {
      params.set("dateFrom", formatDateOnlyForURL(range.from))
    } else {
      params.delete("dateFrom")
    }
    if (range?.to) {
      params.set("dateTo", formatDateOnlyForURL(range.to))
      setDatePickerOpen(false) // Cerrar el popover cuando el rango está completo
    } else {
      params.delete("dateTo")
    }
    router.push(`/transacciones?${params.toString()}`)
  }

  function handleToggleProjected() {
    const params = new URLSearchParams(searchParams.toString())
    if (showProjected) {
      params.delete("showProjected")
    } else {
      params.set("showProjected", "true")
    }
    router.push(`/transacciones?${params.toString()}`)
  }

  function clearFilters() {
    router.push("/transacciones")
  }

  const hasFilters =
    currentMonth ||
    currentType ||
    currentCategory ||
    currentCreatedBy ||
    currentUpdatedBy ||
    currentAccount ||
    currentDateFrom ||
    currentDateTo

  const months = [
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

  const years = Array.from({ length: 5 }, (_, i) => {
    const year = new Date().getFullYear() - i
    return { value: year.toString(), label: year.toString() }
  })

  let dateRangeLabel = "Fechas"
  if (currentDateFrom && currentDateTo) {
    dateRangeLabel = `${formatDateOnlyCompact(currentDateFrom)} – ${formatDateOnlyCompact(currentDateTo)}`
  } else if (currentDateFrom) {
    dateRangeLabel = `Desde ${formatDateOnlyCompact(currentDateFrom)}`
  }

  return (
    <div className="flex flex-1 flex-wrap items-center gap-2">
      {/* Year — ancho fijo, siempre muestra 4 dígitos */}
      <Select
        value={currentYear}
        onValueChange={(v) => updateFilter("year", v)}
        disabled={hasDateRange}
      >
        <SelectTrigger className="w-[80px] shrink-0">
          <SelectValue placeholder="Año" />
        </SelectTrigger>
        <SelectContent>
          {years.map((year) => (
            <SelectItem key={year.value} value={year.value}>
              {year.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Month */}
      <Select
        value={currentMonth || "all"}
        onValueChange={(v) => updateFilter("month", v)}
        disabled={hasDateRange}
      >
        <SelectTrigger className="min-w-[80px] flex-1">
          <SelectValue placeholder="Mes" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Mes</SelectItem>
          {months.map((month) => (
            <SelectItem key={month.value} value={month.value}>
              {month.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Date Range */}
      <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
        <PopoverTrigger asChild>
          <Button
            variant={hasDateRange ? "default" : "outline"}
            size="sm"
            className="h-9 min-w-[100px] flex-1 gap-1.5 font-normal"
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

      {/* Type */}
      <Select value={currentType || "all"} onValueChange={(v) => updateFilter("type", v)}>
        <SelectTrigger className="min-w-[80px] flex-1">
          <SelectValue placeholder="Tipo" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Tipo</SelectItem>
          <SelectItem value="expense">Gastos</SelectItem>
          <SelectItem value="income">Ingresos</SelectItem>
          <SelectItem value="transfer">Transferencias</SelectItem>
        </SelectContent>
      </Select>

      {/* Category */}
      <Select value={currentCategory || "all"} onValueChange={(v) => updateFilter("category", v)}>
        <SelectTrigger className="min-w-[100px] flex-1">
          <SelectValue placeholder="Categ." />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Categ.</SelectItem>
          {categories.map((category) => (
            <SelectItem key={category.id} value={category.id}>
              {category.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Creator */}
      <Select value={currentAccount || "all"} onValueChange={(v) => updateFilter("account", v)}>
        <SelectTrigger className="min-w-[110px] flex-1">
          <SelectValue placeholder="Cuenta" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Cuenta</SelectItem>
          {accounts.map((account) => (
            <SelectItem key={account.id} value={account.id}>
              {account.name}{!account.is_active ? " (inactiva)" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Creator */}
      <Select value={currentCreatedBy || "all"} onValueChange={(v) => updateFilter("createdBy", v)}>
        <SelectTrigger className="min-w-[90px] flex-1">
          <SelectValue placeholder="Creador" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Creador</SelectItem>
          {profiles.map((profile) => (
            <SelectItem key={profile.id} value={profile.id}>
              {profile.full_name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Editor */}
      <Select value={currentUpdatedBy || "all"} onValueChange={(v) => updateFilter("updatedBy", v)}>
        <SelectTrigger className="min-w-[90px] flex-1">
          <SelectValue placeholder="Editor" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Editor</SelectItem>
          {profiles.map((profile) => (
            <SelectItem key={profile.id} value={profile.id}>
              {profile.full_name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Proyecciones */}
      <Button
        variant={showProjected ? "secondary" : "outline"}
        size="sm"
        onClick={handleToggleProjected}
        className="gap-1.5 shrink-0"
      >
        <CalendarClock className="h-3.5 w-3.5" />
        {showProjected ? "Ocultar proyecciones" : "Mostrar proyecciones"}
      </Button>

      {/* Clear Filters */}
      {hasFilters && (
        <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 shrink-0">
          <X className="mr-1 h-4 w-4" />
          Limpiar
        </Button>
      )}
    </div>
  )
}
