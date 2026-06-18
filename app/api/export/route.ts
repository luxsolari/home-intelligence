import { createClient } from "@/lib/supabase/server"
import { toLocalDateString } from "@/lib/utils"
import { getCurrentProfile } from "@/lib/actions/profiles"

type ExportTransaction = {
  description: string | null
  amount_ars: number | null
  amount_usd_oficial: number | null
  amount_usd_crypto: number | null
  transaction_type: string | null
  transaction_date: string | null
  notes: string | null
  is_balance_deducting: boolean | null
  transfer_direction: string | null
  is_projected: boolean | null
  categories: { name: string | null } | Array<{ name: string | null }> | null
  account: {
    id: string
    name: string
    type: string
    currency: string
    impacts_balance: boolean
  } | Array<{
    id: string
    name: string
    type: string
    currency: string
    impacts_balance: boolean
  }> | null
  destination_account: {
    id: string
    name: string
    type: string
    currency: string
    impacts_balance: boolean
  } | Array<{
    id: string
    name: string
    type: string
    currency: string
    impacts_balance: boolean
  }> | null
}

type CsvCell = string | number

export async function GET() {
  const profile = await getCurrentProfile()
  if (!profile || profile.role !== "admin") {
    return Response.json({ error: "Solo los administradores pueden exportar datos" }, { status: 403 })
  }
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
      notes,
      is_balance_deducting,
      transfer_direction,
      is_projected,
      categories(name),
      account:accounts!transactions_account_id_fkey(id, name, type, currency, impacts_balance),
      destination_account:accounts!transactions_destination_account_id_fkey(id, name, type, currency, impacts_balance)
    `)
    .eq("is_account_opening_balance", false)
    .order("transaction_date", { ascending: false })

  if (error) {
    return Response.json({ error: error.message }, { status: 500 })
  }

  const headers = [
    "description",
    "amount_ars",
    "amount_usd_oficial",
    "amount_usd_crypto",
    "transaction_type",
    "transaction_date",
    "category_name",
    "notes",
    "account_id",
    "account_name",
    "account_type",
    "account_currency",
    "account_impacts_balance",
    "destination_account_id",
    "destination_account_name",
    "destination_account_type",
    "destination_account_currency",
    "destination_account_impacts_balance",
    "is_balance_deducting",
    "transfer_direction",
    "is_projected",
  ]

  const one = <T,>(value: T | T[] | null): T | null =>
    Array.isArray(value) ? value[0] ?? null : value

  const rows = ((data || []) as unknown as ExportTransaction[]).map((t) => {
    const category = one(t.categories)
    const account = one(t.account)
    const destinationAccount = one(t.destination_account)
    return [
    t.description || "",
    t.amount_ars || 0,
    t.amount_usd_oficial || 0,
    t.amount_usd_crypto || 0,
    t.transaction_type || "",
    t.transaction_date || "",
    category?.name || "",
    t.notes || "",
    account?.id || "",
    account?.name || "",
    account?.type || "",
    account?.currency || "",
    account?.impacts_balance ? "true" : "false",
    destinationAccount?.id || "",
    destinationAccount?.name || "",
    destinationAccount?.type || "",
    destinationAccount?.currency || "",
    destinationAccount?.impacts_balance ? "true" : "false",
    t.is_balance_deducting ? "true" : "false",
    t.transfer_direction || "",
    t.is_projected ? "true" : "false",
    ]
  })

  const csv = [
    headers.join(";"),
    ...rows.map((row: CsvCell[]) =>
      row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(";"),
    ),
  ].join("\n")

  const date = toLocalDateString(new Date())

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="home-intelligence-export-${date}.csv"`,
    },
  })
}
