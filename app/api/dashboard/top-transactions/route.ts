import { NextResponse } from "next/server"
import { getTopTransactionsByAmount } from "@/features/transactions/queries"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { getDatePartsInTZ } from "@/lib/date-utils"

export const dynamic = "force-dynamic"

type TopTxScope = "all" | "month"

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const scope = searchParams.get("scope") === "all" ? "all" : "month"

    // El mes y año del hogar, no los del servidor. Ver TD-003.
    const today = getDatePartsInTZ(new Date(), await getHouseholdTimezone())
    const currentYear = today.year
    const currentMonth = today.month

    const topTransactions = await getTopTransactionsByAmount({
      limit: 5,
      month: scope === "month" ? currentMonth : undefined,
      year: scope === "month" ? currentYear : undefined,
    })

    const transactions = topTransactions.map((t) => ({
      id: t.id,
      description: t.description || "Sin descripcion",
      category: t.category?.name || "Sin categoria",
      amount: t.amount_ars,
      type: t.transaction_type as "expense" | "income" | "transfer",
      date: t.transaction_occurred_at || t.transaction_date,
      creator: t.creator,
    }))

    return NextResponse.json({
      success: true,
      scope: scope as TopTxScope,
      transactions,
    })
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        transactions: [],
        error: error instanceof Error ? error.message : "Internal server error",
      },
      { status: 500 },
    )
  }
}
