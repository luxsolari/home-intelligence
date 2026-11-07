import { NextResponse } from "next/server"
import { getTopTransactionsByAmount } from "@/features/transactions/queries"
import { parseDateOnly } from "@/lib/date-utils"

export const dynamic = "force-dynamic"

type TopTxScope = "all" | "month"

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const rawScope = searchParams.get("scope")
    if (rawScope !== "all" && rawScope !== "month") {
      return NextResponse.json({ success: false, error: "Ámbito inválido" }, { status: 400 })
    }
    const scope = rawScope
    const referenceDate = searchParams.get("referenceDate")
    const today = referenceDate ? parseDateOnly(referenceDate) : null
    if ((scope === "month" && !today) || (referenceDate !== null && !today)) {
      return NextResponse.json({ success: false, error: "Fecha de referencia inválida" }, { status: 400 })
    }

    const topTransactions = await getTopTransactionsByAmount({
      limit: 5,
      month: scope === "month" ? today?.month : undefined,
      year: scope === "month" ? today?.year : undefined,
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
