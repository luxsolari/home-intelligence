import type { Asset, DualInvestment, EditMode, InvestmentMovement, Transaction } from "@/lib/types"

export type HistoryCorrectionAction = "edit" | "delete"

export interface LinkedHistoryMovement {
  movement: InvestmentMovement
  contract: DualInvestment | null
}

export type HistoryCorrectionContext =
  | {
      kind: "movement"
      movement: InvestmentMovement
      pairedMovement: InvestmentMovement | null
      positions: Asset[]
      contract: DualInvestment | null
      linkedMovements: LinkedHistoryMovement[]
      mode: EditMode
    }
  | {
      kind: "transfer"
      transaction: Transaction
      systemTransfer: boolean
      mode: EditMode
    }

export interface CorrectedPosition {
  id: string
  expectedUpdatedAt: string
  quantity: number | null
  costBasisArs: number
  costBasisUsd: number
  currentUnitPriceArs: number | null
  currentUnitPriceUsd: number | null
  statedValueArs: number | null
  statedValueUsd: number | null
  status: "open" | "closed"
}

export interface MovementCorrectionInput {
  kind: "movement"
  action: HistoryCorrectionAction
  id: string
  expectedUpdatedAt: string
  confirmedPositions: boolean
  movement: {
    amountArs: number
    amountUsd: number
    quantityDelta: number | null
    counterQuantityDelta: number | null
    costBasisRemovedArs: number | null
    costBasisRemovedUsd: number | null
    categoryId: string | null
    date: string
    notes: string | null
  }
  move: { quantityFrom: number; quantityTo: number; expectedPairedUpdatedAt: string } | null
  positions: CorrectedPosition[]
  linkedMovements: Array<{
    id: string
    expectedUpdatedAt: string
    amountArs: number
    amountUsd: number
    quantityDelta: number | null
    counterQuantityDelta: number | null
    costBasisRemovedArs: number | null
    costBasisRemovedUsd: number | null
    contractExpectedUpdatedAt: string | null
    principalCostBasisArs: number | null
    principalCostBasisUsd: number | null
    confirmed: boolean
  }>
  contract: {
    expectedUpdatedAt: string
    principalQuantity: number
    principalCostBasisArs: number
    principalCostBasisUsd: number
    settledQuantity: number | null
    settledAt: string | null
    exercised: boolean | null
    strikePrice: number
    apy: number
    notes: string | null
  } | null
}

export interface TransferCorrectionInput {
  kind: "transfer"
  action: HistoryCorrectionAction
  id: string
  expectedUpdatedAt: string
  amount: number
  currency: "ARS" | "USD"
  date: string
  notes: string | null
}

export type HistoryCorrectionInput = MovementCorrectionInput | TransferCorrectionInput
