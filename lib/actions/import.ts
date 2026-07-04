"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import type { TransactionType } from "@/lib/types"
import { normalizeTransactionType, normalizeCategory } from "@/lib/csv-parser"
import { toLocalDateString } from "@/lib/utils"
import { normalizeDateOnly } from "@/lib/date-utils"
import { getCurrentProfile } from "@/lib/actions/profiles"
import type { AccountType, CurrencyType } from "@/lib/types"
import { matchesTransferCounterparty } from "@/lib/account-rules"

export interface ImportRow {
  description: string
  amount_ars: number
  amount_usd_oficial: number
  amount_usd_crypto: number
  transaction_type: string
  transaction_date: string
  category_name: string
  notes?: string
  account_name?: string
  account_id?: string
  account_type?: AccountType | string
  account_currency?: CurrencyType | string
  account_impacts_balance?: boolean | string
  destination_account_name?: string
  destination_account_id?: string
  destination_account_type?: AccountType | string
  destination_account_currency?: CurrencyType | string
  destination_account_impacts_balance?: boolean | string
  is_balance_deducting?: boolean | string
  transfer_direction?: "entrada" | "salida" | string
  is_projected?: boolean | string
}

export interface ImportResult {
  success: boolean
  imported: number
  skipped: number
  errors: { row: number; message: string }[]
}

export async function importTransactions(rows: ImportRow[]): Promise<ImportResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const profile = await getCurrentProfile()
  if (!user || !profile || profile.role === "viewer") {
    return { success: false, imported: 0, skipped: 0, errors: [{ row: 0, message: "Sin permisos para importar" }] }
  }
  const userId = user.id
  const errors: { row: number; message: string }[] = []
  let imported = 0
  let skipped = 0

  // Fetch all categories for name matching
  const { data: categories } = await supabase
    .from("categories")
    .select("id, name, type, is_internal_transfer, links_to_account_type, links_to_destination_account_type")
    .eq("is_active", true)

  const categoryMap = new Map(
    (categories || []).map((c) => [c.name.toLowerCase().trim(), c])
  )
  const { data: existingAccounts } = await supabase
    .from("accounts")
    .select("id, name, type, currency, impacts_balance, is_active")
  const accountMap = new Map(
    (existingAccounts ?? []).map((account) => [account.name.toLowerCase().trim(), account]),
  )
  const accountById = new Map((existingAccounts ?? []).map((account) => [account.id, account]))

  const parseBoolean = (value: boolean | string | undefined, fallback = false) => {
    if (typeof value === "boolean") return value
    if (typeof value !== "string" || value.trim() === "") return fallback
    return ["true", "1", "si", "sí", "yes"].includes(value.toLowerCase().trim())
  }
  const normalizeAccountType = (value: string | undefined): AccountType => {
    return ["cash", "bank", "digital_wallet", "credit_card", "savings"].includes(value ?? "")
      ? value as AccountType
      : "bank"
  }
  const normalizeCurrency = (value: string | undefined): CurrencyType =>
    value?.toUpperCase() === "USD" ? "USD" : "ARS"

  async function resolveAccount(
    externalId: string | undefined,
    name: string | undefined,
    type: string | undefined,
    currency: string | undefined,
    impactsBalance: boolean | string | undefined,
  ) {
    if (externalId && accountById.has(externalId)) return accountById.get(externalId)!
    const normalizedName = name?.trim() || "Importación histórica"
    const key = normalizedName.toLowerCase()
    const existing = accountMap.get(key)
    if (existing) return existing

    const { data: created, error } = await supabase
      .from("accounts")
      .insert({
        ...(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(externalId ?? "")
          ? { id: externalId }
          : {}),
        name: normalizedName,
        type: normalizeAccountType(type),
        currency: normalizeCurrency(currency),
        initial_balance: 0,
        initial_balance_date: "1970-01-01",
        impacts_balance: parseBoolean(impactsBalance, true),
        color: "#64748B",
        icon: "wallet",
        is_active: true,
        notes: "Creada automáticamente durante una importación.",
        created_by: userId,
        updated_by: userId,
      })
      .select("id, name, type, currency, impacts_balance, is_active")
      .single()
    if (error || !created) throw new Error(error?.message || "No se pudo crear la cuenta de importación")
    accountMap.set(key, created)
    accountById.set(created.id, created)
    return created
  }

  // Process rows in batches of 50
  const batchSize = 50
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize)
    const transactionsToInsert: Array<Record<string, unknown>> = []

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

      if (!dateStr || dateStr.trim() === "" || dateStr.trim() === "-") {
        // If no date, use the 15th of current month as default
        const now = new Date()
        dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-15`
      } else {
        // Try DD/MM/YYYY format (Argentine)
        const ddmmyyyy = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
        if (ddmmyyyy) {
          dateStr = `${ddmmyyyy[3]}-${ddmmyyyy[2].padStart(2, "0")}-${ddmmyyyy[1].padStart(2, "0")}`
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
          dateStr = normalizeDateOnly(dateStr)
        } else {
          const parsed = new Date(dateStr)
          if (isNaN(parsed.getTime())) {
            errors.push({ row: rowIndex, message: `Fecha invalida: "${row.transaction_date}"` })
            continue
          }
          dateStr = toLocalDateString(parsed)
        }
      }
      dateStr = normalizeDateOnly(dateStr)
      if (!dateStr) {
        errors.push({ row: rowIndex, message: `Fecha invalida: "${row.transaction_date}"` })
        continue
      }
      const [year, month] = dateStr.split("-").map((value) => Number.parseInt(value, 10))

      // Normalize and match category
      const normalizedCategoryName = normalizeCategory(row.category_name)
      const matchedCategory = categoryMap.get(normalizedCategoryName.toLowerCase().trim())

      let selectedCategory = matchedCategory
      if (!selectedCategory && row.category_name) {
        // Try partial match
        for (const [key, cat] of categoryMap) {
          if (key.includes(row.category_name.toLowerCase().trim()) ||
              row.category_name.toLowerCase().trim().includes(key)) {
            selectedCategory = cat
            break
          }
        }
      }

      if (selectedCategory && selectedCategory.type !== normalizedType) {
        errors.push({ row: rowIndex, message: "La categoría no coincide con el tipo de transacción" })
        continue
      }

      try {
        const origin = await resolveAccount(
          row.account_id,
          row.account_name,
          row.account_type,
          row.account_currency,
          row.account_impacts_balance,
        )
        // Una categoría de gasto con is_internal_transfer es una "pseudotransferencia"
        // (ej. pago de tarjeta de crédito) y también admite cuenta destino.
        const isInternalTransfer = Boolean(selectedCategory?.is_internal_transfer)
        if (selectedCategory?.links_to_account_type && origin.type !== selectedCategory.links_to_account_type) {
          errors.push({ row: rowIndex, message: "La cuenta no es compatible con la categoría" })
          continue
        }
        if (
          !selectedCategory?.links_to_account_type
          && !matchesTransferCounterparty(origin.type, selectedCategory?.links_to_destination_account_type)
        ) {
          errors.push({ row: rowIndex, message: "La cuenta origen no es compatible con la categoría" })
          continue
        }
        const destination = isInternalTransfer
          ? await resolveAccount(
              row.destination_account_id,
              row.destination_account_name,
              row.destination_account_type,
              row.destination_account_currency,
              row.destination_account_impacts_balance,
            )
          : null
        if (
          selectedCategory?.links_to_destination_account_type
          && destination?.type !== selectedCategory.links_to_destination_account_type
        ) {
          errors.push({ row: rowIndex, message: "La cuenta destino no es compatible con la categoría" })
          continue
        }
        if (
          !selectedCategory?.links_to_destination_account_type
          && destination
          && !matchesTransferCounterparty(destination.type, selectedCategory?.links_to_account_type)
        ) {
          errors.push({ row: rowIndex, message: "La cuenta destino no es compatible con la categoría" })
          continue
        }
        if (destination && destination.id === origin.id) {
          errors.push({ row: rowIndex, message: "La cuenta de origen y destino deben ser diferentes" })
          continue
        }

        let amountArs = Number(row.amount_ars || 0)
        let amountUsdOficial = Number(row.amount_usd_oficial || 0)
        let amountUsdCrypto = Number(row.amount_usd_crypto || 0)
        if (isInternalTransfer) {
          const originAmount = origin.currency === "USD" ? amountUsdOficial : amountArs
          const destinationAmount = destination?.currency === "USD" ? amountUsdOficial : amountArs
          if (Math.abs(originAmount) <= 0 || Math.abs(destinationAmount) <= 0) {
            errors.push({ row: rowIndex, message: "La transferencia debe incluir los montos nativos de ambas cuentas" })
            continue
          }
        }
        const isBalanceDeducting = normalizedType === "transfer" && !isInternalTransfer
          ? parseBoolean(row.is_balance_deducting)
          : false
        const transferDirection = isBalanceDeducting && ["entrada", "salida"].includes(row.transfer_direction ?? "")
          ? row.transfer_direction as "entrada" | "salida"
          : null
        if (transferDirection === "entrada") {
          amountArs = -Math.abs(amountArs)
          amountUsdOficial = -Math.abs(amountUsdOficial)
          amountUsdCrypto = -Math.abs(amountUsdCrypto)
        } else if (transferDirection === "salida") {
          amountArs = Math.abs(amountArs)
          amountUsdOficial = Math.abs(amountUsdOficial)
          amountUsdCrypto = Math.abs(amountUsdCrypto)
        }

        transactionsToInsert.push({
          category_id: selectedCategory?.id || null,
          description: row.description || normalizedCategoryName || row.category_name,
          amount_ars: amountArs,
          amount_usd_oficial: amountUsdOficial,
          amount_usd_crypto: amountUsdCrypto,
          transaction_type: normalizedType,
          transaction_date: dateStr,
          month,
          year,
          notes: selectedCategory ? row.notes || null : `Categoría no encontrada: ${row.category_name}`,
          is_recurring: false,
          payment_method: null,
          is_tax_deductible: false,
          debt_name: null,
          is_gross_amount: false,
          is_balance_deducting: isBalanceDeducting,
          transfer_direction: transferDirection,
          account_id: origin.id,
          destination_account_id: destination?.id ?? null,
          is_projected: parseBoolean(row.is_projected),
          is_account_opening_balance: false,
          created_by: userId,
          updated_by: userId,
        })
      } catch (error) {
        errors.push({ row: rowIndex, message: error instanceof Error ? error.message : "Error al resolver cuentas" })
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
  const profile = await getCurrentProfile()
  if (!profile || profile.role === "viewer") {
    return { success: false, imported: 0, skipped: 0, errors: [{ row: 0, message: "Sin permisos para importar" }] }
  }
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
