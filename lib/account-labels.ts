import type { AccountType } from "@/lib/types"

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
