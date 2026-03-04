"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import type { Category, TransactionType } from "@/lib/types"

export async function getCategories(type?: TransactionType) {
  const supabase = await createClient()

  let query = supabase.from("categories").select("*").eq("is_active", true).order("sort_order", { ascending: true })

  if (type) {
    query = query.eq("type", type)
  }

  const { data, error } = await query

  if (error) {
    console.error("Error fetching categories:", error)
    return []
  }

  return data as Category[]
}

export async function getAllCategories() {
  const supabase = await createClient()
  const { data, error } = await supabase.from("categories").select("*").order("type").order("sort_order", { ascending: true })

  if (error) {
    console.error("Error fetching all categories:", error)
    return []
  }

  return data as Category[]
}

export async function createCategory(
  name: string,
  type: TransactionType,
  balanceDeductingDefault = false,
  isSavingsTransfer = false,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  // Get max sort_order for this type
  const { data: existing } = await supabase
    .from("categories")
    .select("sort_order")
    .eq("type", type)
    .order("sort_order", { ascending: false })
    .limit(1)

  const nextOrder = existing && existing.length > 0 ? existing[0].sort_order + 1 : 0

  // Savings transfers are always balance-deducting
  const isBalanceDeducting = type === "transfer" ? (isSavingsTransfer || balanceDeductingDefault) : false

  const { error } = await supabase.from("categories").insert({
    name,
    type,
    balance_deducting_default: isBalanceDeducting,
    is_savings_transfer: type === "transfer" ? isSavingsTransfer : false,
    sort_order: nextOrder,
    is_active: true,
    color: "",
    icon: "",
  })

  if (error) return { success: false, error: error.message }

  revalidatePath("/configuracion")
  return { success: true }
}

export async function updateCategory(
  id: string,
  name: string,
  balanceDeductingDefault?: boolean,
  isSavingsTransfer?: boolean,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const updateData: {
    name: string
    updated_at: string
    balance_deducting_default?: boolean
    is_savings_transfer?: boolean
  } = {
    name,
    updated_at: new Date().toISOString(),
  }

  // Handle savings transfer flag
  if (isSavingsTransfer !== undefined) {
    updateData.is_savings_transfer = isSavingsTransfer
    // Savings transfers are always balance-deducting
    if (isSavingsTransfer) {
      updateData.balance_deducting_default = true
    } else if (balanceDeductingDefault !== undefined) {
      updateData.balance_deducting_default = balanceDeductingDefault
    }
  } else if (balanceDeductingDefault !== undefined) {
    updateData.balance_deducting_default = balanceDeductingDefault
  }

  const { error } = await supabase
    .from("categories")
    .update(updateData)
    .eq("id", id)

  if (error) return { success: false, error: error.message }

  revalidatePath("/configuracion")
  revalidatePath("/transacciones")
  return { success: true }
}

export async function deleteCategory(
  id: string,
): Promise<{ success: boolean; error?: string; usageCount?: number }> {
  const supabase = await createClient()

  // Check usage first
  const { count } = await supabase
    .from("transactions")
    .select("*", { count: "exact", head: true })
    .eq("category_id", id)

  if (count && count > 0) {
    return { success: false, error: `Esta categoria tiene ${count} transacciones asociadas. Eliminalas primero o reasignalas.`, usageCount: count }
  }

  const { error } = await supabase.from("categories").delete().eq("id", id)
  if (error) return { success: false, error: error.message }

  revalidatePath("/configuracion")
  return { success: true }
}

export async function toggleCategoryActive(
  id: string,
  isActive: boolean,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase
    .from("categories")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id)

  if (error) return { success: false, error: error.message }

  revalidatePath("/configuracion")
  return { success: true }
}

export async function getCategoryUsageCounts(): Promise<Record<string, number>> {
  const supabase = await createClient()
  const { data } = await supabase.from("transactions").select("category_id")

  const counts: Record<string, number> = {}
  if (data) {
    for (const t of data) {
      if (t.category_id) {
        counts[t.category_id] = (counts[t.category_id] || 0) + 1
      }
    }
  }
  return counts
}
