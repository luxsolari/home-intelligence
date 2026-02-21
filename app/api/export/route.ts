import { createClient } from "@/lib/supabase/server"

export async function GET() {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from("transactions")
    .select("*, categories(name)")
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
  ]

  const rows = (data || []).map((t: any) => [
    t.description || "",
    t.amount_ars || 0,
    t.amount_usd_oficial || 0,
    t.amount_usd_crypto || 0,
    t.transaction_type || "",
    t.transaction_date || "",
    t.categories?.name || "",
    (t.notes || "").replace(/"/g, '""'),
  ])

  const csv = [
    headers.join(";"),
    ...rows.map((r: any[]) => r.map((v) => `"${v}"`).join(";")),
  ].join("\n")

  const date = new Date().toISOString().split("T")[0]

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="gasfin-export-${date}.csv"`,
    },
  })
}
