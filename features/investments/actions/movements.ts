"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prepareInvestmentRequest, type InvestmentRequestKey, applyInvestmentOperation, feeTermsSchema, operationExtrasSchema } from "./adjustments"
import {
  canDirectlyMutateAsset,
  canMutateInvestmentAccount,
  getErrorMessage,
  getInvestmentWriteError,
  memberOwnsOrAdmin,
  revalidateInvestmentPaths,
} from "@/features/investments/access"
import {
  type HistoryCorrectionContext,
  type HistoryCorrectionInput,
  buildInvestmentTransferMetadata,
  getPositionIdentity,
  splitCostBasis,
  INVESTMENT_CATEGORY_IDS,
  MAX_HISTORY_CORRECTION_ITEMS,
} from "@/features/investments/rules"
import { addCryptoToTracked } from "@/features/market/actions"
import { getCurrentProfile, getProfileById } from "@/features/people/profiles"
import { requestDeletion } from "@/features/requests/actions"
import { getDataScope, getHouseholdTimezone, getMemberPermissions } from "@/features/settings/actions"
import { deleteTransaction, updateTransaction } from "@/features/transactions/actions"
import { combineDateOnlyAndTimeToISOString, getTimeHHmmInTZ, normalizeDateOnly } from "@/lib/date-utils"
import { resolveEditMode } from "@/lib/permission-utils"
import { logServerError } from "@/lib/utils"
import { boundedArray, exceedsArrayBudget } from "@/lib/validation"
import { applyAuthorizedMemberLedgerChange } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import type {
  Asset,
  AssetType,
  DualInvestment,
  EditMode,
  InvestmentMovement,
  MemberPermission,
  PermissionScope,
  Transaction,
} from "@/lib/types"

const uuidSchema = z.guid()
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
  transfer: z.object({ id: uuidSchema, expectedUpdatedAt: z.string().min(1), amount: finite.positive(), currency: z.enum(["ARS", "USD"]), notes: notesSchema, occurredAt: z.string().nullable().optional() }).optional(),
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
    feeTerms: feeTermsSchema.optional(),
  }),
  move: z.object({
    quantityFrom: finite.positive(),
    quantityTo: finite.positive(),
    expectedPairedUpdatedAt: z.string().min(1),
  }).nullable(),
  positions: boundedArray(positionSchema, MAX_HISTORY_CORRECTION_ITEMS, "Demasiadas posiciones para una corrección"),
  linkedMovements: boundedArray(z.object({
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
    feeTerms: feeTermsSchema.optional(),
  }), MAX_HISTORY_CORRECTION_ITEMS, "Demasiadas operaciones vinculadas para una corrección"),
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
const correctionTargetSchema = z.object({ kind: z.enum(["movement", "transfer"]), id: uuidSchema })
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
): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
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
  conflict?: boolean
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
      if (transaction.operation_id) {
        const { data: anchor, error: anchorError } = await supabase.from("investment_movements").select("id").eq("operation_id", transaction.operation_id).order("created_at").limit(1).maybeSingle()
        if (anchorError || !anchor) return { success: false, error: "No se pudieron cargar las comisiones vinculadas a la transferencia" }
        return getInvestmentHistoryCorrectionContext(`mov-${anchor.id}`)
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

    let operationTransfer: Transaction | null = null
    if (movement.operation_id) {
      const { data: transfer, error: transferError } = await supabase.from("transactions").select("*").eq("operation_id", movement.operation_id).maybeSingle()
      if (transferError) return { success: false, error: "No se pudo cargar la transferencia vinculada" }
      operationTransfer = transfer as Transaction | null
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
    const linkedAccountIds = [...new Set([...linkedRows.map((row) => row.account_id), ...(operationTransfer ? [operationTransfer.account_id, operationTransfer.destination_account_id].filter((id): id is string => Boolean(id)) : [])])]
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
        operationTransfer,
        positions,
        contract,
        linkedMovements,
        mode: await correctionMode(
          profile, movement.created_by, linkedAccounts, positions, true,
          [...(pairedMovement ? [pairedMovement.created_by] : []), ...(operationTransfer ? [operationTransfer.created_by] : []), ...linkedRows.map((row) => row.created_by)],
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
  conflict?: boolean
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile || profile.deleted_at) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin" && profile.role !== "member") {
      return { success: false, error: "No tenés permiso para corregir este movimiento" }
    }
    if (exceedsArrayBudget(input, ["positions", "linkedMovements"], MAX_HISTORY_CORRECTION_ITEMS)) {
      return { success: false, error: `La corrección completa supera el límite de ${MAX_HISTORY_CORRECTION_ITEMS} posiciones y operaciones vinculadas. No se aplicó ningún cambio.` }
    }
    const target = correctionTargetSchema.safeParse(input)
    if (!target.success) return { success: false, error: "Movimiento inválido" }
    const contextResult = await getInvestmentHistoryCorrectionContext(`${target.data.kind === "movement" ? "mov" : "tx"}-${target.data.id}`)
    if (!contextResult.success || !contextResult.context) return { success: false, error: contextResult.error }
    const context = contextResult.context
    if (context.mode === "block") return { success: false, error: "No tenés permiso para corregir este movimiento" }

    const parsed = correctionSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data
    const supabase = await createClient()

    if (d.kind === "movement" && context.kind === "movement") {
      if (Boolean(context.operationTransfer) !== Boolean(d.transfer)) return { success: false, error: "Revisá la transferencia vinculada junto con sus comisiones" }
      if (context.operationTransfer && d.transfer) {
        const transfer = context.operationTransfer
        if (transfer.id !== d.transfer.id) return { success: false, error: "La transferencia vinculada cambió" }
        const operation = Object.entries(INVESTMENT_CATEGORY_IDS).find(([, categoryId]) => categoryId === transfer.category_id)?.[0] as "deposit" | "withdraw" | "between" | undefined
        if (!operation) return { success: false, error: "La transferencia no corresponde a una operación de cartera" }
        const { data: accounts, error } = await supabase.from("accounts").select("id, name").in("id", [transfer.account_id, transfer.destination_account_id])
        if (error) return { success: false, error: "No se pudieron cargar las cuentas vinculadas" }
        const metadata = buildInvestmentTransferMetadata({ operation, originName: accounts?.find((account) => account.id === transfer.account_id)?.name ?? "Cuenta origen",
          destinationName: accounts?.find((account) => account.id === transfer.destination_account_id)?.name ?? "Cuenta destino", currency: d.transfer.currency, amount: d.transfer.amount, userNotes: d.transfer.notes })
        d.transfer.notes = metadata.notes
        if (transfer.transaction_occurred_at) {
          const timezone = await getHouseholdTimezone()
          const occurredAt = combineDateOnlyAndTimeToISOString(d.movement.date, getTimeHHmmInTZ(new Date(transfer.transaction_occurred_at), timezone), timezone)
          if (!occurredAt) return { success: false, error: "Fecha u hora de la transferencia inválida" }
          d.transfer.occurredAt = occurredAt
        } else d.transfer.occurredAt = null
      }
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
      if (error) return getInvestmentWriteError(error)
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
    const { data: updated, error } = isOtherMemberRecord
      ? await applyAuthorizedMemberLedgerChange({
          actorId: profile.id, resource: "transaction", action: "update", recordId: d.id,
          expectedOwner: transaction.created_by, expectedUpdatedAt: d.expectedUpdatedAt, changes: updateData,
        })
      : await supabase.from("transactions").update(updateData)
          .eq("id", d.id).eq("updated_at", d.expectedUpdatedAt).select("id").maybeSingle()
    if (error) return getInvestmentWriteError(error)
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
  conflict?: boolean
  pending?: boolean
}> {
  if (!id) return { success: false, error: "Transferencia no encontrada" }
  const result = await updateTransaction(id, formData)
  if (result.success) revalidateHistoryPaths()
  return result
}

// ─── Asset mobility (swap within cartera / move across carteras) ─────────────

async function findOpenAsset(
  supabase: Awaited<ReturnType<typeof createClient>>,
  accountId: string,
  type: AssetType,
  coinId: string | null,
  ticker: string | null,
  name: string,
): Promise<Asset | null> {
  const identity = getPositionIdentity(type, name, ticker, coinId)
  if (!identity) return null
  const q = supabase
    .from("assets")
    .select("*")
    .eq("account_id", accountId)
    .eq("type", type)
    .eq("status", "open")
    .eq(identity.field, identity.value)
    .limit(1)
  const { data } = await q.maybeSingle()
  return (data as Asset) ?? null
}

/** Absolute source position state after removing a fraction. */
function reducedSourcePayload(asset: Asset, fraction: number, qtySold: number, userId: string, date: string) {
  const close = fraction >= 1 - 1e-9
  const totalQty = Number(asset.quantity ?? 0)
  return {
    id: asset.id,
    expected_position_version: asset.position_version,
    account_id: asset.account_id,
    quantity: close ? 0 : Math.max(0, totalQty - qtySold),
    cost_basis_ars: splitCostBasis(Number(asset.cost_basis_ars), close ? totalQty : qtySold, totalQty).remaining,
    cost_basis_usd: splitCostBasis(Number(asset.cost_basis_usd), close ? totalQty : qtySold, totalQty).remaining,
    status: close ? "closed" : "open",
    closed_at: close ? date : null,
    updated_by: userId,
  }
}

const swapSchema = z.object({
  extras: operationExtrasSchema.optional(),
  fromAssetId: z.guid(),
  quantityFrom: z.number().positive(),
  // Destination: new crypto or a matching ticker/type.
  toType: z.enum(["crypto", "stock", "cedear", "bond", "fci"]),
  toName: z.string().trim().min(1).max(120),
  toTicker: z.string().trim().max(30).nullable().optional(),
  toCoinId: z.string().trim().max(80).nullable().optional(),
  toCoinSymbol: z.string().trim().max(30).nullable().optional(),
  toCoinName: z.string().trim().max(120).nullable().optional(),
  quantityTo: z.number().positive(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function swapAsset(
  input: z.infer<typeof swapSchema>,
  requestId?: InvestmentRequestKey,
): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = swapSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const attempt = await prepareInvestmentRequest(requestId, "swapAsset", input)
    if (attempt.replay) { revalidateInvestmentPaths(); return attempt.replay }
    const d = parsed.data

    const supabase = await createClient()
    const { data: fromRaw } = await supabase.from("assets").select("*").eq("id", d.fromAssetId).maybeSingle()
    if (!fromRaw) return { success: false, error: "Activo de origen no encontrado" }
    const from = fromRaw as Asset
    const assetPermission = await canDirectlyMutateAsset(profile, from.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(from.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }
    if (from.status === "closed") return { success: false, error: "La posición de origen está cerrada" }

    const totalQty = Number(from.quantity ?? 0)
    if (totalQty <= 0) return { success: false, error: "La posición de origen no tiene cantidad" }
    if (d.quantityFrom > totalQty + 1e-9) return { success: false, error: "No podés intercambiar más de lo que tenés" }

    const fraction = Math.min(1, d.quantityFrom / totalQty)
    const costMovedArs = splitCostBasis(Number(from.cost_basis_ars), fraction >= 1 - 1e-9 ? totalQty : d.quantityFrom, totalQty).removed
    const costMovedUsd = splitCostBasis(Number(from.cost_basis_usd), fraction >= 1 - 1e-9 ? totalQty : d.quantityFrom, totalQty).removed

    if (d.toType === "crypto" && d.toCoinId && d.toCoinSymbol) {
      const tracked = await addCryptoToTracked(d.toCoinId, d.toCoinSymbol, d.toCoinName ?? d.toCoinSymbol)
      if (!tracked.success) return { success: false, error: tracked.error ?? "No se pudo guardar la cripto en seguimiento" }
    }

    const foundTarget = await findOpenAsset(supabase, from.account_id, d.toType, d.toCoinId ?? null, d.toTicker ?? null, d.toName)
    if (foundTarget?.id === from.id) return { success: false, error: "Elegí un activo de destino distinto al de origen" }
    const target = foundTarget && memberOwnsOrAdmin(profile, foundTarget.created_by) ? foundTarget : null
    const toPayload = target
      ? {
          id: target.id,
          expected_position_version: target.position_version,
          account_id: from.account_id,
          quantity: Number(target.quantity ?? 0) + d.quantityTo,
          cost_basis_ars: Number(target.cost_basis_ars) + costMovedArs,
          cost_basis_usd: Number(target.cost_basis_usd) + costMovedUsd,
          updated_by: profile.id,
        }
      : {
          account_id: from.account_id,
          type: d.toType,
          name: d.toName,
          ticker: d.toTicker ?? null,
          coin_id: d.toCoinId ?? null,
          quantity: d.quantityTo,
          cost_basis_ars: costMovedArs,
          cost_basis_usd: costMovedUsd,
          opened_at: d.date,
          created_by: profile.id,
          updated_by: profile.id,
        }

    const { error } = await applyInvestmentOperation(supabase, {
      kind: "swap", account_id: from.account_id, date: d.date,
      from: reducedSourcePayload(from, fraction, d.quantityFrom, profile.id, d.date),
      to: toPayload,
      movement: {
        account_id: from.account_id,
        quantity_delta: -d.quantityFrom,
        counter_quantity_delta: d.quantityTo,
        movement_date: d.date,
        notes: d.notes ?? null,
        created_by: profile.id,
      },
    }, d.extras, profile, attempt.request)
    if (error) return getInvestmentWriteError(error)
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error swapping asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el swap") }
  }
}

const moveSchema = z.object({
  extras: operationExtrasSchema.optional(),
  fromAssetId: z.guid(),
  quantity: z.number().positive(),
  toAccountId: z.guid(),
  networkFee: z.number().nonnegative().optional().default(0),
  networkFeeTerms: feeTermsSchema.optional(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
}).refine((value) => !value.networkFeeTerms || Math.round((value.networkFeeTerms.reported - value.networkFeeTerms.covered) * 1e8) / 1e8 === value.networkFee, "Revisá la comisión de red y la parte bonificada")

export async function moveAssetBetweenAccounts(
  input: z.infer<typeof moveSchema>,
  requestId?: InvestmentRequestKey,
): Promise<{ success: boolean; error?: string; conflict?: boolean }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = moveSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const attempt = await prepareInvestmentRequest(requestId, "moveAssetBetweenAccounts", input)
    if (attempt.replay) { revalidateInvestmentPaths(); return attempt.replay }
    const d = parsed.data

    const supabase = await createClient()
    const { data: fromRaw } = await supabase.from("assets").select("*").eq("id", d.fromAssetId).maybeSingle()
    if (!fromRaw) return { success: false, error: "Activo de origen no encontrado" }
    const from = fromRaw as Asset
    const assetPermission = await canDirectlyMutateAsset(profile, from.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(from.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }
    if (from.status === "closed") return { success: false, error: "La posición está cerrada" }
    if (d.toAccountId === from.account_id) return { success: false, error: "Elegí una cartera de destino distinta" }

    const { data: destAccount } = await supabase.from("accounts").select("type, created_by, is_active").eq("id", d.toAccountId).maybeSingle()
    if (!destAccount || destAccount.type !== "investment") {
      return { success: false, error: "La cuenta de destino debe ser una cartera de inversión" }
    }
    if (!memberOwnsOrAdmin(profile, destAccount.created_by as string | null)) {
      return { success: false, error: "No tenés permiso para operar la cartera de destino" }
    }
    if (destAccount.is_active === false) {
      return { success: false, error: "La cartera de destino está cerrada" }
    }

    const totalQty = Number(from.quantity ?? 0)
    if (totalQty <= 0) return { success: false, error: "La posición no tiene cantidad" }
    if (d.quantity > totalQty + 1e-9) return { success: false, error: "No podés mover más de lo que tenés" }
    if (d.networkFee >= d.quantity) {
      return { success: false, error: "La comisión de red no puede ser mayor o igual a la cantidad retirada" }
    }

    // Transfer cost basis in proportion to quantity received after network fees.
    const receivedQuantity = d.quantity - d.networkFee
    const fraction = Math.min(1, d.quantity / totalQty)
    const costMovedArs = splitCostBasis(Number(from.cost_basis_ars), fraction >= 1 - 1e-9 ? totalQty : d.quantity, totalQty).removed
    const costMovedUsd = splitCostBasis(Number(from.cost_basis_usd), fraction >= 1 - 1e-9 ? totalQty : d.quantity, totalQty).removed
    const costArrivedArs = splitCostBasis(costMovedArs, d.networkFee, d.quantity).remaining
    const costArrivedUsd = splitCostBasis(costMovedUsd, d.networkFee, d.quantity).remaining

    const feeNote = d.networkFee > 0 ? `Comisión de red: ${d.networkFee} ${from.ticker ?? ""}`.trim() : null
    const notes = [feeNote, d.notes ?? null].filter(Boolean).join(" · ") || null

    const foundTarget = await findOpenAsset(supabase, d.toAccountId, from.type, from.coin_id, from.ticker, from.name)
    const target = foundTarget && memberOwnsOrAdmin(profile, foundTarget.created_by) ? foundTarget : null
    const toPayload = target
      ? {
          id: target.id,
          expected_position_version: target.position_version,
          account_id: d.toAccountId,
          quantity: Number(target.quantity ?? 0) + receivedQuantity,
          cost_basis_ars: Number(target.cost_basis_ars) + costArrivedArs,
          cost_basis_usd: Number(target.cost_basis_usd) + costArrivedUsd,
          updated_by: profile.id,
        }
      : {
          account_id: d.toAccountId,
          type: from.type,
          name: from.name,
          ticker: from.ticker,
          coin_id: from.coin_id,
          quantity: receivedQuantity,
          cost_basis_ars: costArrivedArs,
          cost_basis_usd: costArrivedUsd,
          cedear_ratio: from.cedear_ratio,
          opened_at: d.date,
          created_by: profile.id,
          updated_by: profile.id,
        }

    const { error } = await applyInvestmentOperation(supabase, {
      kind: "move", account_id: from.account_id, date: d.date, network_fee: d.networkFee, network_fee_terms: d.networkFeeTerms,
      from: reducedSourcePayload(from, fraction, d.quantity, profile.id, d.date),
      to: toPayload,
      movement: {
        quantity_from: d.quantity,
        quantity_to: receivedQuantity,
        movement_date: d.date,
        notes,
        created_by: profile.id,
      },
    }, d.extras, profile, attempt.request)
    if (error) return getInvestmentWriteError(error)
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error moving asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al mover el activo") }
  }
}
