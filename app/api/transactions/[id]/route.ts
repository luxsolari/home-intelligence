import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

type RouteParams = {
  params: Promise<{ id: string }>
}

export async function GET(_: Request, { params }: RouteParams) {
  try {
    const { id } = await params
    if (!id) {
      return NextResponse.json({ success: false, error: "Missing transaction id" }, { status: 400 })
    }

    const supabase = await createClient()
    const { data, error } = await supabase
      .from("transactions")
      .select(`
        *,
        investment_transfer_provenance(transaction_id),
        transaction_fx_projection(ars, usd_oficial, usd_crypto),
        category:categories(*),
        account:accounts!transactions_account_id_fkey(id, name, type, color, currency, is_active, impacts_balance),
        destination_account:accounts!transactions_destination_account_id_fkey(id, name, type, color, currency, is_active, impacts_balance),
        creator:profiles!transactions_created_by_fkey(full_name, avatar_color),
        updater:profiles!transactions_updated_by_fkey(full_name, avatar_color)
      `)
      .eq("id", id)
      .maybeSingle()

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }

    if (!data) {
      return NextResponse.json({ success: false, error: "Transaction not found" }, { status: 404 })
    }

    return NextResponse.json({ success: true, data })
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Internal server error",
      },
      { status: 500 },
    )
  }
}
