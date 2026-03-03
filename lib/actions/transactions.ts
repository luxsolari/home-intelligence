"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import type { Transaction, TransactionType } from "@/lib/types"

function getMonthYearFromDateString(dateStr: string) {
  const [yearStr, monthStr] = dateStr.split("-")
  const year = Number.parseInt(yearStr, 10)
  const month = Number.parseInt(monthStr, 10)

  return {
    year: Number.isFinite(year) ? year : new Date().getFullYear(),
    month: Number.isFinite(month) ? month : new Date().getMonth() + 1,
  }
}

export async function getTransactions(params?: {
  month?: number
  year?: number
  type?: TransactionType
  categoryId?: string
  limit?: number
}) {
  try {
    console.log("[v0] getTransactions called with params:", params)
    const supabase = await createClient()
    console.log("[v0] Supabase client created")

    let query = supabase
      .from("transactions")
      .select(`
        *,
        category:categories(id, name, type, color, icon),
        creator:profiles!created_by(full_name, avatar_color)
      `)
      .order("transaction_date", { ascending: false })

    if (params?.month) {
      query = query.eq("month", params.month)
    }
    if (params?.year) {
      query = query.eq("year", params.year)
    }
    if (params?.type) {
      query = query.eq("transaction_type", params.type)
    }
    if (params?.categoryId) {
      query = query.eq("category_id", params.categoryId)
    }
    if (params?.limit) {
      query = query.limit(params.limit)
    }

    console.log("[v0] Executing query...")
    const { data, error } = await query
    console.log("[v0] Query complete - rows:", data?.length || 0, "error:", error?.message || "none")

    if (error) {
      console.error("Error fetching transactions:", error)
      return []
    }

    return data as (Transaction & {
      category: { id: string; name: string; type: string; color: string; icon: string } | null
      creator: { full_name: string; avatar_color: string } | null
    })[]
  } catch (err) {
    console.error("[v0] Exception in getTransactions:", err)
    return []
  }
}

export async function createTransaction(formData: FormData) {
  const supabase = await createClient()
  const transactionDateStr = formData.get("transaction_date") as string
  const { month, year } = getMonthYearFromDateString(transactionDateStr)

  const data = {
    category_id: (formData.get("category_id") as string) || null,
    description: formData.get("description") as string,
    amount_ars: Number.parseFloat(formData.get("amount_ars") as string) || 0,
    amount_usd_oficial: Number.parseFloat(formData.get("amount_usd_oficial") as string) || 0,
    amount_usd_crypto: Number.parseFloat(formData.get("amount_usd_crypto") as string) || 0,
    transaction_type: formData.get("transaction_type") as TransactionType,
    transaction_date: transactionDateStr,
    month,
    year,
    notes: (formData.get("notes") as string) || null,
  }

  const { error } = await supabase.from("transactions").insert([data])

  if (error) {
    console.error("Error creating transaction:", error)
    return { success: false, error: error.message }
  }

  revalidatePath("/")
  revalidatePath("/transacciones")
  return { success: true }
}

export async function updateTransaction(id: string, formData: FormData) {
  const supabase = await createClient()
  const transactionDateStr = formData.get("transaction_date") as string
  const { month, year } = getMonthYearFromDateString(transactionDateStr)

  const data = {
    category_id: (formData.get("category_id") as string) || null,
    description: formData.get("description") as string,
    amount_ars: Number.parseFloat(formData.get("amount_ars") as string) || 0,
    amount_usd_oficial: Number.parseFloat(formData.get("amount_usd_oficial") as string) || 0,
    amount_usd_crypto: Number.parseFloat(formData.get("amount_usd_crypto") as string) || 0,
    transaction_type: formData.get("transaction_type") as TransactionType,
    transaction_date: transactionDateStr,
    month,
    year,
    notes: (formData.get("notes") as string) || null,
    updated_at: new Date().toISOString(),
  }

  const { error } = await supabase.from("transactions").update(data).eq("id", id)

  if (error) {
    console.error("Error updating transaction:", error)
    return { success: false, error: error.message }
  }

  revalidatePath("/")
  revalidatePath("/transacciones")
  return { success: true }
}

export async function deleteTransaction(id: string) {
  const supabase = await createClient()

  const { error } = await supabase.from("transactions").delete().eq("id", id)

  if (error) {
    console.error("Error deleting transaction:", error)
    return { success: false, error: error.message }
  }

  revalidatePath("/")
  revalidatePath("/transacciones")
  return { success: true }
}

export async function getMonthlyTotals(year: number, month: number) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from("transactions")
    .select("transaction_type, amount_ars, amount_usd_oficial, amount_usd_crypto")
    .eq("year", year)
    .eq("month", month)

  if (error) {
    console.error("Error fetching monthly totals:", error)
    return null
  }

  const totals = {
    income: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
    expense: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
    transfer: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
  }

  data.forEach((t) => {
    const type = t.transaction_type as TransactionType
    totals[type].ars += t.amount_ars || 0
    totals[type].usd_oficial += t.amount_usd_oficial || 0
    totals[type].usd_crypto += t.amount_usd_crypto || 0
  })

  return totals
}

export async function getYearlyTotals(year: number) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from("transactions")
    .select("transaction_type, amount_ars, amount_usd_oficial, amount_usd_crypto")
    .eq("year", year)

  if (error) {
    console.error("Error fetching yearly totals:", error)
    return null
  }

  const totals = {
    income: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
    expense: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
    transfer: { ars: 0, usd_oficial: 0, usd_crypto: 0 },
  }

  data.forEach((t) => {
    const type = t.transaction_type as TransactionType
    totals[type].ars += t.amount_ars || 0
    totals[type].usd_oficial += t.amount_usd_oficial || 0
    totals[type].usd_crypto += t.amount_usd_crypto || 0
  })

  return totals
}
