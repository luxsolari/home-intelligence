import "server-only"

import { z } from "zod"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { getDateOnlyInTZ, normalizeDateOnly } from "@/lib/date-utils"
import { createClient } from "@/lib/supabase/server"
import { addCryptoToTracked } from "@/features/market/actions"
import { canDirectlyMutateAsset, canMutateInvestmentAccount } from "@/features/investments/access"
import type { Asset, InvestmentOperationExtras } from "@/lib/types"
import type { MovementAmount } from "@/features/investments/rules"

export type InvestmentRequestKey = { id: string; actorId: string }
export type InvestmentRequest = { id: string; intent: { actorId: string; action: string; input: unknown } }
type InvestmentReply = { success: boolean; error?: string; data?: { id: string }; amount?: MovementAmount; canceled?: boolean }

const requestSchema = z.object({ id: z.guid(), intent: z.object({ actorId: z.guid(), action: z.string().min(1), input: z.unknown() }) })
const isValidRequest = (request: InvestmentRequest | undefined): request is InvestmentRequest =>
  requestSchema.safeParse(request).success && Object.hasOwn(request!.intent, "input")

/** Read a committed outcome before balance checks can mistake a retry for a new operation. */
export async function prepareInvestmentRequest(key: InvestmentRequestKey | undefined, action: string, input: unknown): Promise<{ request?: InvestmentRequest; replay?: InvestmentReply }> {
  if (!key || !z.object({ id: z.guid(), actorId: z.guid() }).safeParse(key).success) throw new Error("La solicitud de la operación no es válida")
  const request = { id: key.id, intent: { actorId: key.actorId, action, input } }
  const client = await createClient()
  const { data, error } = await client.rpc("get_investment_request", { p_request_id: key.id, p_intent: request.intent })
  if (error) throw new Error(error.message)
  return { request, ...(data ? { replay: data.reply as InvestmentReply } : {}) }
}

/** The receipt and the existing accounting RPC commit or roll back together. */
export async function executeInvestmentRequest(client: Awaited<ReturnType<typeof createClient>>, request: InvestmentRequest | undefined,
  command: string, args: Record<string, unknown>, reply: InvestmentReply = { success: true }): Promise<WriteResult> {
  if (!isValidRequest(request)) return { error: { message: "La solicitud de la operación no es válida" } }
  try {
    const { data, error } = await client.rpc("apply_investment_request", {
      p_request_id: request.id, p_intent: request.intent, p_command: command, p_args: args, p_reply: reply,
    })
    // Neither HTTP status nor a SQL-shaped envelope proves where an error originated.
    if (error || data?.reply?.success !== true && data?.reply?.canceled !== true) return { error: { code: "HI_UNKNOWN", message: "No pudimos confirmar el guardado. Verificá la operación pendiente antes de registrar otra." } }
    if (data?.reply?.canceled) return { error: { code: "HI_CANCELED", message: data.reply.error } }
    return { error, data: data?.result }
  } catch {
    return { error: { code: "HI_UNKNOWN", message: "No pudimos confirmar el guardado. Verificá la operación pendiente antes de registrar otra." } }
  }
}

const money = z.number().finite().nonnegative().max(999999999999.99).refine((value) => Math.round(value * 100) / 100 === value, "Usá hasta dos decimales para los importes")
const units = z.number().finite().nonnegative().refine((value) => Math.round(value * 1e8) / 1e8 === value, "Usá hasta ocho decimales para las unidades")
const date = z.string().refine((value) => normalizeDateOnly(value) === value, "Fecha inválida")

export const feeTermsSchema = z.object({
  coverage: z.enum(["paid", "free", "subsidized"]), reported: z.number().finite().nonnegative(), covered: z.number().finite().nonnegative(),
  denomination: z.string().trim().min(1).max(30), mode: z.enum(["cash", "asset", "received"]).optional(),
}).refine((terms) => terms.covered <= terms.reported && (terms.coverage !== "paid" || terms.covered === 0)
  && (terms.coverage !== "free" || terms.reported === terms.covered)
  && (terms.coverage !== "subsidized" || terms.covered > 0), "Revisá la comisión informada y la parte bonificada")

export const operationExtrasSchema = z.object({
  fees: z.array(z.object({
    mode: z.enum(["cash", "asset", "received"]), currency: z.enum(["ARS", "USD"]),
    amount: money, quantity: units, assetId: z.guid().nullable().optional(), label: z.string().trim().max(200).optional(), terms: feeTermsSchema.optional(),
  }).superRefine((fee, context) => {
    const actual = fee.mode === "cash" ? fee.amount : fee.quantity
    const factor = fee.mode === "cash" ? 100 : 1e8
    if (fee.mode === "cash" && fee.quantity !== 0 || fee.mode === "received" && fee.amount !== 0
      || fee.mode === "asset" && (fee.quantity > 0 && !fee.assetId || fee.quantity === 0 && fee.amount !== 0)) context.addIssue({ code: "custom", message: "Revisá el importe y las unidades de la comisión" })
    if (fee.terms && (Math.round(fee.terms.reported * factor) / factor !== fee.terms.reported || Math.round(fee.terms.covered * factor) / factor !== fee.terms.covered
      || Math.round((fee.terms.reported - fee.terms.covered) * factor) / factor !== actual)) context.addIssue({ code: "custom", message: "La parte a tu cargo debe coincidir con la comisión menos la bonificación" })
  })).max(5, "Podés registrar hasta cinco comisiones").optional(),
  cashback: z.object({
    accountId: z.guid(), coinId: z.string().trim().min(1).max(80), symbol: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(120),
    quantity: units.refine((value) => value > 0, "Indicá las unidades de cashback acreditadas"), currency: z.enum(["ARS", "USD"]), amount: money,
    categoryId: z.guid().nullable().optional(), date,
  }).nullable().optional(),
})

type Operation = {
  kind: "change" | "move" | "swap" | "cash" | "transfer"
  account_id: string
  date: string
  network_fee?: number
  network_fee_terms?: import("@/lib/types").InvestmentFeeTerms
  asset?: Record<string, unknown>
  from?: Record<string, unknown>
  to?: Record<string, unknown>
  movement?: Record<string, unknown> | null
  transaction?: Record<string, unknown>
}
type WriteResult = { error: { message: string; code?: string } | null; data?: unknown }

/** Compose financial writes in one database transaction; ordinary paths retain their RPC. */
export async function applyInvestmentOperation(
  client: Awaited<ReturnType<typeof createClient>>,
  operation: Operation,
  extras: InvestmentOperationExtras | undefined,
  profile: { id: string; role: string },
  request?: InvestmentRequest,
  reply?: InvestmentReply,
): Promise<WriteResult> {
  if (!isValidRequest(request)) return { error: { message: "La solicitud de la operación no es válida" } }
  if ((operation.kind !== "transfer" || extras?.fees?.length || extras?.cashback) && operation.date > getDateOnlyInTZ(new Date(), await getHouseholdTimezone())) return { error: { message: "La fecha de una operación realizada no puede ser futura" } }
  if (!extras?.fees?.length && !extras?.cashback && !(operation.kind === "move" && ((operation.network_fee ?? 0) > 0 || operation.network_fee_terms))) {
    if (operation.kind === "change") return executeInvestmentRequest(client, request, "apply_asset_change", { p_asset: operation.movement ? operation.asset : { ...operation.asset, event_date: operation.date }, p_movement: operation.movement }, reply)
    if (operation.kind === "swap") return executeInvestmentRequest(client, request, "apply_asset_swap", { p_from: operation.from, p_to: operation.to, p_movement: operation.movement }, reply)
    if (operation.kind === "move") return executeInvestmentRequest(client, request, "apply_asset_move", { p_from: operation.from, p_to: operation.to, p_move: operation.movement }, reply)
    return executeInvestmentRequest(client, request, operation.kind, { transaction: operation.transaction, movement: operation.movement }, reply)
  }
  const parsed = operationExtrasSchema.safeParse(extras ?? {})
  if (!parsed.success) return { error: { message: parsed.error.issues[0]?.message ?? "Comisiones o cashback inválidos" } }
  const input = parsed.data
  if (input.cashback && operation.movement?.type !== "expense") return { error: { message: "El cashback se registra con el gasto que lo originó" } }
  if (input.fees?.some((fee) => fee.mode === "received") && operation.kind !== "swap" && operation.movement?.type !== "buy") return { error: { message: "La comisión retenida en unidades corresponde a una compra o un swap" } }

  const positions = new Map<string, number>()
  for (const payload of [operation.asset, operation.from, operation.to]) {
    if (typeof payload?.id === "string" && typeof payload.expected_position_version === "number") positions.set(payload.id, payload.expected_position_version)
  }
  const addPosition = (asset: Asset): WriteResult | null => {
    const expected = positions.get(asset.id)
    if (expected != null && expected !== Number(asset.position_version)) return { error: { code: "40001", message: "Una posición cambió. Actualizá los saldos y revisá la operación." } }
    positions.set(asset.id, Number(asset.position_version))
    return null
  }
  const payerIds = [...new Set(input.fees?.flatMap((fee) => fee.mode === "asset" && fee.quantity > 0 && fee.assetId ? [fee.assetId] : []) ?? [])]
  if (payerIds.length) {
    const { data, error } = await client.from("assets").select("*").in("id", payerIds)
    if (error || data?.length !== payerIds.length) return { error: { message: "No se pudieron cargar los activos que pagan las comisiones" } }
    for (const row of data as Asset[]) {
      if (row.status !== "open" || row.quantity == null) return { error: { code: "40001", message: "El activo que paga una comisión cambió. Revisá el medio de pago antes de guardar." } }
      if (row.account_id !== operation.account_id) return { error: { message: "La comisión debe pagarse desde la cartera de la operación" } }
      const permission = await canDirectlyMutateAsset(profile, row.created_by)
      if (!permission.allowed) return { error: { message: permission.error ?? "Sin permiso para pagar esta comisión" } }
      const conflict = addPosition(row)
      if (conflict) return conflict
    }
  }
  let cashback: Record<string, unknown> | null = null
  if (input.cashback) {
    const reward = input.cashback
    if (reward.date > getDateOnlyInTZ(new Date(), await getHouseholdTimezone())) return { error: { message: "El cashback ya acreditado no puede tener una fecha futura" } }
    const permission = await canMutateInvestmentAccount(reward.accountId, profile)
    if (!permission.allowed) return { error: { message: permission.error ?? "Sin permiso para acreditar el cashback" } }
    const { data: candidates, error } = await client.from("assets").select("*").eq("account_id", reward.accountId).eq("type", "crypto")
      .eq("coin_id", reward.coinId).eq("status", "open").eq("created_by", profile.id).order("created_at").order("id")
    if (error) return { error: { message: "No se pudo cargar la posición del cashback" } }
    const data = (candidates as Asset[] | null)?.find((asset) => asset.id === operation.asset?.id) ?? candidates?.[0] ?? null
    let rewardAssetId: string | null = null
    if (data) {
      const asset = data as Asset
      const assetPermission = await canDirectlyMutateAsset(profile, asset.created_by)
      if (assetPermission.allowed) {
        const conflict = addPosition(asset)
        if (conflict) return conflict
        rewardAssetId = asset.id
      }
    }
    const tracked = await addCryptoToTracked(reward.coinId, reward.symbol, reward.name)
    if (!tracked.success) return { error: { message: tracked.error ?? "No se pudo guardar la cripto del cashback en seguimiento" } }
    cashback = { account_id: reward.accountId, asset_id: rewardAssetId, coin_id: reward.coinId, symbol: reward.symbol, name: reward.name,
      quantity: reward.quantity, currency: reward.currency, amount: reward.amount, category_id: reward.categoryId ?? null, date: reward.date }
  }
  return executeInvestmentRequest(client, request, "apply_investment_operation", {
    p_operation: operation,
    p_fees: input.fees?.map((fee) => ({ mode: fee.mode, amount: fee.amount, quantity: fee.quantity, currency: fee.currency, asset_id: fee.assetId ?? null, label: fee.label, terms: fee.terms })) ?? [],
    p_cashback: cashback,
    p_positions: [...positions].map(([id, expected_position_version]) => ({ id, expected_position_version })),
  }, reply)
}
