"use client"

import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { CheckCircle2, AlertCircle } from "lucide-react"
import type { ImportRow } from "@/lib/actions/import"

interface ImportPreviewProps {
  rows: ImportRow[]
}

const TYPE_LABELS: Record<string, { label: string; variant: "default" | "destructive" | "outline" | "secondary" }> = {
  expense: { label: "Gasto", variant: "destructive" },
  income: { label: "Ingreso", variant: "default" },
  transfer: { label: "Transfer.", variant: "secondary" },
}

export function ImportPreview({ rows }: ImportPreviewProps) {
  const validRows = rows.filter(
    (r) =>
      ["expense", "income", "transfer"].includes(r.transaction_type) &&
      (r.description || r.amount_ars || r.amount_usd_oficial),
  )
  const withoutDate = rows.filter((r) => !r.transaction_date || r.transaction_date.trim() === "").length
  const invalidRows = rows.length - validRows.length

  return (
    <Card className="p-4">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-serif text-sm font-semibold uppercase tracking-wider">
          Vista Previa ({rows.length} filas)
        </h3>
        <div className="flex items-center gap-3">
          {validRows.length > 0 && (
            <div className="flex items-center gap-1 text-xs text-income">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {validRows.length} validas
            </div>
          )}
          {withoutDate > 0 && (
            <div className="flex items-center gap-1 text-xs text-amber-600">
              <AlertCircle className="h-3.5 w-3.5" />
              {withoutDate} sin fecha (se usara el 15 del mes actual)
            </div>
          )}
          {invalidRows > 0 && (
            <div className="flex items-center gap-1 text-xs text-expense">
              <AlertCircle className="h-3.5 w-3.5" />
              {invalidRows} con errores
            </div>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border">
              <th className="px-2 py-2 text-left font-medium text-muted-foreground">#</th>
              <th className="px-2 py-2 text-left font-medium text-muted-foreground">Fecha</th>
              <th className="px-2 py-2 text-left font-medium text-muted-foreground">Descripcion</th>
              <th className="px-2 py-2 text-left font-medium text-muted-foreground">Tipo</th>
              <th className="px-2 py-2 text-left font-medium text-muted-foreground">Categoria</th>
              <th className="px-2 py-2 text-right font-medium text-muted-foreground">ARS</th>
              <th className="px-2 py-2 text-right font-medium text-muted-foreground">USD Oficial</th>
              <th className="px-2 py-2 text-right font-medium text-muted-foreground">USD Crypto</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 50).map((row, idx) => {
              const isValid =
                ["expense", "income", "transfer"].includes(row.transaction_type) &&
                (row.description || row.amount_ars || row.amount_usd_oficial)
              const typeInfo = TYPE_LABELS[row.transaction_type]

              return (
                <tr
                  key={idx}
                  className={`border-b border-border/50 ${!isValid ? "bg-expense/5" : ""}`}
                >
                  <td className="px-2 py-1.5 text-muted-foreground">{idx + 1}</td>
                  <td className="px-2 py-1.5 font-mono">{row.transaction_date}</td>
                  <td className="max-w-48 truncate px-2 py-1.5">{row.description}</td>
                  <td className="px-2 py-1.5">
                    {typeInfo ? (
                      <Badge variant={typeInfo.variant} className="text-[10px]">
                        {typeInfo.label}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] text-expense">
                        {row.transaction_type || "?"}
                      </Badge>
                    )}
                  </td>
                  <td className="px-2 py-1.5">{row.category_name}</td>
                  <td className="px-2 py-1.5 text-right font-mono">
                    {row.amount_ars ? `$${row.amount_ars.toLocaleString("es-AR")}` : "-"}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono">
                    {row.amount_usd_oficial ? `$${row.amount_usd_oficial.toFixed(2)}` : "-"}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono">
                    {row.amount_usd_crypto ? `$${row.amount_usd_crypto.toFixed(2)}` : "-"}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length > 50 && (
          <p className="mt-2 text-center text-xs text-muted-foreground">
            Mostrando las primeras 50 de {rows.length} filas
          </p>
        )}
      </div>
    </Card>
  )
}
