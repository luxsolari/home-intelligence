import { formatDateOnlyCompactAR, formatDateTimeInTZ, parseDateOnly } from "@/lib/date-utils"
import type { AuditEffect, AuditEvent } from "./queries"

export type AuditReferenceKind = "accounts" | "categories" | "assets" | "profiles" | "subscriptions" | "subscription_categories"
export type AuditReferenceNames = Partial<Record<AuditReferenceKind, Record<string, string>>>

export function auditReferenceKind(resource: string, field: string): AuditReferenceKind | null {
  if (field === "id") {
    return ({
      account: "accounts", category: "categories", asset: "assets",
      profile: "profiles", subscription: "subscriptions", subscription_category: "subscription_categories",
    } as Record<string, AuditReferenceKind>)[resource] ?? null
  }
  if (field === "account_id" || field === "destination_account_id") return "accounts"
  if (field === "category_id") return "categories"
  if (["asset_id", "counter_asset_id", "source_asset_id", "settled_asset_id"].includes(field)) return "assets"
  if (["created_by", "updated_by", "user_id", "requester_id", "resolver_id"].includes(field)) return "profiles"
  return null
}

export function auditReferenceIds(effects: AuditEffect[]) {
  const ids: Record<AuditReferenceKind, Set<string>> = {
    accounts: new Set(), categories: new Set(), assets: new Set(),
    profiles: new Set(), subscriptions: new Set(), subscription_categories: new Set(),
  }
  for (const effect of effects) {
    for (const values of [effect.before_values, effect.after_values]) {
      for (const [field, value] of Object.entries(values ?? {})) {
        const kind = auditReferenceKind(effect.resource, field)
        if (kind && typeof value === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value)) {
          ids[kind].add(value)
        }
      }
    }
  }
  return ids
}

export function auditReferenceLabel(
  resource: string, field: string, value: string | number | boolean | null | undefined,
  timezone: string, names: AuditReferenceNames,
) {
  const kind = auditReferenceKind(resource, field)
  const name = kind && typeof value === "string" ? names[kind]?.[value] : null
  return name ? `${name} · ${value}` : auditValueLabel(field, value, timezone)
}

export const AUDIT_RESOURCES: Record<string, string> = {
  account: "Cuentas",
  asset: "Posiciones",
  category: "Categorías",
  dual_investment: "Inversiones duales",
  exchange_rate: "Cotizaciones manuales",
  household_clear: "Limpieza de datos",
  investment_movement: "Movimientos de inversión",
  investment_request: "Operaciones de inversión",
  invite: "Invitaciones",
  permission: "Permisos",
  profile: "Perfiles",
  setting: "Configuración del hogar",
  subscription: "Suscripciones",
  subscription_category: "Categorías de suscripciones",
  transaction: "Transacciones y proyecciones",
}

const MUTATIONS: Record<string, string> = { insert: "Creación", update: "Edición", delete: "Eliminación" }
const DECISIONS: Record<string, string> = { requested: "Solicitud", approved: "Aprobación", rejected: "Rechazo" }
const AUTH_OUTCOMES: Record<string, string> = {
  pending: "Pendiente de confirmación",
  requested: "Solicitado",
  confirmed: "Confirmado",
  rejected: "Rechazado",
  unknown: "Resultado sin confirmar",
  closed_unconfirmed: "Cerrado sin confirmación",
}

const SPECIAL_ACTIONS: Record<string, string> = {
  "profile.role.change": "Cambio de rol",
  "profile.deactivate": "Desactivación de perfil",
  "projection.confirm": "Confirmación de proyección",
  "projection.schedule": "Programación como proyección",
  "invite.regenerate": "Regeneración de invitación",
  "invite.revoke": "Revocación de invitación",
  "invite.claimed": "Inicio de registro con invitación",
  "invite.claim_released": "Liberación de invitación",
  "invite.redeem": "Registro con invitación",
  "invite.redemption.unknown": "Registro con invitación sin confirmar",
  "household.clear.requested": "Inicio de limpieza de datos",
  "investment.apply_asset_change": "Operación sobre una posición",
  "investment.apply_asset_swap": "Intercambio de activos",
  "investment.apply_asset_move": "Movimiento entre carteras",
  "investment.apply_investment_operation": "Operación de inversión con ajustes",
  "investment.apply_dual_investment_open": "Apertura de inversión dual",
  "investment.apply_dual_investment_settle": "Liquidación de inversión dual",
  "investment.apply_dual_investment_cancel": "Cancelación de inversión dual",
  "investment.cash": "Movimiento de efectivo en cartera",
  "investment.transfer": "Transferencia con cartera",
  "investment.valuation": "Actualización de valuación",
  "investment.create_cartera": "Creación de cartera",
  "investment.account.delete": "Eliminación de cartera",
  "investment.asset.delete": "Eliminación de posición",
  "investment.dual.delete": "Eliminación de inversión dual",
  "investment.movement.correct": "Corrección de historial de inversión",
}

export function auditActionLabel(action: string) {
  if (Object.hasOwn(SPECIAL_ACTIONS, action)) return SPECIAL_ACTIONS[action]
  const [area, operation, result] = action.split(".")
  if (area === "profile" && (operation === "ban" || operation === "password_reset")) {
    const label = operation === "ban" ? "Bloqueo de inicio de sesión" : "Restablecimiento de contraseña"
    return `${label} · ${AUTH_OUTCOMES[result] ?? "Cambio registrado"}`
  }
  if (area === "household" && operation === "clear") return `Limpieza · ${AUDIT_RESOURCES[result] ?? "Datos del hogar"}`
  if (area === "transaction" && operation === "opening") return `Conciliación inicial · ${MUTATIONS[result] ?? "Cambio"}`
  if (Object.hasOwn(DECISIONS, result)) {
    return `${DECISIONS[result]} de ${operation === "delete" ? "eliminación" : "edición"} · ${AUDIT_RESOURCES[area] ?? "Registro"}`
  }
  const verb = MUTATIONS[result] ?? MUTATIONS[operation]
  const label = area === "projection" ? "Proyecciones" : AUDIT_RESOURCES[area]
  return verb && label ? `${label} · ${verb}` : "Cambio registrado"
}

export const AUDIT_ACTIONS = [
  ...Object.keys(SPECIAL_ACTIONS),
  ...["account", "asset", "category", "dual_investment", "investment_movement", "invite", "permission",
    "profile", "projection", "setting", "subscription", "subscription_category", "transaction",
    "transaction.opening", "exchange_rate.manual"]
    .flatMap((resource) => Object.keys(MUTATIONS).map((operation) => `${resource}.${operation}`)),
  ...["subscription", "transaction", "account", "category", "asset", "dual_investment", "investment_movement"]
    .flatMap((resource) => ["edit", "delete"].flatMap((operation) =>
      Object.keys(DECISIONS).map((decision) => `${resource}.${operation}.${decision}`))),
  ...["ban", "password_reset"].flatMap((kind) =>
    Object.keys(AUTH_OUTCOMES).filter((outcome) => outcome !== "pending").map((outcome) => `profile.${kind}.${outcome}`)),
  ...["account", "transaction", "exchange_rate", "subscription"].map((resource) => `household.clear.${resource}`),
].sort((left, right) => auditActionLabel(left).localeCompare(auditActionLabel(right), "es-AR"))

export function auditActorLabel(event: AuditEvent) {
  if (event.actor_name) return event.actor_name
  if (event.actor_id) return "Miembro sin nombre disponible"
  return event.actor_kind === "system" ? "Sistema" : "Sin atribución"
}

export function auditOutcomeLabel(event: AuditEvent) {
  return event.auth_outcome ? AUTH_OUTCOMES[event.auth_outcome] : null
}

const FIELD_LABELS: Record<string, string> = {
  account_id: "Cuenta de origen",
  amount_ars: "Importe en ARS",
  amount_usd: "Importe en USD",
  amount_usd_oficial: "Importe en USD Oficial",
  amount_usd_crypto: "Importe en USD Cripto",
  cost_ars: "Costo en ARS",
  cost_usd: "Costo en USD",
  deleted_count: "Registros eliminados",
  description: "Descripción",
  destination_account_id: "Cuenta de destino",
  edit_mode: "Permiso para registros propios",
  initial_balance: "Saldo inicial",
  initial_balance_date: "Fecha del saldo inicial",
  is_projected: "Proyección",
  notes: "Notas",
  others_admin_edit_mode: "Permiso para registros de administradores",
  others_member_edit_mode: "Permiso para registros de otros miembros",
  role: "Rol",
  status: "Estado",
  transaction_date: "Fecha de la transacción",
}

const ENUM_LABELS: Record<string, Record<string, string>> = {
  role: { admin: "Administrador", member: "Miembro", viewer: "Espectador" },
  edit_mode: { allow: "Permitido", request: "Con solicitud", block: "Bloqueado" },
}

export function auditFieldLabel(field: string) {
  return Object.hasOwn(FIELD_LABELS, field) ? FIELD_LABELS[field] : field
}

export function auditValueLabel(field: string, value: string | number | boolean | null | undefined, timezone: string) {
  if (value === undefined) return "—"
  if (value === null) return "Sin valor"
  if (typeof value === "boolean") return value ? "Sí" : "No"
  if (typeof value === "number") return String(value)
  const options = ENUM_LABELS[field.endsWith("_edit_mode") ? "edit_mode" : field]
  if (options && Object.hasOwn(options, value)) return options[value]
  if (parseDateOnly(value)) return formatDateOnlyCompactAR(value, { includeYear: true })
  if (field.endsWith("_at") && value.includes("T")) return formatDateTimeInTZ(value, timezone)
  return value
}
