import { NextRequest } from "next/server"
import { getCurrentProfile } from "@/features/people/profiles"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { previousStatementDate, resolveStatementPeriod } from "@/features/transactions/statement-period"
import { buildStatement, statementCsv, statementPdf, type StatementRow } from "@/features/transactions/statement"
import { createClient } from "@/lib/supabase/server"

export async function GET(request: NextRequest) {
  const profile = await getCurrentProfile()
  if (!profile) return Response.json({ error: "Iniciá sesión para descargar un estado" }, { status: 401 })
  if (profile.role !== "admin" && profile.role !== "member") {
    return Response.json({ error: "No tenés permiso para descargar estados" }, { status: 403 })
  }
  const params = request.nextUrl.searchParams
  const format = params.get("format")
  const accountId = params.get("account")
  const period = resolveStatementPeriod({
    preset: params.get("preset"), from: params.get("from"), to: params.get("to"),
  }, new Date(), await getHouseholdTimezone())
  if (!period || (format !== "csv" && format !== "pdf") || !accountId
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId)) {
    return Response.json({ error: "La cuenta, el período o el formato no son válidos" }, { status: 400 })
  }
  try {
    const supabase = await createClient()
    const preceding = previousStatementDate(period.from)
    const { data, error } = await supabase.rpc("account_statement_snapshot", {
      p_account: accountId, p_from: period.from, p_to: period.to,
    })
    if (error) {
      if (error.code === "54000") return Response.json({ error: "El período tiene demasiados movimientos. Elegí uno más corto." }, { status: 413 })
      if (error.code === "42501") return Response.json({ error: "No tenés permiso para descargar estados" }, { status: 403 })
      if (error.code === "P0002") return Response.json({ error: "Cuenta no encontrada" }, { status: 404 })
      throw error
    }
    if (!data || !data.account || !Array.isArray(data.rows) || !data.days) throw new Error("Invalid statement snapshot")
    const account = data.account as { id: string; name: string; currency: "ARS" | "USD"; initial_balance: number; initial_balance_date: string }
    if (account.id !== accountId || !["ARS", "USD"].includes(account.currency)) throw new Error("Invalid statement account")
    const rows = data.rows as StatementRow[]
    const days = data.days as Record<string, { ars: number; usd: number; partial_ars: boolean; partial_usd: boolean }>
    const currency = account.currency === "USD" ? "USD" : "ARS"
    const dayBalance = (date: string) => {
      const day = days[date]
      return currency === "USD"
        ? { value: day?.usd, partial: day?.partial_usd }
        : { value: day?.ars, partial: day?.partial_ars }
    }
    const before = dayBalance(preceding)
    const after = dayBalance(period.to)
    const startsOnOpening = period.from === account.initial_balance_date
    const opening = startsOnOpening
      ? Number(account.initial_balance)
      : preceding >= account.initial_balance_date && !before.partial ? before.value ?? null : null
    const closing = period.to >= account.initial_balance_date && !after.partial ? after.value ?? null : null
    const statement = buildStatement(account, period, rows, opening, closing)
    const filename = `transacciones-${accountId}-${period.from}-${period.to}.${format}`
    const headers = {
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    }
    if (format === "csv") return new Response("\ufeff" + statementCsv(statement), {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
    })
    const pdf = await statementPdf(statement)
    return new Response(new Uint8Array(pdf), { headers: { ...headers, "Content-Type": "application/pdf" } })
  } catch {
    return Response.json({ error: "No se pudo generar el estado. Intentá de nuevo." }, { status: 500 })
  }
}
