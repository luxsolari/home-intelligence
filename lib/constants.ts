import type { AccountType } from "@/lib/types"

// Fixed UUID for the system placeholder profile.
//
// No longer absorbs anything: deactivateUser retains the real profile row so
// created_by keeps pointing at the departed member (TD-001). The placeholder
// still owns rows orphaned BEFORE that change, whose original created_by was
// overwritten in place and cannot be recovered, so it stays — and the admin
// "mine" scope filters in features/transactions/actions.ts still include it so
// those rows remain visible.
export const DELETED_USER_PLACEHOLDER_ID = "00000000-0000-0000-0000-000000000001"

// Fixed UUID for the lazily-provisioned "Patrimonio" holder cartera. Illiquid /
// physical assets (real estate, gold, collectibles) that aren't tied to a
// platform attach here. Created on demand the first time such an asset is added.
export const PATRIMONIO_ACCOUNT_ID = "00000000-0000-0000-0000-0000000000a0"

// Global setting keys written by the first-run setup flow. SETUP_COMPLETED_KEY
// is what closes that flow: until it is set the wizard is resumable, and once
// it is, /auth/setup redirects away.
export const SETUP_COMPLETED_KEY = "setup_completed"
export const HOUSEHOLD_NAME_KEY = "household_name"
export const TIMEZONE_KEY = "user_timezone"

// Projection and alert thresholds.
export const LARGE_AMOUNT_FALLBACK = 100000
export const LARGE_AMOUNT_MIN_COUNT = 10
export const LARGE_AMOUNT_WINDOWS = [3, 6, 12] as const
export const LARGE_AMOUNT_MULTIPLIERS = [2, 3, 5] as const
export type LargeAmountWindow = (typeof LARGE_AMOUNT_WINDOWS)[number]
export type LargeAmountMultiplier = (typeof LARGE_AMOUNT_MULTIPLIERS)[number]
export interface WindowAvg { avg: number; count: number }

/** Timezones offered in the UI. Shared by first-run setup and settings so the
 *  two lists cannot drift apart. */
export const COMMON_TIMEZONES = [
  { value: "America/Argentina/Buenos_Aires", label: "Argentina (ART, UTC-3)" },
  { value: "America/Montevideo", label: "Uruguay (UYT, UTC-3)" },
  { value: "America/Sao_Paulo", label: "Brasil - São Paulo (BRT, UTC-3)" },
  { value: "America/Santiago", label: "Chile (CLT, UTC-3/-4)" },
  { value: "America/Bogota", label: "Colombia (COT, UTC-5)" },
  { value: "America/Lima", label: "Perú (PET, UTC-5)" },
  { value: "America/Mexico_City", label: "México (CST, UTC-6)" },
  { value: "America/New_York", label: "EE.UU. - Este (ET, UTC-5/-4)" },
  { value: "America/Chicago", label: "EE.UU. - Central (CT, UTC-6/-5)" },
  { value: "America/Los_Angeles", label: "EE.UU. - Pacífico (PT, UTC-8/-7)" },
  { value: "Europe/Madrid", label: "España (CET, UTC+1/+2)" },
  { value: "Europe/London", label: "Reino Unido (GMT/BST, UTC+0/+1)" },
  { value: "UTC", label: "UTC (UTC+0)" },
]

/**
 * Nombres visibles de cada tipo de cuenta.
 *
 * Vive fuera de los componentes cliente a propósito: cuando este mapa se
 * exportaba desde un módulo `"use client"`, un Server Component que lo
 * importaba recibía una referencia de cliente en lugar del objeto, la búsqueda
 * daba `undefined` y el respaldo mostraba el valor crudo de la base.
 *
 * `Record<AccountType, string>` obliga a que un tipo nuevo traiga su etiqueta.
 */
export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash:           "Efectivo",
  bank:           "Cuenta Bancaria",
  digital_wallet: "Billetera Digital",
  credit_card:    "Tarjeta de Crédito",
  savings:        "Reserva",
  investment:     "Cartera de Inversión",
  legacy:         "Legado",
}

/** Etiqueta visible de un tipo de cuenta, incluso si llega un valor inesperado. */
export function getAccountTypeLabel(type: string): string {
  return ACCOUNT_TYPE_LABELS[type as AccountType] ?? type
}

// Vercel or local runtime
export type AppEnvironment = "production" | "preview" | "development"

export function getAppEnvironment(): AppEnvironment {
  const env = process.env.VERCEL_ENV
  if (env === "production") return "production"
  if (env === "preview") return "preview"
  return "development"
}
