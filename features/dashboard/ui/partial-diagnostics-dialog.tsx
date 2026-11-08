"use client"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { selectDiagnostics, type DiagnosticCurrency, type Diagnostics } from "@/features/dashboard/partial-diagnostics"

const reasons: Record<string, string> = {
  reference_after_balance_date: "La referencia de la cuenta es posterior a la fecha del saldo.",
  reference_missing_fx: "Falta un equivalente de moneda en la referencia de la cuenta.",
  undated_reporting_movement: "Movimiento sin fecha que afecta el saldo informado.",
  generated_transfer_missing_fx: "Falta un equivalente de moneda de la transferencia generada.",
  undated_native_movement: "Movimiento sin fecha que afecta el saldo de la cuenta.",
  native_amount_mismatch: "El movimiento no tiene un importe en la moneda de la cuenta.",
}
const currencyLabels: Record<DiagnosticCurrency, string> = { ars: "ARS", usd_oficial: "USD oficial", usd_crypto: "USD cripto" }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function PartialDiagnosticsDialog({ diagnostics, currency, label, date, title }: {
  diagnostics: Diagnostics; currency: DiagnosticCurrency; label: "current" | "carry" | "previous"; date: string | null; title: string
}) {
  const rows = diagnostics.status === "available" && date ? selectDiagnostics(diagnostics.rows, label, currency, date) : []
  const unavailable = diagnostics.status !== "available" || !date
  return <Dialog>
    <DialogTrigger asChild><button type="button" className="text-xs underline underline-offset-2 focus-visible:outline focus-visible:outline-2">Ver motivos <span className="sr-only">de {title} en {currencyLabels[currency]}</span></button></DialogTrigger>
    <DialogContent className="app-privacy-scope max-h-[85vh] overflow-y-auto sm:max-w-xl">
      <DialogHeader><DialogTitle>{title} · {currencyLabels[currency]}</DialogTitle>
        <DialogDescription>Estos datos corresponden solo a este saldo acumulado. La consulta se hizo por separado y puede haber cambiado desde el cálculo; actualizá el resumen para comparar.</DialogDescription></DialogHeader>
      {unavailable ? <p role="status">El detalle no está disponible para este saldo o no tenés acceso. Reintentá más tarde.</p> : rows.length === 0 ? <p role="status">No se recibieron motivos visibles para este saldo. Puede haber restricciones de acceso o cambios desde el cálculo; esto no confirma que el saldo esté completo.</p> :
        <ul className="space-y-3">{rows.map((row, index) => <li key={index} className="border border-border p-3 text-sm">
          <p>{reasons[row.cause_code] ?? "Hay información incompleta que requiere revisión."}</p>
          <p className="privacy-sensitive mt-1">{row.kind === "account_reference" ? "Cuenta" : "Movimiento"}: {row.description || "Sin descripción"}{row.issue_date && <> · {formatDateOnlyCompactAR(row.issue_date)}</>}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            {row.account_id && uuid.test(row.account_id) && <a className="privacy-sensitive underline" href={`/cuentas/${row.account_id}`}>Ir a la cuenta</a>}
            {row.kind === "transaction" && row.transaction_id && uuid.test(row.transaction_id) && <a className="privacy-sensitive underline" href={`/transacciones?focus=${encodeURIComponent(row.transaction_id)}`}>Ver movimiento: {row.description || "Sin descripción"}{row.issue_date ? ` · ${formatDateOnlyCompactAR(row.issue_date)}` : " · Sin fecha"}</a>}
          </div>
        </li>)}</ul>}
    </DialogContent>
  </Dialog>
}
