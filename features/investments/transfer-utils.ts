import type { TransactionType } from "@/lib/types"

type InvestmentTransferOperation = "deposit" | "withdraw" | "between"

export const INVESTMENT_CATEGORY_IDS = {
  deposit: "00000000-0000-0000-0000-000000000010",
  withdraw: "00000000-0000-0000-0000-000000000011",
  between: "00000000-0000-0000-0000-000000000012",
} as const

type InvestmentTransferMetadataInput = {
  operation: InvestmentTransferOperation
  originName: string
  destinationName: string
  currency: "ARS" | "USD"
  amount: number
  userNotes?: string | null
}

type TransactionCategoryOption = {
  id: string
  type: TransactionType
  is_system?: boolean | null
  links_to_account_type?: string | null
  links_to_destination_account_type?: string | null
}

type InvestmentAccountOption = {
  id: string
  type: string
  is_active?: boolean | null
}

function formatAmount(currency: "ARS" | "USD", amount: number) {
  return `${currency} ${Number(amount).toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function buildDescription(operation: InvestmentTransferOperation, originName: string, destinationName: string) {
  if (operation === "deposit") return `Depósito a ${destinationName} desde ${originName}`
  if (operation === "withdraw") return `Retiro de ${originName} a ${destinationName}`
  return `Transferencia entre carteras: ${originName} → ${destinationName}`
}

export function buildInvestmentTransferMetadata(input: InvestmentTransferMetadataInput) {
  const details = [
    "Creado desde Activos",
    `Origen: ${input.originName}`,
    `Destino: ${input.destinationName}`,
    `Monto: ${formatAmount(input.currency, input.amount)}`,
  ].join(" · ")

  return {
    description: buildDescription(input.operation, input.originName, input.destinationName),
    notes: input.userNotes?.trim() ? `${input.userNotes.trim()}\n\n${details}` : details,
  }
}

export function getInvestmentTransferUserNotes(notes: string | null): string {
  if (!notes) return ""
  const marker = "\n\nCreado desde Activos · "
  const markerIndex = notes.lastIndexOf(marker)
  return markerIndex >= 0 ? notes.slice(0, markerIndex) : notes.startsWith("Creado desde Activos · ") ? "" : notes
}

export function isInvestmentSystemTransactionCategory(category: {
  is_system?: boolean | null
  links_to_account_type?: string | null
  links_to_destination_account_type?: string | null
}) {
  return Boolean(
    category.is_system
    && (
      category.links_to_account_type === "investment"
      || category.links_to_destination_account_type === "investment"
    ),
  )
}

export function getUserSelectableTransactionCategories<T extends TransactionCategoryOption>(
  categories: T[],
  selectedType: TransactionType,
  currentCategoryId?: string | null,
) {
  return categories.filter((category) => {
    if (category.type !== selectedType) return false
    if (!isInvestmentSystemTransactionCategory(category)) return true
    return Boolean(currentCategoryId && category.id === currentCategoryId)
  })
}

export function getActiveInvestmentOperationAccounts<T extends InvestmentAccountOption>(accounts: T[]) {
  return accounts.filter((account) => account.type === "investment" && account.is_active)
}

export function buildInvestmentAccountDeletionPlan(accountId: string) {
  return {
    transferAccountId: accountId,
    transferDestinationAccountId: accountId,
    movementAccountId: accountId,
    assetAccountId: accountId,
    accountId,
  }
}

// ─── Cash-pool computation ───────────────────────────────────────────────────
// Shared by deriveInvestmentData() (what the UI shows as "Efectivo ARS/USD")
// and getAccountCash() (what buy/withdraw/transfer validate against) so the
// two can never diverge — a divergence there previously caused false
// "Efectivo insuficiente" rejections whenever a cartera had any card
// expense/income tied to a specific asset.

type CashMovementRow = {
  type: string
  asset_id: string | null
  amount_ars: number | null
  amount_usd: number | null
}

type CashTransferRow = {
  account_id: string | null
  destination_account_id: string | null
  amount_ars: number | null
  amount_usd_oficial: number | null
}

/**
 * Gasto/Ingreso sobre una posición puntual (tarjeta virtual) mueven esa posición
 * directamente: el valor sale hacia o llega desde un comercio/red externa, no
 * desde el efectivo de la cartera, así que no cuentan como efectivo disponible.
 * Gasto/Ingreso "en efectivo" (sin asset_id) sí son efectivo de la cartera.
 */
export function isAssetLinkedCardMovement(type: string, assetId: string | null): boolean {
  return (type === "expense" || type === "income") && assetId != null
}

/** Efectivo disponible de una cartera: movimientos internos + transferencias, excluyendo gasto/ingreso ligado a un activo. */
export function computeAccountCash(
  accountId: string,
  movements: CashMovementRow[],
  transfers: CashTransferRow[],
): { ars: number; usd: number } {
  let ars = 0
  let usd = 0
  for (const m of movements) {
    if (isAssetLinkedCardMovement(m.type, m.asset_id)) continue
    ars += Number(m.amount_ars ?? 0)
    usd += Number(m.amount_usd ?? 0)
  }
  for (const t of transfers) {
    if (t.destination_account_id === accountId) {
      ars += Number(t.amount_ars ?? 0)
      usd += Number(t.amount_usd_oficial ?? 0)
    } else if (t.account_id === accountId) {
      ars -= Number(t.amount_ars ?? 0)
      usd -= Number(t.amount_usd_oficial ?? 0)
    }
  }
  return { ars, usd }
}
