import type { TransactionType } from "./types"

type InvestmentTransferOperation = "deposit" | "withdraw" | "between"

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

export function getUserSelectableTransactionCategories<T extends TransactionCategoryOption>(
  categories: T[],
  selectedType: TransactionType,
  currentCategoryId?: string | null,
) {
  return categories.filter((category) => {
    if (category.type !== selectedType) return false
    if (!category.is_system) return true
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
