"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card } from "@/components/ui/card"
import { ArrowRight } from "lucide-react"

const TARGET_FIELDS = [
  { key: "description", label: "Descripcion", required: true },
  { key: "amount_ars", label: "Monto ARS", required: false },
  { key: "amount_usd_oficial", label: "USD Oficial", required: false },
  { key: "amount_usd_crypto", label: "USD Crypto", required: false },
  { key: "transaction_type", label: "Tipo (expense/income/transfer)", required: true },
  { key: "transaction_date", label: "Fecha (YYYY-MM-DD)", required: true },
  { key: "category_name", label: "Categoria", required: true },
  { key: "notes", label: "Notas", required: false },
] as const

export type ColumnMapping = Record<string, string>

interface ColumnMapperProps {
  csvHeaders: string[]
  mapping: ColumnMapping
  onMappingChange: (mapping: ColumnMapping) => void
}

export function ColumnMapper({ csvHeaders, mapping, onMappingChange }: ColumnMapperProps) {
  const handleChange = (targetField: string, csvColumn: string) => {
    const newMapping = { ...mapping }
    if (csvColumn === "__none__") {
      delete newMapping[targetField]
    } else {
      newMapping[targetField] = csvColumn
    }
    onMappingChange(newMapping)
  }

  return (
    <Card className="p-4">
      <h3 className="mb-4 font-serif text-sm font-semibold uppercase tracking-wider">Mapeo de Columnas</h3>
      <p className="mb-4 text-xs text-muted-foreground">
        Asocia las columnas de tu CSV con los campos de la base de datos
      </p>

      <div className="space-y-3">
        {TARGET_FIELDS.map((field) => (
          <div key={field.key} className="flex items-center gap-3">
            <div className="flex w-48 items-center gap-2">
              <span className="text-sm">{field.label}</span>
              {field.required && <span className="text-xs text-expense">*</span>}
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground" />
            <Select
              value={mapping[field.key] || "__none__"}
              onValueChange={(value) => handleChange(field.key, value)}
            >
              <SelectTrigger className="w-56">
                <SelectValue placeholder="Seleccionar columna" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">-- No mapear --</SelectItem>
                {csvHeaders.map((header) => (
                  <SelectItem key={header} value={header}>
                    {header}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </Card>
  )
}
