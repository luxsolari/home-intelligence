"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import type { TransactionType } from "@/lib/types"
import { normalizeTransactionType, normalizeCategory } from "@/lib/csv-parser"
import { toLocalDateString } from "@/lib/utils"
import { normalizeDateOnly } from "@/lib/date-utils"

export interface ImportRow {
  description: string
  amount_ars: number
  amount_usd_oficial: number
  amount_usd_crypto: number
  transaction_type: string
  transaction_date: string
  category_name: string
  notes?: string
}

export interface ImportResult {
  success: boolean
  imported: number
  skipped: number
  errors: { row: number; message: string }[]
}

export async function importTransactions(rows: ImportRow[]): Promise<ImportResult> {
  const supabase = await createClient()
  const errors: { row: number; message: string }[] = []
  let imported = 0
  let skipped = 0

  // Fetch all categories for name matching
  const { data: categories } = await supabase
    .from("categories")
    .select("id, name, type")
    .eq("is_active", true)

  const categoryMap = new Map(
    (categories || []).map((c) => [c.name.toLowerCase().trim(), c])
  )

  // Process rows in batches of 50
  const batchSize = 50
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize)
    const transactionsToInsert = []

    for (let j = 0; j < batch.length; j++) {
      const row = batch[j]
      const rowIndex = i + j + 1

      // Skip rows with no description and no amounts
      if (!row.description && !row.amount_ars && !row.amount_usd_oficial) {
        skipped++
        continue
      }

      // Normalize transaction type from sheet format
      const normalizedType = normalizeTransactionType(row.transaction_type) as TransactionType
      if (!["expense", "income", "transfer"].includes(normalizedType)) {
        errors.push({ row: rowIndex, message: `Tipo invalido: "${row.transaction_type}" -> "${normalizedType}"` })
        continue
      }

      // Parse and validate date - support multiple formats
      let dateStr = row.transaction_date
      let dateObj: Date

      if (!dateStr || dateStr.trim() === "" || dateStr.trim() === "-") {
        // If no date, use the 15th of current month as default
        const now = new Date()
        dateObj = new Date(now.getFullYear(), now.getMonth(), 15)
        dateStr = toLocalDateString(dateObj)
      } else {
        // Try DD/MM/YYYY format (Argentine)
        const ddmmyyyy = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
        if (ddmmyyyy) {
          dateObj = new Date(parseInt(ddmmyyyy[3]), parseInt(ddmmyyyy[2]) - 1, parseInt(ddmmyyyy[1]))
          dateStr = toLocalDateString(dateObj)
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
          const [year, month, day] = dateStr.split("-").map((value) => parseInt(value, 10))
          dateObj = new Date(year, month - 1, day)
        } else {
          // Try YYYY-MM-DD or other Date.parse formats
          dateObj = new Date(dateStr)
        }

        if (isNaN(dateObj.getTime())) {
          errors.push({ row: rowIndex, message: `Fecha invalida: "${row.transaction_date}"` })
          continue
        }
      }

      // Normalize and match category
      const normalizedCategoryName = normalizeCategory(row.category_name)
      const matchedCategory = categoryMap.get(normalizedCategoryName.toLowerCase().trim())

      if (!matchedCategory && row.category_name) {
        // Try partial match
        let found = false
        for (const [key, cat] of categoryMap) {
          if (key.includes(row.category_name.toLowerCase().trim()) ||
              row.category_name.toLowerCase().trim().includes(key)) {
            transactionsToInsert.push({
              category_id: cat.id,
              description: row.description || normalizedCategoryName,
              amount_ars: row.amount_ars || 0,
              amount_usd_oficial: row.amount_usd_oficial || 0,
              amount_usd_crypto: row.amount_usd_crypto || 0,
              transaction_type: normalizedType,
              transaction_date: normalizeDateOnly(dateStr),
              month: dateObj.getMonth() + 1,
              year: dateObj.getFullYear(),
              notes: row.notes || null,
              is_recurring: false,
              payment_method: null,
              is_tax_deductible: false,
              debt_name: null,
              is_gross_amount: false,
            })
            found = true
            break
          }
        }
        if (!found) {
          // Insert without category
          transactionsToInsert.push({
            category_id: null,
            description: row.description || row.category_name,
            amount_ars: row.amount_ars || 0,
            amount_usd_oficial: row.amount_usd_oficial || 0,
            amount_usd_crypto: row.amount_usd_crypto || 0,
            transaction_type: normalizedType,
            transaction_date: normalizeDateOnly(dateStr),
            month: dateObj.getMonth() + 1,
            year: dateObj.getFullYear(),
            notes: `Categoria no encontrada: ${row.category_name}`,
            is_recurring: false,
            payment_method: null,
            is_tax_deductible: false,
            debt_name: null,
            is_gross_amount: false,
          })
        }
      } else {
        transactionsToInsert.push({
          category_id: matchedCategory?.id || null,
          description: row.description || normalizedCategoryName,
          amount_ars: row.amount_ars || 0,
          amount_usd_oficial: row.amount_usd_oficial || 0,
          amount_usd_crypto: row.amount_usd_crypto || 0,
          transaction_type: normalizedType,
          transaction_date: normalizeDateOnly(dateStr),
          month: dateObj.getMonth() + 1,
          year: dateObj.getFullYear(),
          notes: row.notes || null,
          is_recurring: false,
          payment_method: null,
          is_tax_deductible: false,
          debt_name: null,
          is_gross_amount: false,
        })
      }
    }

    if (transactionsToInsert.length > 0) {
      const { error } = await supabase.from("transactions").insert(transactionsToInsert)

      if (error) {
        errors.push({
          row: i + 1,
          message: `Error en lote ${Math.floor(i / batchSize) + 1}: ${error.message}`,
        })
      } else {
        imported += transactionsToInsert.length
      }
    }
  }

  revalidatePath("/")
  revalidatePath("/transacciones")
  revalidatePath("/balance-mensual")
  revalidatePath("/balance-anual")

  return {
    success: errors.length === 0,
    imported,
    skipped,
    errors,
  }
}

// --- Subscription import ---

export interface ImportSubscriptionRow {
  service_name: string
  category: string
  description: string
  cost_usd: number
  cost_ars: number
  period: string
  payment_method: string
  is_active: boolean
}

export async function importSubscriptions(rows: ImportSubscriptionRow[]): Promise<ImportResult> {
  const supabase = await createClient()
  const errors: { row: number; message: string }[] = []
  let imported = 0
  let skipped = 0

  const batchSize = 50
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize)
    const toInsert = []

    for (let j = 0; j < batch.length; j++) {
      const row = batch[j]

      if (!row.service_name) {
        skipped++
        continue
      }

      const period = row.period.toLowerCase().includes("anual") || row.period.toLowerCase().includes("annual") || row.period.toLowerCase().includes("yearly")
        ? "annual"
        : "monthly"

      toInsert.push({
        service_name: row.service_name,
        category: row.category || null,
        description: row.description || null,
        cost_usd: row.cost_usd || 0,
        cost_ars: row.cost_ars || 0,
        period,
        payment_method: row.payment_method || null,
        renewal_date: null,
        is_active: row.is_active,
        is_trial: false,
        trial_end_date: null,
      })
    }

    if (toInsert.length > 0) {
      const { error } = await supabase.from("subscriptions").insert(toInsert)

      if (error) {
        errors.push({
          row: i + 1,
          message: `Error en lote ${Math.floor(i / batchSize) + 1}: ${error.message}`,
        })
      } else {
        imported += toInsert.length
      }
    }
  }

  revalidatePath("/")
  revalidatePath("/suscripciones")

  return {
    success: errors.length === 0,
    imported,
    skipped,
    errors,
  }
}
