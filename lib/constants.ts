import type { AccountType } from "@/lib/types"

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

// Shortest password the app accepts when an account is created or a password
// changes. Supabase Auth enforces its own project-level minimum as well.
export const MIN_PASSWORD_LENGTH = 12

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

/** Shared by server and client account labels. */
export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash:           "Efectivo",
  bank:           "Cuenta Bancaria",
  digital_wallet: "Billetera Digital",
  credit_card:    "Tarjeta de Crédito",
  savings:        "Reserva",
  investment:     "Cartera de Inversión",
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

/** Demo UI flag; SQL in supabase/demo/ enforces credential and Storage limits. */

export interface DemoAccount {
  email: string
  password: string
  name: string
  blurb: string
}

/** Published member and viewer credentials; the admin account stays private. */
export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    email: "bruno@ejemplo.com",
    password: "demo-1234",
    name: "Bruno Ferrari",
    blurb: "Miembro: puede crear, editar y borrar sus propios registros.",
  },
  {
    email: "clara@ejemplo.com",
    password: "demo-1234",
    name: "Clara Medina",
    blurb: "Espectadora: sólo lectura, no puede modificar nada.",
  },
]

export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === "true"
}
