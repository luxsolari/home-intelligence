"use client"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import type { DiagnosticCurrency } from "@/features/dashboard/partial-diagnostics"
import { selectPeriodDiagnostics, type PeriodDiagnostics, type PeriodLabel } from "@/features/dashboard/period-diagnostics"

const currencies: Record<DiagnosticCurrency, string> = { ars: "ARS", usd_oficial: "USD oficial", usd_crypto: "USD cripto" }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function PeriodDiagnosticsDialog({ diagnostics, currency, label, year, month, title }: { diagnostics: PeriodDiagnostics; currency: DiagnosticCurrency; label: PeriodLabel; year: number; month: number; title: string }) {
 const rows = diagnostics.status === "available" ? selectPeriodDiagnostics(diagnostics.rows, label, currency, year, month) : []
 return <Dialog><DialogTrigger asChild><button type="button" className="text-xs underline underline-offset-2 focus-visible:outline focus-visible:outline-2">Ver motivos <span className="sr-only">de {title} en {currencies[currency]}</span></button></DialogTrigger>
  <DialogContent className="app-privacy-scope max-h-[85vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{title} · {currencies[currency]}</DialogTitle><DialogDescription>El detalle se consultó por separado y puede haber cambiado desde el cálculo. Actualizá el resumen para comparar.</DialogDescription></DialogHeader>
   {diagnostics.status === "unavailable" ? <p role="status">El detalle no está disponible o no tenés acceso. Reintentá más tarde.</p> : rows.length === 0 ? <p role="status">No hay motivos visibles para este período; puede haber cambios o restricciones de acceso. Esto no confirma que el subtotal esté completo.</p> : <ul className="space-y-3">{rows.map((row, i) => <li key={i} className="border border-border p-3 text-sm"><p>{row.cause_code === "generated_transfer_missing_fx" ? "Falta un equivalente de moneda de la transferencia generada." : "Hay información incompleta que requiere revisión."}</p><p className="privacy-sensitive mt-1">{row.description || "Movimiento sin detalles visibles"}{row.issue_date && <> · {formatDateOnlyCompactAR(row.issue_date)}</>}</p><div className="mt-2 flex flex-wrap gap-3">{row.account_id && uuid.test(row.account_id) && <a className="privacy-sensitive underline" href={`/cuentas/${row.account_id}`}>Ir a la cuenta</a>}{row.transaction_id && uuid.test(row.transaction_id) && <a className="privacy-sensitive underline" href={`/transacciones?focus=${encodeURIComponent(row.transaction_id)}`}>Ver movimiento: {row.description || "Sin descripción"}{row.issue_date ? ` · ${formatDateOnlyCompactAR(row.issue_date)}` : " · Sin fecha"}</a>}</div></li>)}</ul>}
  </DialogContent></Dialog>
}
