"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getCurrentProfile } from "@/features/people/profiles"
import { requestDeletion } from "@/features/requests/deletions"
import type { Category, TransactionType, EditMode } from "@/lib/types"

/**
 * Vinculación opcional de una categoría de gasto/transferencia a un tipo de
 * cuenta. `isInternalTransfer` habilita el selector de cuenta destino en el
 * formulario de transacciones (sin esto, la categoría se comporta como una
 * cuenta única, igual que hoy). En una categoría de gasto esto modela una
 * "pseudotransferencia" — un gasto en lo contable (cuenta en los reportes)
 * que además mueve dinero entre dos cuentas propias, ej. el pago de una
 * tarjeta de crédito.
 */
interface AccountLinkingInput {
  linksToAccountType?: string | null
  linksToDestinationAccountType?: string | null
  isInternalTransfer?: boolean
}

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
  isRecurring = false,
  defaultPaymentMethod: string | null = null,
  isTaxDeductible = false,
  incomeSourceType: string | null = null,
  defaultTransferDirection: "entrada" | "salida" | null = null,
  accountLinking?: AccountLinkingInput,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const profile = await getCurrentProfile()
  if (!profile) return { success: false, error: "No autenticado" }

  // Get max sort_order for this type
  const { data: existing } = await supabase
    .from("categories")
    .select("sort_order")
    .eq("type", type)
    .order("sort_order", { ascending: false })
    .limit(1)

  const nextOrder = existing && existing.length > 0 ? existing[0].sort_order + 1 : 0

  // Savings transfers always impact balance
  const isBalanceDeducting = type === "transfer" ? (isSavingsTransfer || balanceDeductingDefault) : false
  const isInternalTransfer = (type === "transfer" || type === "expense") && !!accountLinking?.isInternalTransfer

  const { error } = await supabase.from("categories").insert({
    name,
    type,
    balance_deducting_default: isBalanceDeducting,
    is_savings_transfer: type === "transfer" ? isSavingsTransfer : false,
    default_transfer_direction: type === "transfer" && isBalanceDeducting ? defaultTransferDirection : null,
    is_recurring: isRecurring,
    default_payment_method: type !== "transfer" ? defaultPaymentMethod : null,
    is_tax_deductible: type !== "transfer" ? isTaxDeductible : false,
    income_source_type: type === "income" ? incomeSourceType : null,
    budget_currency: "ARS",
    sort_order: nextOrder,
    is_active: true,
    color: "",
    icon: "",
    links_to_account_type: type === "expense" || type === "transfer" ? accountLinking?.linksToAccountType ?? null : null,
    links_to_destination_account_type: isInternalTransfer ? accountLinking?.linksToDestinationAccountType ?? null : null,
    is_internal_transfer: isInternalTransfer,
    created_by: profile.id,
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
  isRecurring?: boolean,
  defaultPaymentMethod?: string | null,
  isTaxDeductible?: boolean,
  incomeSourceType?: string | null,
  defaultTransferDirection?: "entrada" | "salida" | null,
  accountLinking?: AccountLinkingInput,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const profile = await getCurrentProfile()
  if (!profile) return { success: false, error: "No autenticado" }

  // Fetch category to determine its type
  const { data: category } = await supabase.from("categories").select("type, is_system").eq("id", id).single()
  if (category?.is_system) return { success: false, error: "Las categorías internas del sistema no se pueden editar" }
  const categoryType = category?.type as TransactionType | undefined

  const updateData: {
    name: string
    updated_at: string
    updated_by: string
    balance_deducting_default?: boolean
    is_savings_transfer?: boolean
    default_transfer_direction?: "entrada" | "salida" | null
    is_recurring?: boolean
    default_payment_method?: string | null
    is_tax_deductible?: boolean
    income_source_type?: string | null
    links_to_account_type?: string | null
    links_to_destination_account_type?: string | null
    is_internal_transfer?: boolean
  } = {
    name,
    updated_at: new Date().toISOString(),
    updated_by: profile.id,
  }

  // Handle savings transfer flag
  if (isSavingsTransfer !== undefined) {
    updateData.is_savings_transfer = isSavingsTransfer
    // Savings transfers always impact balance
    if (isSavingsTransfer) {
      updateData.balance_deducting_default = true
    } else if (balanceDeductingDefault !== undefined) {
      updateData.balance_deducting_default = balanceDeductingDefault
    }
  } else if (balanceDeductingDefault !== undefined) {
    updateData.balance_deducting_default = balanceDeductingDefault
  }

  // Type-specific defaults
  if (defaultTransferDirection !== undefined) updateData.default_transfer_direction = defaultTransferDirection
  if (isRecurring !== undefined) updateData.is_recurring = isRecurring
  if (categoryType !== "transfer" && defaultPaymentMethod !== undefined) updateData.default_payment_method = defaultPaymentMethod
  if (categoryType !== "transfer" && isTaxDeductible !== undefined) updateData.is_tax_deductible = isTaxDeductible
  if (categoryType === "income" && incomeSourceType !== undefined) updateData.income_source_type = incomeSourceType

  if (accountLinking !== undefined && (categoryType === "expense" || categoryType === "transfer")) {
    updateData.links_to_account_type = accountLinking.linksToAccountType ?? null
    const isInternalTransfer = !!accountLinking.isInternalTransfer
    updateData.is_internal_transfer = isInternalTransfer
    updateData.links_to_destination_account_type = isInternalTransfer
      ? accountLinking.linksToDestinationAccountType ?? null
      : null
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
): Promise<{ success: boolean; error?: string; usageCount?: number; requested?: boolean }> {
  const supabase = await createClient()
  const profile = await getCurrentProfile()

  if (!profile) return { success: false, error: "No autenticado" }

  const { data: protectedCategory } = await supabase
    .from("categories")
    .select("is_system")
    .eq("id", id)
    .maybeSingle()
  if (protectedCategory?.is_system) {
    return { success: false, error: "Las categorías internas del sistema no se pueden eliminar" }
  }

  // Check usage first
  const { count } = await supabase
    .from("transactions")
    .select("*", { count: "exact", head: true })
    .eq("category_id", id)

  if (count && count > 0) {
    return { success: false, error: `Esta categoría tiene ${count} transacciones asociadas. Eliminalas primero o reasignalas.`, usageCount: count }
  }

  // Admins delete directly
  if (profile.role === "admin") {
    const { error } = await supabase.from("categories").delete().eq("id", id)
    if (error) return { success: false, error: error.message }
    revalidatePath("/configuracion")
    return { success: true }
  }

  // Members: enforce ownership — only the creator can request deletion
  const { data: category } = await supabase.from("categories").select("created_by").eq("id", id).single()
  if (!category || category.created_by !== profile.id) {
    return { success: false, error: "Solo podés eliminar categorías que vos creaste" }
  }

  // Resolve effective permission (user-specific overrides global; default is "allow")
  const [{ data: userPerm }, { data: globalPerm }] = await Promise.all([
    supabase.from("member_permissions").select("edit_mode").eq("user_id", profile.id).eq("resource_type", "category").maybeSingle(),
    supabase.from("member_permissions").select("edit_mode").is("user_id", null).eq("resource_type", "category").maybeSingle(),
  ])

  const effectiveMode = (userPerm?.edit_mode ?? globalPerm?.edit_mode ?? "allow") as EditMode

  if (effectiveMode === "block") {
    return { success: false, error: "No tenés permiso para eliminar categorías" }
  }

  if (effectiveMode === "request") {
    const result = await requestDeletion("category", id)
    if (!result.success) return { success: false, error: result.error }
    return { success: true, requested: true }
  }

  // effectiveMode === "allow" → bypass RLS with admin client
  const adminClient = createAdminClient()
  const { error } = await adminClient.from("categories").delete().eq("id", id)
  if (error) return { success: false, error: error.message }

  revalidatePath("/configuracion")
  return { success: true }
}

export async function toggleCategoryActive(
  id: string,
  isActive: boolean,
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const { data: category } = await supabase
    .from("categories")
    .select("is_system")
    .eq("id", id)
    .maybeSingle()
  if (category?.is_system) {
    return { success: false, error: "Las categorías internas del sistema no se pueden desactivar" }
  }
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
