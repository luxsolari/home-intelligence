import { createClient } from "@/lib/supabase/server"
import { toLocalDateString } from "@/lib/utils"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { NextRequest } from "next/server"

type CsvCell = string | number | boolean | null | undefined

function toCsv(headers: string[], rows: CsvCell[][]): string {
  const escape = (v: CsvCell) => `"${String(v ?? "").replace(/"/g, '""')}"`
  return [headers.join(";"), ...rows.map((r) => r.map(escape).join(";"))].join("\n")
}

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value
}

async function exportTransactions() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("transactions")
    .select(`
      description,
      amount_ars,
      amount_usd_oficial,
      amount_usd_crypto,
      transaction_type,
      transaction_date,
      transaction_occurred_at,
      notes,
      is_balance_deducting,
      transfer_direction,
      is_projected,
      is_asset_deployment,
      deployment_amount_native,
      categories(name),
      account:accounts!transactions_account_id_fkey(name, type, currency),
      destination_account:accounts!transactions_destination_account_id_fkey(name, type, currency)
    `)
    .eq("is_account_opening_balance", false)
    .order("transaction_date", { ascending: false })

  if (error) throw error

  const headers = [
    "description",
    "amount_ars",
    "amount_usd_oficial",
    "amount_usd_crypto",
    "transaction_type",
    "transaction_date",
    "transaction_occurred_at",
    "category_name",
    "notes",
    "account_name",
    "account_type",
    "account_currency",
    "destination_account_name",
    "destination_account_type",
    "destination_account_currency",
    "is_balance_deducting",
    "transfer_direction",
    "is_projected",
    "is_asset_deployment",
    "deployment_amount_native",
  ]

  const rows = (data ?? []).map((t) => {
    const cat = one(t.categories as { name: string } | { name: string }[] | null)
    const acc = one(t.account as { name: string; type: string; currency: string } | { name: string; type: string; currency: string }[] | null)
    const dst = one(t.destination_account as { name: string; type: string; currency: string } | { name: string; type: string; currency: string }[] | null)
    return [
      t.description,
      t.amount_ars,
      t.amount_usd_oficial,
      t.amount_usd_crypto,
      t.transaction_type,
      t.transaction_date,
      t.transaction_occurred_at,
      cat?.name ?? "",
      t.notes,
      acc?.name ?? "",
      acc?.type ?? "",
      acc?.currency ?? "",
      dst?.name ?? "",
      dst?.type ?? "",
      dst?.currency ?? "",
      t.is_balance_deducting ? "true" : "false",
      t.transfer_direction ?? "",
      t.is_projected ? "true" : "false",
      t.is_asset_deployment ? "true" : "false",
      t.deployment_amount_native ?? "",
    ]
  })

  return toCsv(headers, rows)
}

async function exportAccounts() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("accounts")
    .select("name, type, currency, impacts_balance, is_active, opening_balance_ars, opening_balance_usd, created_at")
    .order("created_at", { ascending: true })
  if (error) throw error

  const headers = ["name", "type", "currency", "impacts_balance", "is_active", "opening_balance_ars", "opening_balance_usd", "created_at"]
  const rows = (data ?? []).map((a) => [
    a.name,
    a.type,
    a.currency,
    a.impacts_balance ? "true" : "false",
    a.is_active ? "true" : "false",
    a.opening_balance_ars,
    a.opening_balance_usd,
    a.created_at,
  ])
  return toCsv(headers, rows)
}

async function exportCategories() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("categories")
    .select("name, type, color, icon, sort_order, is_active, is_system")
    .order("type")
    .order("sort_order")
  if (error) throw error

  const headers = ["name", "type", "color", "icon", "sort_order", "is_active", "is_system"]
  const rows = (data ?? []).map((c) => [
    c.name,
    c.type,
    c.color ?? "",
    c.icon ?? "",
    c.sort_order ?? "",
    c.is_active ? "true" : "false",
    c.is_system ? "true" : "false",
  ])
  return toCsv(headers, rows)
}

export async function GET(request: NextRequest) {
  const profile = await getCurrentProfile()
  if (!profile || profile.role !== "admin") {
    return Response.json({ error: "Solo los administradores pueden exportar datos" }, { status: 403 })
  }

  const type = request.nextUrl.searchParams.get("type") ?? "transactions"
  const date = toLocalDateString(new Date())

  try {
    let csv: string
    let filename: string

    if (type === "accounts") {
      csv = await exportAccounts()
      filename = `home-intelligence-cuentas-${date}.csv`
    } else if (type === "categories") {
      csv = await exportCategories()
      filename = `home-intelligence-categorias-${date}.csv`
    } else {
      csv = await exportTransactions()
      filename = `home-intelligence-transacciones-${date}.csv`
    }

    return new Response("﻿" + csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido"
    return Response.json({ error: message }, { status: 500 })
  }
}
