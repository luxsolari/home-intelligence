"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getCurrentProfile, getProfileById } from "@/features/people/profiles"
import { getDataScope } from "@/features/settings/scope"
import { getMemberPermissions } from "@/features/settings/member-permissions"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { requestDeletion } from "@/features/requests/deletions"
import { deleteTransaction, updateTransaction } from "@/features/transactions/actions"
import { combineDateOnlyAndTimeToISOString, getTimeHHmmInTZ, normalizeDateOnly } from "@/lib/date-utils"
import { resolveEditMode } from "@/lib/permission-utils"
import { logServerError } from "@/lib/server-error-utils"
import { buildInvestmentTransferMetadata, INVESTMENT_CATEGORY_IDS } from "@/features/investments/transfer-utils"
import type { Asset, DualInvestment, EditMode, InvestmentMovement, MemberPermission, PermissionScope, Transaction } from "@/lib/types"
import type { HistoryCorrectionContext, HistoryCorrectionInput } from "@/features/investments/history-correction-types"

const uuidSchema = z.string().uuid()
const dateSchema = z.string().refine((value) => normalizeDateOnly(value) === value, "Fecha inválida")
const finite = z.number().finite()
const nonnegative = finite.nonnegative()
const optionalMoney = nonnegative.nullable()
const notesSchema = z.string().trim().max(2000).nullable()

const positionSchema = z.object({
  id: uuidSchema,
  expectedUpdatedAt: z.string().min(1),
  quantity: optionalMoney,
  costBasisArs: nonnegative,
  costBasisUsd: nonnegative,
  currentUnitPriceArs: optionalMoney,
  currentUnitPriceUsd: optionalMoney,
  statedValueArs: optionalMoney,
  statedValueUsd: optionalMoney,
  status: z.enum(["open", "closed"]),
})

const movementSchema = z.object({
  kind: z.literal("movement"),
  action: z.enum(["edit", "delete"]),
  id: uuidSchema,
  expectedUpdatedAt: z.string().min(1),
  confirmedPositions: z.boolean(),
  movement: z.object({
    amountArs: finite,
    amountUsd: finite,
    quantityDelta: finite.nullable(),
    counterQuantityDelta: finite.nullable(),
    costBasisRemovedArs: optionalMoney,
    costBasisRemovedUsd: optionalMoney,
    categoryId: uuidSchema.nullable(),
    date: dateSchema,
    notes: notesSchema,
  }),
  move: z.object({
    quantityFrom: finite.positive(),
    quantityTo: finite.positive(),
    expectedPairedUpdatedAt: z.string().min(1),
  }).nullable(),
  positions: z.array(positionSchema),
  linkedMovements: z.array(z.object({
    id: uuidSchema,
    expectedUpdatedAt: z.string().min(1),
    amountArs: finite,
    amountUsd: finite,
    quantityDelta: finite.nullable(),
    counterQuantityDelta: finite.nullable(),
    costBasisRemovedArs: optionalMoney,
    costBasisRemovedUsd: optionalMoney,
    contractExpectedUpdatedAt: z.string().min(1).nullable(),
    principalCostBasisArs: optionalMoney,
    principalCostBasisUsd: optionalMoney,
    confirmed: z.literal(true),
  })),
  contract: z.object({
    expectedUpdatedAt: z.string().min(1),
    principalQuantity: finite.positive(),
    principalCostBasisArs: nonnegative,
    principalCostBasisUsd: nonnegative,
    settledQuantity: finite.positive().nullable(),
    settledAt: dateSchema.nullable(),
    exercised: z.boolean().nullable(),
    strikePrice: finite.positive(),
    apy: nonnegative,
    notes: notesSchema,
  }).nullable(),
})

const transferSchema = z.object({
  kind: z.literal("transfer"),
  action: z.enum(["edit", "delete"]),
  id: uuidSchema,
  expectedUpdatedAt: z.string().min(1),
  amount: finite,
  currency: z.enum(["ARS", "USD"]),
  date: dateSchema,
  notes: notesSchema,
})

const correctionSchema = z.discriminatedUnion("kind", [movementSchema, transferSchema])
const INVESTMENT_TRANSFER_IDS = Object.values(INVESTMENT_CATEGORY_IDS)

function revalidateHistoryPaths() {
  revalidatePath("/activos")
  revalidatePath("/activos/[id]", "page")
  revalidatePath("/cuentas")
  revalidatePath("/transacciones")
  revalidatePath("/admin/solicitudes")
  revalidatePath("/solicitudes")
  revalidatePath("/")
}

async function queueHistoryCorrection(
  supabase: Awaited<ReturnType<typeof createClient>>,
  requestedBy: string,
  resourceType: "transaction" | "investment_movement",
  resourceId: string,
  proposedData: Record<string, unknown>,
  originalData: Record<string, unknown>,
): Promise<{ success: boolean; error?: string }> {
  const { data: existing, error: lookupError } = await supabase.from("pending_edits").select("id")
    .eq("resource_type", resourceType).eq("resource_id", resourceId).eq("status", "pending").maybeSingle()
  if (lookupError) return { success: false, error: lookupError.message }
  if (existing) return { success: false, error: "Ya existe una solicitud pendiente para este registro" }
  const { error } = await supabase.from("pending_edits").insert({
    resource_type: resourceType,
    resource_id: resourceId,
    requested_by: requestedBy,
    proposed_data: proposedData,
    original_data: originalData,
  })
  return error ? { success: false, error: error.message } : { success: true }
}

async function resourceMode(
  userId: string,
  ownerId: string | null,
  resource: "transaction" | "asset",
  permissions: MemberPermission[],
): Promise<EditMode> {
  let scope: PermissionScope = "own"
  if (ownerId !== userId) {
    const owner = ownerId ? await getProfileById(ownerId) : null
    scope = owner?.role === "admin" ? "others_admin" : "others_member"
  }
  return resolveEditMode(userId, resource, permissions, scope)
}

async function correctionMode(
  profile: { id: string; role: string },
  ownerId: string | null,
  accountOwners: Array<{ type: string; created_by: string | null }>,
  assets: Asset[],
  requireOwnRecords = false,
  relatedTransactionOwners: Array<string | null> = [],
): Promise<EditMode> {
  if (profile.role === "admin") return "allow"
  if (profile.role !== "member") return "block"
  const permissionsResult = await getMemberPermissions()
  if (!permissionsResult.success) return "block"
  const permissions = permissionsResult.data ?? []
  const modes = await Promise.all([
    resourceMode(profile.id, ownerId, "transaction", permissions),
    ...relatedTransactionOwners.map((relatedOwner) => resourceMode(profile.id, relatedOwner, "transaction", permissions)),
    ...assets.map((asset) => resourceMode(profile.id, asset.created_by, "asset", permissions)),
  ])
  if (modes.includes("block")) return "block"
  if (requireOwnRecords && (
    ownerId !== profile.id
    || relatedTransactionOwners.some((relatedOwner) => relatedOwner !== profile.id)
    || assets.some((asset) => asset.created_by !== profile.id)
  )) {
    return "request"
  }
  // Investment writes already require ownership of the cartera itself. An
  // admin can approve a request for another cartera; a member cannot bypass it.
  if (accountOwners.some((account) => account.type === "investment" && account.created_by !== profile.id)) {
    return "request"
  }
  return modes.includes("request") ? "request" : "allow"
}

function parseHistoryId(historyId: string): { kind: "movement" | "transfer"; id: string } | null {
  const kind = historyId.startsWith("mov-") ? "movement" : historyId.startsWith("tx-") ? "transfer" : null
  const id = historyId.slice(kind === "movement" ? 4 : 3)
  return kind && uuidSchema.safeParse(id).success ? { kind, id } : null
}

export async function getInvestmentHistoryCorrectionContext(historyId: string): Promise<{
  success: boolean
  context?: HistoryCorrectionContext
  error?: string
}> {
  try {
    const parsed = parseHistoryId(historyId)
    if (!parsed) return { success: false, error: "Movimiento inválido" }
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const profile = await getCurrentProfile()
    if (!user || !profile) return { success: false, error: "No autenticado" }

    if (parsed.kind === "transfer") {
      const { data, error } = await supabase.from("transactions").select("*").eq("id", parsed.id).maybeSingle()
      if (error || !data || data.transaction_type !== "transfer" || data.is_projected || data.is_account_opening_balance) {
        return { success: false, error: "Transferencia de cartera no encontrada" }
      }
      const transaction = data as Transaction
      const ids = [transaction.account_id, transaction.destination_account_id].filter((id): id is string => Boolean(id))
      const { data: accounts, error: accountsError } = await supabase
        .from("accounts").select("id, type, created_by").in("id", ids)
      if (accountsError || (accounts?.length ?? 0) !== ids.length || !accounts.some((account) => account.type === "investment")) {
        return { success: false, error: "No se pudieron cargar las cuentas vinculadas" }
      }
      if ((await getDataScope()) === "mine" && !accounts.some((account) => account.type === "investment" && account.created_by === profile.id)) {
        return { success: false, error: "La transferencia está fuera de tu vista de datos" }
      }
      return {
        success: true,
        context: {
          kind: "transfer",
          transaction,
          systemTransfer: transaction.category_id !== null && INVESTMENT_TRANSFER_IDS.some((id) => id === transaction.category_id),
          mode: await correctionMode(profile, transaction.created_by, [], []),
        },
      }
    }

    const { data, error } = await supabase.from("investment_movements").select("*").eq("id", parsed.id).maybeSingle()
    if (error || !data) return { success: false, error: "Movimiento no encontrado" }
    const movement = data as InvestmentMovement
    const { data: account, error: accountError } = await supabase
      .from("accounts").select("id, type, created_by").eq("id", movement.account_id).maybeSingle()
    if (accountError || !account || account.type !== "investment") {
      return { success: false, error: "Cartera no encontrada" }
    }
    if ((await getDataScope()) === "mine" && account.created_by !== profile.id) {
      return { success: false, error: "El movimiento está fuera de tu vista de datos" }
    }

    let pairedMovement: InvestmentMovement | null = null
    const linkedAccounts = [account]
    if (movement.type === "move" && movement.group_id) {
      const { data: pair, error: pairError } = await supabase
        .from("investment_movements").select("*").eq("group_id", movement.group_id).neq("id", movement.id).maybeSingle()
      if (pairError || !pair) return { success: false, error: "Falta la otra parte del movimiento entre carteras" }
      pairedMovement = pair as InvestmentMovement
      const { data: pairedAccount, error: pairedAccountError } = await supabase
        .from("accounts").select("id, type, created_by").eq("id", pairedMovement.account_id).maybeSingle()
      if (pairedAccountError || !pairedAccount || pairedAccount.type !== "investment") {
        return { success: false, error: "Falta la otra cartera del movimiento" }
      }
      linkedAccounts.push(pairedAccount)
    }

    let contract: DualInvestment | null = null
    if (movement.dual_investment_id) {
      const { data: rawContract, error: contractError } = await supabase
        .from("dual_investments").select("*").eq("id", movement.dual_investment_id).maybeSingle()
      if (contractError) return { success: false, error: contractError.message }
      contract = (rawContract as DualInvestment) ?? null
    }

    const { data: dependencyIdsRaw, error: dependencyError } = await supabase
      .rpc("investment_movement_dependency_ids", { p_movement_id: movement.id })
    if (dependencyError) return { success: false, error: "No se pudieron cargar las operaciones vinculadas" }
    const dependencyIds = (dependencyIdsRaw ?? []) as string[]
    const { data: rawLinkedMovements, error: linkedError } = dependencyIds.length > 0
      ? await supabase.from("investment_movements").select("*").in("id", dependencyIds)
        .order("created_at", { ascending: true })
      : { data: [], error: null }
    if (linkedError || (rawLinkedMovements?.length ?? 0) !== dependencyIds.length) {
      return { success: false, error: "No se pudieron cargar todas las operaciones vinculadas" }
    }
    const linkedRows = (rawLinkedMovements ?? []) as InvestmentMovement[]
    const linkedContractIds = [...new Set(linkedRows.map((row) => row.dual_investment_id)
      .filter((id): id is string => Boolean(id) && id !== contract?.id))]
    const { data: rawLinkedContracts, error: linkedContractsError } = linkedContractIds.length > 0
      ? await supabase.from("dual_investments").select("*").in("id", linkedContractIds)
      : { data: [], error: null }
    if (linkedContractsError || (rawLinkedContracts?.length ?? 0) !== linkedContractIds.length) {
      return { success: false, error: "No se pudieron cargar todos los contratos vinculados" }
    }
    const contractById = new Map<string, DualInvestment>()
    if (contract) contractById.set(contract.id, contract)
    for (const linkedContract of (rawLinkedContracts ?? []) as DualInvestment[]) {
      contractById.set(linkedContract.id, linkedContract)
    }
    const linkedMovements = linkedRows.map((linkedMovement) => ({
      movement: linkedMovement,
      contract: linkedMovement.dual_investment_id
        ? contractById.get(linkedMovement.dual_investment_id) ?? null
        : null,
    }))
    const ids = [...new Set([
      movement.asset_id, movement.counter_asset_id, pairedMovement?.asset_id,
      contract?.source_asset_id, contract?.settled_asset_id,
      ...linkedRows.flatMap((row) => [row.asset_id, row.counter_asset_id]),
      ...Array.from(contractById.values()).flatMap((value) => [value.source_asset_id, value.settled_asset_id]),
    ].filter((id): id is string => Boolean(id)))]
    const { data: rawPositions, error: positionsError } = ids.length > 0
      ? await supabase.from("assets").select("*").in("id", ids)
      : { data: [], error: null }
    if (positionsError || (rawPositions?.length ?? 0) !== ids.length) {
      return { success: false, error: "No se pudieron cargar todas las posiciones vinculadas" }
    }
    const positions = (rawPositions ?? []) as Asset[]
    const linkedAccountIds = [...new Set(linkedRows.map((row) => row.account_id))]
      .filter((id) => !linkedAccounts.some((existing) => existing.id === id))
    if (linkedAccountIds.length > 0) {
      const { data: otherAccounts, error: otherAccountsError } = await supabase
        .from("accounts").select("id, type, created_by").in("id", linkedAccountIds)
      if (otherAccountsError || (otherAccounts?.length ?? 0) !== linkedAccountIds.length) {
        return { success: false, error: "No se pudieron cargar todas las carteras vinculadas" }
      }
      linkedAccounts.push(...otherAccounts)
    }
    if ((await getDataScope()) === "mine" && linkedAccounts.some((linkedAccount) =>
      linkedAccount.type === "investment" && linkedAccount.created_by !== profile.id,
    )) {
      return { success: false, error: "Hay operaciones vinculadas fuera de tu vista de datos" }
    }
    return {
      success: true,
      context: {
        kind: "movement",
        movement,
        pairedMovement,
        positions,
        contract,
        linkedMovements,
        mode: await correctionMode(
          profile, movement.created_by, linkedAccounts, positions, true,
          [...(pairedMovement ? [pairedMovement.created_by] : []), ...linkedRows.map((row) => row.created_by)],
        ),
      },
    }
  } catch (error: unknown) {
    logServerError("Error loading investment history correction:", error)
    return { success: false, error: "No se pudo cargar el movimiento" }
  }
}

export async function correctInvestmentHistory(input: HistoryCorrectionInput): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  try {
    const parsed = correctionSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data
    const contextResult = await getInvestmentHistoryCorrectionContext(`${d.kind === "movement" ? "mov" : "tx"}-${d.id}`)
    if (!contextResult.success || !contextResult.context) return { success: false, error: contextResult.error }
    const context = contextResult.context
    if (context.mode === "block") return { success: false, error: "No tenés permiso para corregir este movimiento" }

    const supabase = await createClient()
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }

    if (d.kind === "movement" && context.kind === "movement") {
      if (context.mode === "request") {
        const result = await queueHistoryCorrection(
          supabase, profile.id, "investment_movement", d.id,
          d as unknown as Record<string, unknown>, context as unknown as Record<string, unknown>,
        )
        if (!result.success) return result
        revalidateHistoryPaths()
        return { success: true, pending: true }
      }
      const { error } = await supabase.rpc("correct_investment_movement", {
        p_movement_id: d.id,
        p_correction: d,
      })
      if (error) return { success: false, error: error.message }
      revalidateHistoryPaths()
      return { success: true }
    }

    if (d.kind !== "transfer" || context.kind !== "transfer") {
      return { success: false, error: "El tipo de movimiento cambió" }
    }
    const transaction = context.transaction
    if (d.action === "delete") {
      const result = context.mode === "request"
        ? await requestDeletion("transaction", d.id)
        : await deleteTransaction(d.id)
      if (result.success) revalidateHistoryPaths()
      return context.mode === "request" && result.success ? { success: true, pending: true } : result
    }
    if (!context.systemTransfer) {
      return { success: false, error: "Editá esta transferencia con el formulario de transacciones" }
    }
    if (d.amount <= 0) return { success: false, error: "El monto debe ser positivo" }
    if (transaction.updated_at !== d.expectedUpdatedAt) {
      return { success: false, error: "La transferencia cambió; volvé a abrirla" }
    }

    const ids = [transaction.account_id, transaction.destination_account_id].filter((id): id is string => Boolean(id))
    const { data: accounts, error: accountsError } = await supabase.from("accounts")
      .select("id, name, type, currency").in("id", ids)
    if (accountsError || (accounts?.length ?? 0) !== ids.length) {
      return { success: false, error: "No se pudieron cargar las cuentas de la transferencia" }
    }
    if (accounts.some((account) => account.type !== "investment" && account.currency !== d.currency)) {
      return { success: false, error: "La moneda debe coincidir con la cuenta que no es cartera" }
    }

    const operation = Object.entries(INVESTMENT_CATEGORY_IDS)
      .find(([, id]) => id === transaction.category_id)?.[0] as "deposit" | "withdraw" | "between" | undefined
    if (!operation) return { success: false, error: "La categoría de inversión cambió" }
    const originName = accounts.find((account) => account.id === transaction.account_id)?.name ?? "Cuenta origen"
    const destinationName = accounts.find((account) => account.id === transaction.destination_account_id)?.name ?? "Cuenta destino"
    const metadata = buildInvestmentTransferMetadata({
      operation,
      originName,
      destinationName,
      currency: d.currency,
      amount: d.amount,
      userNotes: d.notes,
    })
    const [year, month] = d.date.split("-").map(Number)
    const updateData: Record<string, string | number | null> = {
      description: metadata.description,
      notes: metadata.notes,
      amount_ars: d.currency === "ARS" ? d.amount : 0,
      amount_usd_oficial: d.currency === "USD" ? d.amount : 0,
      amount_usd_crypto: 0,
      transaction_date: d.date,
      month,
      year,
      updated_by: profile.id,
      updated_at: new Date().toISOString(),
    }
    if (transaction.transaction_occurred_at) {
      const timezone = await getHouseholdTimezone()
      const time = getTimeHHmmInTZ(new Date(transaction.transaction_occurred_at), timezone)
      const occurredAt = combineDateOnlyAndTimeToISOString(d.date, time, timezone)
      if (!occurredAt) return { success: false, error: "Hora inválida" }
      updateData.transaction_occurred_at = occurredAt
    }

    if (context.mode === "request") {
      const result = await queueHistoryCorrection(
        supabase, profile.id, "transaction", d.id,
        updateData, transaction as unknown as Record<string, unknown>,
      )
      if (result.success) revalidateHistoryPaths()
      return result.success ? { success: true, pending: true } : result
    }
    const isOtherMemberRecord = profile.role === "member" && transaction.created_by !== profile.id
    const writer = isOtherMemberRecord ? createAdminClient() : supabase
    const { data: updated, error } = await writer.from("transactions").update(updateData)
      .eq("id", d.id).eq("updated_at", d.expectedUpdatedAt).select("id").maybeSingle()
    if (error) return { success: false, error: error.message }
    if (!updated) return { success: false, error: "La transferencia cambió; volvé a abrirla" }
    revalidateHistoryPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error correcting investment history:", error)
    return { success: false, error: "No se pudo corregir el movimiento" }
  }
}

export async function editOrdinaryInvestmentTransfer(id: string | null, formData: FormData): Promise<{
  success: boolean
  error?: string
  pending?: boolean
}> {
  if (!id) return { success: false, error: "Transferencia no encontrada" }
  const result = await updateTransaction(id, formData)
  if (result.success) revalidateHistoryPaths()
  return result
}
