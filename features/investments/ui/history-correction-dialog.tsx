"use client"

import { useEffect, useId, useState } from "react"
import { AmountInput } from "@/components/financial/money-inputs"
import { Button, Input, Label, Textarea } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "@/lib/toast"
import {
  correctInvestmentHistory,
  editOrdinaryInvestmentTransfer,
  getInvestmentHistoryCorrectionContext,
} from "@/features/investments/actions/movements"
import { TransactionForm } from "@/features/transactions/ui/transaction-form"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import {
  getInvestmentTransferUserNotes,
  investmentOperationDeletionDefaults,
  type HistoryCorrectionAction,
  type HistoryCorrectionContext,
  type HistoryCorrectionInput,
  type CorrectedPosition,
  type LinkedHistoryMovement,
} from "@/features/investments/rules"
import type { Account, Category, InvestmentFeeTerms, InvestmentMovement, InvestmentHistoryEntry } from "@/lib/types"

type EditablePosition = {
  id: string
  name: string
  expectedUpdatedAt: string
  quantity: string
  costBasisArs: string
  costBasisUsd: string
  currentUnitPriceArs: string
  currentUnitPriceUsd: string
  statedValueArs: string
  statedValueUsd: string
  status: "open" | "closed"
  requiresQuantity?: boolean
}

type EditableLinkedMovement = {
  id: string
  expectedUpdatedAt: string
  amountArs: string
  amountUsd: string
  quantityDelta: string
  counterQuantityDelta: string
  costBasisRemovedArs: string
  costBasisRemovedUsd: string
  contractExpectedUpdatedAt: string | null
  principalCostBasisArs: string
  principalCostBasisUsd: string
  confirmed: boolean
  feeSettings?: FeeEditSettings
}

type FeeEditSettings = { coverage: InvestmentFeeTerms["coverage"]; covered: string; denomination: string }
type FeeEditValues = { amountArs: string; amountUsd: string; quantityDelta: string; costBasisRemovedArs: string; costBasisRemovedUsd: string }
const initialFeeSettings = (movement: InvestmentMovement): FeeEditSettings => ({ coverage: movement.fee_terms?.coverage ?? "paid", covered: String(movement.fee_terms?.covered ?? 0), denomination: movement.fee_terms?.denomination ?? (movement.asset_id ? "unidades" : "USD") })
function editedFeeTerms(movement: InvestmentMovement, value: FeeEditValues, settings: FeeEditSettings): InvestmentFeeTerms {
  const mode = movement.fee_terms?.mode ?? (movement.asset_id ? "asset" : "cash")
  const actual = mode === "cash" ? Math.abs(Number(value.amountArs) || 0) + Math.abs(Number(value.amountUsd) || 0) : Math.abs(Number(value.quantityDelta) || 0)
  const covered = Number(settings.covered) || 0
  const denomination = mode === "cash" ? Number(value.amountArs) ? "ARS" : Number(value.amountUsd) ? "USD" : settings.denomination : settings.denomination
  const factor = mode === "cash" ? 100 : 1e8
  return { coverage: settings.coverage, covered, reported: Math.round((actual + covered) * factor) / factor, denomination, mode }
}
function validEditedFee(movement: InvestmentMovement, value: FeeEditValues, settings: FeeEditSettings) {
  const terms = editedFeeTerms(movement, value, settings)
  const actual = terms.reported - terms.covered
  return Number.isFinite(terms.covered) && terms.covered >= 0 && (settings.coverage !== "subsidized" || terms.covered > 0)
    && (settings.coverage !== "paid" || terms.covered === 0) && (settings.coverage !== "free" || actual === 0)
}
function FeeCoverageFields({ movement, value, settings, onChange }: { movement: InvestmentMovement; value: FeeEditValues; settings: FeeEditSettings; onChange: (change: Partial<FeeEditValues> & { feeSettings: FeeEditSettings }) => void }) {
  const id = useId()
  const terms = editedFeeTerms(movement, value, settings)
  return <div className="space-y-2 border p-3">
    <Label htmlFor={`${id}-coverage`}>Cobro de la comisión</Label><Select value={settings.coverage} onValueChange={(coverage) => onChange({ feeSettings: { ...settings, coverage: coverage as InvestmentFeeTerms["coverage"], covered: coverage === "subsidized" ? settings.covered : "0" }, ...(coverage === "free" ? { amountArs: "0", amountUsd: "0", quantityDelta: movement.asset_id ? "0" : "", costBasisRemovedArs: "0", costBasisRemovedUsd: "0" } : {}) })}><SelectTrigger id={`${id}-coverage`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="paid">A tu cargo</SelectItem><SelectItem value="subsidized">Bonificada o subsidiada</SelectItem><SelectItem value="free">Sin cargo</SelectItem></SelectContent></Select>
    {terms.mode === "cash" && <><Label htmlFor={`${id}-currency`}>Moneda de la comisión</Label><Select value={terms.denomination === "ARS" ? "ARS" : "USD"} onValueChange={(denomination) => { const actual = Math.abs(Number(value.amountArs) || 0) + Math.abs(Number(value.amountUsd) || 0); onChange({ feeSettings: { ...settings, denomination }, amountArs: denomination === "ARS" ? String(-actual) : "0", amountUsd: denomination === "USD" ? String(-actual) : "0" }) }}><SelectTrigger id={`${id}-currency`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ARS">ARS</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent></Select></>}
    {settings.coverage === "subsidized" && <><Label htmlFor={`${id}-covered`}>Parte cubierta por la plataforma ({terms.denomination})</Label><AmountInput id={`${id}-covered`} value={settings.covered} onChange={(event) => onChange({ feeSettings: { ...settings, covered: event.target.value } })} required /></>}
    <p className="privacy-sensitive text-xs">Comisión informada: {terms.reported.toLocaleString("es-AR", { maximumFractionDigits: 8 })} {terms.denomination} · A tu cargo: {(terms.reported - terms.covered).toLocaleString("es-AR", { maximumFractionDigits: 8 })}.</p>
    <p className="text-xs text-muted-foreground">El total informado se calcula con el cargo efectivo de arriba más la parte cubierta. Revisá también los saldos y costos finales.</p>
    {!validEditedFee(movement, value, settings) && <p className="text-xs text-destructive">Revisá el cargo efectivo y la parte bonificada.</p>}
  </div>
}

const LINKED_LABELS: Record<string, string> = {
  fee: "Comisión", buy: "Compra", sell: "Venta", expense: "Gasto", income: "Ingreso",
  swap: "Swap", move: "Movimiento entre carteras", dual_lock: "Bloqueo dual",
  dual_settle: "Liquidación dual", opening: "Efectivo inicial", conversion: "Conversión",
}

function nullableText(value: number | null) {
  return value == null ? "" : String(value)
}

function parseOptionalNumber(value: string) {
  return value.trim() === "" ? null : Number(value)
}

function editablePosition(context: Extract<HistoryCorrectionContext, { kind: "movement" }>, index: number, action: HistoryCorrectionAction): EditablePosition {
  const position = context.positions[index]
  const { movement, pairedMovement, contract } = context
  let quantity = position.quantity == null ? null : Number(position.quantity)
  let costArs = Number(position.cost_basis_ars)
  let costUsd = Number(position.cost_basis_usd)
  if (action === "delete") {
    const cancelledLock = movement.type === "dual_lock" && contract?.status === "cancelled"
    const quantityDelta = cancelledLock ? 0 : movement.asset_id === position.id
      ? Number(movement.quantity_delta ?? 0)
      : movement.type === "swap" && movement.counter_asset_id === position.id
        ? Number(movement.counter_quantity_delta ?? 0)
        : pairedMovement?.asset_id === position.id
          ? Number(pairedMovement.quantity_delta ?? 0)
          : 0
    if (quantity !== null) quantity -= quantityDelta
    if (movement.asset_id === position.id) {
      if (movement.type === "buy") {
        costArs += Number(movement.amount_ars)
        costUsd += Number(movement.amount_usd)
      } else if (movement.type === "sell" || movement.type === "expense") {
        costArs += Number(movement.cost_basis_removed_ars ?? 0)
        costUsd += Number(movement.cost_basis_removed_usd ?? 0)
      } else if (movement.type === "dual_lock" && !cancelledLock) {
        costArs += Number(contract?.principal_cost_basis_ars ?? 0)
        costUsd += Number(contract?.principal_cost_basis_usd ?? 0)
      } else if (movement.type === "dual_settle") {
        costArs -= Number(contract?.principal_cost_basis_ars ?? 0)
        costUsd -= Number(contract?.principal_cost_basis_usd ?? 0)
      }
    }
  }
  return {
    id: position.id,
    name: position.name,
    expectedUpdatedAt: position.updated_at,
    quantity: nullableText(quantity),
    costBasisArs: String(costArs),
    costBasisUsd: String(costUsd),
    currentUnitPriceArs: nullableText(position.current_unit_price_ars),
    currentUnitPriceUsd: nullableText(position.current_unit_price_usd),
    statedValueArs: nullableText(position.stated_value_ars),
    statedValueUsd: nullableText(position.stated_value_usd),
    status: action === "delete" && quantity != null ? quantity > 0 ? "open" : "closed" : position.status,
  }
}

function moveQuantity(context: HistoryCorrectionContext, direction: "from" | "to") {
  if (context.kind !== "movement") return "0"
  const rows = [context.movement, context.pairedMovement]
  const row = rows.find((candidate) => candidate && (direction === "from"
    ? Number(candidate.quantity_delta) < 0
    : Number(candidate.quantity_delta) > 0))
  return String(Math.abs(Number(row?.quantity_delta ?? 0)))
}

function PositionFields({
  position,
  showPrices,
  onChange,
}: {
  position: EditablePosition
  showPrices: boolean
  onChange: (change: Partial<EditablePosition>) => void
}) {
  const id = useId()
  return (
    <div role="group" aria-label={`Posición final de ${position.name}`} className="space-y-3 border p-3">
      <p className="privacy-sensitive text-sm font-medium">{position.name}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={`${id}-quantity`}>{"Cantidad actual corregida"}</Label>
          <Input id={`${id}-quantity`} type="number" step="0.00000001" min="0" value={position.quantity} onChange={(event) => onChange({ quantity: event.target.value })} required={position.requiresQuantity} placeholder={position.requiresQuantity ? "Completá la cantidad final" : "Sin cantidad"} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${id}-cost-ars`}>{"Costo base ARS corregido"}</Label>
          <Input id={`${id}-cost-ars`} type="number" step="0.01" min="0" value={position.costBasisArs} onChange={(event) => onChange({ costBasisArs: event.target.value })} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${id}-cost-usd`}>{"Costo base USD corregido"}</Label>
          <Input id={`${id}-cost-usd`} type="number" step="0.01" min="0" value={position.costBasisUsd} onChange={(event) => onChange({ costBasisUsd: event.target.value })} required />
        </div>
      </div>
      {showPrices && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label>Precio unitario ARS actual</Label><Input type="number" step="0.00000001" min="0" value={position.currentUnitPriceArs} onChange={(event) => onChange({ currentUnitPriceArs: event.target.value })} /></div>
          <div className="space-y-1"><Label>Precio unitario USD actual</Label><Input type="number" step="0.00000001" min="0" value={position.currentUnitPriceUsd} onChange={(event) => onChange({ currentUnitPriceUsd: event.target.value })} /></div>
          <div className="space-y-1"><Label>Valor declarado ARS actual</Label><Input type="number" step="0.01" min="0" value={position.statedValueArs} onChange={(event) => onChange({ statedValueArs: event.target.value })} /></div>
          <div className="space-y-1"><Label>Valor declarado USD actual</Label><Input type="number" step="0.01" min="0" value={position.statedValueUsd} onChange={(event) => onChange({ statedValueUsd: event.target.value })} /></div>
        </div>
      )}
      <div className="space-y-1">
        <Label>Estado final de la posición</Label>
        <Select value={position.status} onValueChange={(value) => onChange({ status: value as "open" | "closed" })}>
          <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="open">Abierta</SelectItem><SelectItem value="closed">Cerrada</SelectItem></SelectContent>
        </Select>
      </div>
    </div>
  )
}

function LinkedMovementFields({
  linked,
  value,
  accountName,
  assetName,
  onChange,
}: {
  linked: LinkedHistoryMovement
  value: EditableLinkedMovement
  accountName: string
  assetName: string | null
  onChange: (change: Partial<EditableLinkedMovement>) => void
}) {
  const { movement } = linked
  const affectsCash = ["buy", "sell", "expense", "income"].includes(movement.type)
  return (
    <details className="border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        {LINKED_LABELS[movement.type] ?? movement.type} · <span className="privacy-sensitive">{accountName}{assetName ? ` · ${assetName}` : ""}</span> · {formatDateOnlyCompactAR(movement.movement_date)}
        {value.confirmed ? " · Revisado" : " · Pendiente de revisar"}
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs text-muted-foreground">Corregí los importes vinculados a la operación anterior o dejalos tal como están si siguen siendo válidos.</p>
        {affectsCash && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Cambio de efectivo ARS</Label><Input type="number" step="0.01" value={value.amountArs} onChange={(event) => onChange({ amountArs: event.target.value, confirmed: false })} required /></div>
            <div className="space-y-1"><Label>Cambio de efectivo USD</Label><Input type="number" step="0.01" value={value.amountUsd} onChange={(event) => onChange({ amountUsd: event.target.value, confirmed: false })} required /></div>
          </div>
        )}
        {movement.quantity_delta != null && (
          <div className="space-y-1"><Label>Cambio de cantidad</Label><Input type="number" step="0.00000001" value={value.quantityDelta} onChange={(event) => onChange({ quantityDelta: event.target.value, confirmed: false })} required /></div>
        )}
        {movement.type === "swap" && (
          <div className="space-y-1"><Label>Cantidad recibida</Label><Input type="number" step="0.00000001" min="0.00000001" value={value.counterQuantityDelta} onChange={(event) => onChange({ counterQuantityDelta: event.target.value, confirmed: false })} required /></div>
        )}
        {(movement.type === "sell" || movement.type === "expense") && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Costo retirado ARS</Label><Input type="number" step="0.01" min="0" value={value.costBasisRemovedArs} onChange={(event) => onChange({ costBasisRemovedArs: event.target.value, confirmed: false })} /></div>
            <div className="space-y-1"><Label>Costo retirado USD</Label><Input type="number" step="0.01" min="0" value={value.costBasisRemovedUsd} onChange={(event) => onChange({ costBasisRemovedUsd: event.target.value, confirmed: false })} /></div>
          </div>
        )}
        {movement.type === "dual_lock" && linked.contract && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Costo del principal ARS</Label><Input type="number" step="0.01" min="0" value={value.principalCostBasisArs} onChange={(event) => onChange({ principalCostBasisArs: event.target.value, confirmed: false })} required /></div>
            <div className="space-y-1"><Label>Costo del principal USD</Label><Input type="number" step="0.01" min="0" value={value.principalCostBasisUsd} onChange={(event) => onChange({ principalCostBasisUsd: event.target.value, confirmed: false })} required /></div>
          </div>
        )}
        {movement.type === "fee" && <FeeCoverageFields movement={movement} value={value} settings={value.feeSettings ?? initialFeeSettings(movement)} onChange={(change) => onChange({ ...change, confirmed: false })} />}
        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" checked={value.confirmed} onChange={(event) => onChange({ confirmed: event.target.checked })} className="mt-0.5" />
          Revisé este movimiento vinculado y sus importes corregidos.
        </label>
      </div>
    </details>
  )
}

function CorrectionEditor({
  context,
  action,
  categories,
  accounts,
  onDone,
}: {
  context: HistoryCorrectionContext
  action: HistoryCorrectionAction
  categories: Category[]
  accounts: Account[]
  onDone: () => void
}) {
  const isMovement = context.kind === "movement"
  const movement = isMovement ? context.movement : null
  const transaction = context.kind === "transfer" ? context.transaction : context.operationTransfer ?? null
  const [busy, setBusy] = useState(false)
  const [reconciled, setReconciled] = useState(false)
  const [date, setDate] = useState(movement?.movement_date ?? transaction?.transaction_date ?? "")
  const [notes, setNotes] = useState(movement?.notes ?? getInvestmentTransferUserNotes(transaction?.notes ?? null))
  const [amountArs, setAmountArs] = useState(String(Number(movement?.amount_ars ?? 0)))
  const [amountUsd, setAmountUsd] = useState(String(Number(movement?.amount_usd ?? 0)))
  const [quantityDelta, setQuantityDelta] = useState(nullableText(movement?.quantity_delta ?? null))
  const [counterQuantityDelta, setCounterQuantityDelta] = useState(nullableText(movement?.counter_quantity_delta ?? null))
  const [costBasisRemovedArs, setCostBasisRemovedArs] = useState(nullableText(movement?.cost_basis_removed_ars ?? null))
  const [costBasisRemovedUsd, setCostBasisRemovedUsd] = useState(nullableText(movement?.cost_basis_removed_usd ?? null))
  const [feeSettings, setFeeSettings] = useState<FeeEditSettings>(() => movement ? initialFeeSettings(movement) : { coverage: "paid", covered: "0", denomination: "USD" })
  const [categoryId, setCategoryId] = useState(movement?.category_id ?? "")
  const [moveFrom, setMoveFrom] = useState(moveQuantity(context, "from"))
  const [moveTo, setMoveTo] = useState(moveQuantity(context, "to"))
  const compoundDeletion = action === "delete" && isMovement && Boolean(context.movement.operation_id)
  const inverseDefaults = compoundDeletion ? investmentOperationDeletionDefaults(context) : null
  const manualDeletion = compoundDeletion && inverseDefaults === null
  const [positions, setPositions] = useState<EditablePosition[]>(() => isMovement ? context.positions.map((position, index) => {
    if (!compoundDeletion) return editablePosition(context, index, context.linkedMovements.length > 0 ? "edit" : action)
    const inverse = inverseDefaults?.find((value) => value.id === position.id)
    return { ...editablePosition(context, index, "edit"), quantity: inverse ? nullableText(inverse.quantity) : "",
      costBasisArs: inverse ? String(inverse.costBasisArs) : "", costBasisUsd: inverse ? String(inverse.costBasisUsd) : "",
      status: inverse?.status ?? position.status, requiresQuantity: !inverse && position.quantity != null }
  }) : [])
  const [later, setLater] = useState<EditableLinkedMovement[]>(isMovement ? context.linkedMovements.map(({ movement: row, contract: linkedContract }) => ({
    id: row.id,
    expectedUpdatedAt: row.updated_at,
    amountArs: String(Number(row.amount_ars)),
    amountUsd: String(Number(row.amount_usd)),
    quantityDelta: nullableText(row.quantity_delta),
    counterQuantityDelta: nullableText(row.counter_quantity_delta),
    costBasisRemovedArs: nullableText(row.cost_basis_removed_ars),
    costBasisRemovedUsd: nullableText(row.cost_basis_removed_usd),
    contractExpectedUpdatedAt: linkedContract?.updated_at ?? null,
    principalCostBasisArs: linkedContract ? String(Number(linkedContract.principal_cost_basis_ars)) : "",
    principalCostBasisUsd: linkedContract ? String(Number(linkedContract.principal_cost_basis_usd)) : "",
    confirmed: false,
    feeSettings: row.type === "fee" ? initialFeeSettings(row) : undefined,
  })) : [])
  const [principalCostBasisArs, setPrincipalCostBasisArs] = useState(String(context.kind === "movement" ? context.contract?.principal_cost_basis_ars ?? 0 : 0))
  const [principalCostBasisUsd, setPrincipalCostBasisUsd] = useState(String(context.kind === "movement" ? context.contract?.principal_cost_basis_usd ?? 0 : 0))
  const [strikePrice, setStrikePrice] = useState(String(context.kind === "movement" ? context.contract?.strike_price ?? 0 : 0))
  const [apy, setApy] = useState(String(context.kind === "movement" ? context.contract?.apy ?? 0 : 0))
  const [exercised, setExercised] = useState(context.kind === "movement" ? context.contract?.exercised ?? false : false)
  const [transferAmount, setTransferAmount] = useState(String(Math.abs(Number(transaction?.amount_ars || transaction?.amount_usd_oficial || 0))))
  const [transferNotes, setTransferNotes] = useState(getInvestmentTransferUserNotes(transaction?.notes ?? null))
  const [transferCurrency, setTransferCurrency] = useState<"ARS" | "USD">(Number(transaction?.amount_usd_oficial ?? 0) !== 0 ? "USD" : "ARS")

  const linked = positions.length > 0
  const isDual = movement?.type === "dual_lock" || movement?.type === "dual_settle"
  const deleteDependency = action === "delete" && context.kind === "movement" && context.contract
    ? context.movement.type === "dual_lock" && context.contract.status === "settled"
      ? "Eliminá primero la liquidación de este contrato desde su fila del historial. Después podés eliminar el bloqueo."
      : context.movement.type === "dual_settle" && context.linkedMovements.some((item) =>
          item.contract?.rolled_from_id === context.contract?.id,
        )
        ? "Eliminá primero el ciclo dual posterior y después esta liquidación."
        : null
    : null
  const feeValues = { amountArs, amountUsd, quantityDelta, costBasisRemovedArs, costBasisRemovedUsd }
  const mainFeeValid = movement?.type !== "fee" || validEditedFee(movement, feeValues, feeSettings)
  const linkedFeesValid = context.kind !== "movement" || context.linkedMovements.every((linked, index) => linked.movement.type !== "fee" || validEditedFee(linked.movement, later[index], later[index].feeSettings ?? initialFeeSettings(linked.movement)))
  const canSubmit = context.mode !== "block" && !deleteDependency && mainFeeValid && linkedFeesValid && later.every((row) => row.confirmed) && (!manualDeletion || positions.every((position) => position.costBasisArs.trim() && position.costBasisUsd.trim() && (context.kind !== "movement" || context.positions.find((value) => value.id === position.id)?.quantity == null || position.quantity.trim())))

  function updatePosition(index: number, change: Partial<EditablePosition>) {
    setPositions((previous) => previous.map((position, at) => at === index ? { ...position, ...change } : position))
  }

  function updateLater(index: number, change: Partial<EditableLinkedMovement>) {
    setLater((previous) => previous.map((row, at) => at === index ? { ...row, ...change } : row))
  }

  function correctedPositions(): CorrectedPosition[] {
    return positions.map((position) => ({
      id: position.id,
      expectedUpdatedAt: position.expectedUpdatedAt,
      quantity: parseOptionalNumber(position.quantity),
      costBasisArs: Number(position.costBasisArs),
      costBasisUsd: Number(position.costBasisUsd),
      currentUnitPriceArs: parseOptionalNumber(position.currentUnitPriceArs),
      currentUnitPriceUsd: parseOptionalNumber(position.currentUnitPriceUsd),
      statedValueArs: parseOptionalNumber(position.statedValueArs),
      statedValueUsd: parseOptionalNumber(position.statedValueUsd),
      status: position.status,
    }))
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit) return
    let input: HistoryCorrectionInput
    if (context.kind === "movement") {
      input = {
        kind: "movement",
        action,
        id: context.movement.id,
        expectedUpdatedAt: context.movement.updated_at,
        confirmedPositions: reconciled,
        transfer: context.operationTransfer ? { id: context.operationTransfer.id, expectedUpdatedAt: context.operationTransfer.updated_at, amount: Number(transferAmount), currency: transferCurrency, notes: transferNotes.trim() || null } : undefined,
        movement: {
          amountArs: Number(amountArs),
          amountUsd: Number(amountUsd),
          quantityDelta: parseOptionalNumber(quantityDelta),
          counterQuantityDelta: parseOptionalNumber(counterQuantityDelta),
          costBasisRemovedArs: parseOptionalNumber(costBasisRemovedArs),
          costBasisRemovedUsd: parseOptionalNumber(costBasisRemovedUsd),
          categoryId: categoryId || null,
          feeTerms: context.movement.type === "fee" ? editedFeeTerms(context.movement, feeValues, feeSettings) : undefined,
          date,
          notes: notes.trim() || null,
        },
        move: context.movement.type === "move" && context.pairedMovement ? {
          quantityFrom: Number(moveFrom),
          quantityTo: Number(moveTo),
          expectedPairedUpdatedAt: context.pairedMovement.updated_at,
        } : null,
        positions: correctedPositions(),
        linkedMovements: later.map((row, index) => ({
          id: row.id,
          expectedUpdatedAt: row.expectedUpdatedAt,
          amountArs: Number(row.amountArs),
          amountUsd: Number(row.amountUsd),
          quantityDelta: parseOptionalNumber(row.quantityDelta),
          counterQuantityDelta: parseOptionalNumber(row.counterQuantityDelta),
          costBasisRemovedArs: parseOptionalNumber(row.costBasisRemovedArs),
          costBasisRemovedUsd: parseOptionalNumber(row.costBasisRemovedUsd),
          contractExpectedUpdatedAt: row.contractExpectedUpdatedAt,
          principalCostBasisArs: parseOptionalNumber(row.principalCostBasisArs),
          principalCostBasisUsd: parseOptionalNumber(row.principalCostBasisUsd),
          confirmed: true,
          feeTerms: context.linkedMovements[index].movement.type === "fee" ? editedFeeTerms(context.linkedMovements[index].movement, row, row.feeSettings ?? initialFeeSettings(context.linkedMovements[index].movement)) : undefined,
        })),
        contract: context.contract ? {
          expectedUpdatedAt: context.contract.updated_at,
          principalQuantity: context.movement.type === "dual_lock" ? Math.abs(Number(quantityDelta)) : Number(context.contract.principal_quantity),
          principalCostBasisArs: Number(principalCostBasisArs),
          principalCostBasisUsd: Number(principalCostBasisUsd),
          settledQuantity: context.movement.type === "dual_settle" ? Number(quantityDelta) : context.contract.settled_quantity,
          settledAt: context.movement.type === "dual_settle" ? date : context.contract.settled_at,
          exercised,
          strikePrice: Number(strikePrice),
          apy: Number(apy),
          notes: notes.trim() || null,
        } : null,
      }
    } else {
      input = {
        kind: "transfer",
        action,
        id: context.transaction.id,
        expectedUpdatedAt: context.transaction.updated_at,
        amount: Number(transferAmount),
        currency: transferCurrency,
        date,
        notes: notes.trim() || null,
      }
    }
    setBusy(true)
    try {
      const result = await correctInvestmentHistory(input)
      if (!result.success) {
        toast({ title: "No se pudo corregir", description: result.error, variant: "destructive" })
        return
      }
      toast({ title: result.pending ? "Solicitud enviada" : action === "delete" ? "Operación eliminada" : "Operación actualizada" })
      onDone()
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="min-w-0 space-y-4">
      {context.mode === "block" && <p className="text-sm text-destructive">No tenés permiso para corregir esta operación.</p>}
      {compoundDeletion && <p className="border p-3 text-xs">{manualDeletion ? "Hay actividad posterior o faltan valores históricos para reconstruir la posición. Completá las cantidades y costos finales antes de confirmar; no usamos los saldos actuales como valores predeterminados." : "Se calcularon las cantidades y costos previos a la operación completa, incluidas sus comisiones y su cashback. Revisalos antes de confirmar."}</p>}
      {deleteDependency && <p className="border border-destructive p-3 text-sm text-destructive">{deleteDependency}</p>}
      {action === "delete" && (
        <p className="border border-destructive p-3 text-sm text-foreground">
          Se quitará {movement?.operation_id ? "la operación completa, incluidas sus comisiones y su cashback" : movement?.type === "move" ? "el par de movimientos entre carteras" : "esta operación"} del historial. Revisá los saldos y posiciones afectados antes de confirmar.
        </p>
      )}
      {transaction && action === "edit" && (
        <p className="text-xs text-muted-foreground">Se conservan las cuentas de origen y destino. Para cambiar una cuenta, eliminá esta transferencia y registrá otra.</p>
      )}
      {action === "edit" && transaction && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label>Monto transferido, sin comisiones</Label><Input type="number" step="0.01" min="0.01" value={transferAmount} onChange={(event) => setTransferAmount(event.target.value)} required /></div>
          <div className="space-y-1"><Label>Moneda</Label><Select value={transferCurrency} onValueChange={(value) => setTransferCurrency(value as "ARS" | "USD")}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ARS">ARS</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent></Select></div>
        </div>
      )}
      {action === "edit" && context.kind === "movement" && context.operationTransfer && <div className="space-y-1"><Label>Notas de la transferencia</Label><Textarea value={transferNotes} onChange={(event) => setTransferNotes(event.target.value)} maxLength={2000} /></div>}
      {action === "edit" && movement && (
        <>
          {!["move", "swap", "valuation", "dual_lock", "dual_settle"].includes(movement.type) && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">{movement.asset_id ? "Valor registrado de las unidades. No modifica el efectivo de la cartera." : "Cambio de efectivo: negativo cuando sale de la cartera, positivo cuando entra."}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label>Cambio ARS</Label><Input type="number" step="0.01" value={amountArs} onChange={(event) => setAmountArs(event.target.value)} required /></div>
                <div className="space-y-1"><Label>Cambio USD</Label><Input type="number" step="0.01" value={amountUsd} onChange={(event) => setAmountUsd(event.target.value)} required /></div>
              </div>
            </div>
          )}
          {movement.type === "fee" && <FeeCoverageFields movement={movement} value={feeValues} settings={feeSettings} onChange={(change) => { setFeeSettings(change.feeSettings); if (change.amountArs != null) setAmountArs(change.amountArs); if (change.amountUsd != null) setAmountUsd(change.amountUsd); if (change.quantityDelta != null) setQuantityDelta(change.quantityDelta); if (change.costBasisRemovedArs != null) setCostBasisRemovedArs(change.costBasisRemovedArs); if (change.costBasisRemovedUsd != null) setCostBasisRemovedUsd(change.costBasisRemovedUsd) }} />}
          {movement.type === "move" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label>Cantidad que sale</Label><Input type="number" step="0.00000001" min="0.00000001" value={moveFrom} onChange={(event) => setMoveFrom(event.target.value)} required /></div>
              <div className="space-y-1"><Label>Cantidad que llega</Label><Input type="number" step="0.00000001" min="0.00000001" value={moveTo} onChange={(event) => setMoveTo(event.target.value)} required /></div>
            </div>
          ) : movement.quantity_delta != null && (
            <div className="space-y-1"><Label>Cambio de cantidad (+ entra, − sale)</Label><Input type="number" step="0.00000001" value={quantityDelta} onChange={(event) => setQuantityDelta(event.target.value)} required /></div>
          )}
          {movement.type === "swap" && (
            <div className="space-y-1"><Label>Cantidad recibida en el activo destino</Label><Input type="number" step="0.00000001" min="0.00000001" value={counterQuantityDelta} onChange={(event) => setCounterQuantityDelta(event.target.value)} required /></div>
          )}
          {(movement.type === "sell" || ((movement.type === "expense" || movement.type === "fee") && movement.asset_id)) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label>Costo base retirado ARS</Label><Input type="number" step="0.01" min="0" value={costBasisRemovedArs} onChange={(event) => setCostBasisRemovedArs(event.target.value)} /></div>
              <div className="space-y-1"><Label>Costo base retirado USD</Label><Input type="number" step="0.01" min="0" value={costBasisRemovedUsd} onChange={(event) => setCostBasisRemovedUsd(event.target.value)} /></div>
            </div>
          )}
          {(movement.type === "expense" || movement.type === "income") && (
            <div className="space-y-1"><Label>Categoría</Label><Select value={movement.operation_component === "cashback" ? categoryId || "none" : categoryId} onValueChange={(value) => setCategoryId(value === "none" ? "" : value)}><SelectTrigger><SelectValue placeholder="Elegí una categoría" /></SelectTrigger><SelectContent>{movement.operation_component === "cashback" && <SelectItem value="none">Sin categoría</SelectItem>}{categories.filter((category) => category.type === movement.type).map((category) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</SelectContent></Select></div>
          )}
          {context.kind === "movement" && isDual && context.contract && (
            <div className="space-y-3 border p-3">
              <p className="text-xs font-medium">Contrato dual vinculado</p>
              {movement.type === "dual_lock" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1"><Label>Costo del principal ARS</Label><Input type="number" step="0.01" min="0" value={principalCostBasisArs} onChange={(event) => setPrincipalCostBasisArs(event.target.value)} required /></div>
                  <div className="space-y-1"><Label>Costo del principal USD</Label><Input type="number" step="0.01" min="0" value={principalCostBasisUsd} onChange={(event) => setPrincipalCostBasisUsd(event.target.value)} required /></div>
                  <div className="space-y-1"><Label>Precio de ejecución</Label><Input type="number" step="0.00000001" min="0.00000001" value={strikePrice} onChange={(event) => setStrikePrice(event.target.value)} required /></div>
                  <div className="space-y-1"><Label>Rendimiento anual estimado (%)</Label><Input type="number" step="0.0001" min="0" value={apy} onChange={(event) => setApy(event.target.value)} required /></div>
                </div>
              )}
              {movement.type === "dual_settle" && context.contract.status === "settled" && (
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={exercised} onChange={(event) => setExercised(event.target.checked)} /> Se ejecutó al liquidar</label>
              )}
            </div>
          )}
        </>
      )}
      {action === "edit" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label>Fecha</Label><Input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></div>
          <div className="space-y-1"><Label>Notas</Label><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} maxLength={2000} /></div>
        </div>
      )}
      {context.kind === "movement" && context.linkedMovements.length > 0 && (
        <div className="space-y-3 border-t pt-4">
          <p className="text-sm font-medium">Movimientos vinculados ({context.linkedMovements.length})</p>
          <p className="text-xs text-muted-foreground">Esta corrección también puede cambiar el costo y las cantidades que usaron operaciones posteriores. Revisá cada una; todas se guardarán junto con la operación elegida.</p>
          {context.linkedMovements.map((linkedMovement, index) => (
            <LinkedMovementFields
              key={linkedMovement.movement.id}
              linked={linkedMovement}
              value={later[index]}
              accountName={accounts.find((account) => account.id === linkedMovement.movement.account_id)?.name ?? "Cartera"}
              assetName={context.positions.find((position) => position.id === linkedMovement.movement.asset_id)?.name ?? null}
              onChange={(change) => updateLater(index, change)}
            />
          ))}
        </div>
      )}
      {linked && (
        <div className="space-y-3">
          <p className="text-sm font-medium">Estado actual corregido de las posiciones</p>
          <p className="text-xs text-muted-foreground">Ingresá los valores finales actuales después de {action === "delete" ? "eliminar" : "editar"} la operación y revisar las vinculadas. No son valores de la fecha histórica.</p>
          {action === "delete" && (movement?.type === "swap" || movement?.type === "move" || movement?.type === "valuation") && (
            <p className="text-xs text-destructive">Esta operación antigua no guardó todo el costo base o el precio anterior. Revisá y corregí esos valores a mano.</p>
          )}
          {positions.map((position, index) => (
            <PositionFields key={position.id} position={position} showPrices={movement?.type === "valuation" || later.length > 0} onChange={(change) => updatePosition(index, change)} />
          ))}
          <label className="flex items-start gap-2 text-xs text-foreground">
            <input type="checkbox" checked={reconciled} onChange={(event) => setReconciled(event.target.checked)} className="mt-0.5" />
            Revisé los valores finales de cada posición vinculada. Esta corrección cambia las tenencias actuales.
          </label>
        </div>
      )}
      <DialogFooter>
        <Button pending={busy} type="submit" disabled={busy || !canSubmit || (linked && !reconciled)} variant={action === "delete" ? "destructive" : "default"}>
          {context.mode === "request" ? "Enviar solicitud" : action === "delete" ? "Eliminar operación" : "Guardar corrección"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function HistoryCorrectionDialog({
  entry,
  label,
  action,
  open,
  onOpenChange,
  categories,
  transferCategories,
  accounts,
}: {
  entry: InvestmentHistoryEntry | null
  label: string
  action: HistoryCorrectionAction
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: Category[]
  transferCategories: Category[]
  accounts: Account[]
}) {
  const [context, setContext] = useState<HistoryCorrectionContext | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !entry) return
    let cancelled = false
    getInvestmentHistoryCorrectionContext(entry.id).then((result) => {
      if (cancelled) return
      setContext(result.success ? result.context ?? null : null)
      setError(result.success ? null : result.error ?? "No se pudo cargar la operación")
    }).catch(() => {
      if (!cancelled) setError("No se pudo cargar la operación")
    })
    return () => { cancelled = true }
  }, [open, entry])

  if (context?.kind === "transfer" && !context.systemTransfer && action === "edit" && context.mode !== "block") {
    const transaction = context.transaction
    const selectedCategories = transferCategories.filter((category) =>
      category.is_active || category.id === transaction.category_id,
    )
    const category = selectedCategories.find((item) => item.id === transaction.category_id)
    return (
      <TransactionForm
        warnOnUnsavedChanges
        open={open}
        onOpenChange={onOpenChange}
        transaction={{ ...transaction, category: category ? { id: category.id, name: category.name } : null }}
        categories={selectedCategories}
        accounts={accounts}
        customAction={editOrdinaryInvestmentTransfer}
      />
    )
  }

  return (
    <Dialog warnOnUnsavedChanges open={open} onOpenChange={(nextOpen) => {
      if (!nextOpen) { setContext(null); setError(null) }
      onOpenChange(nextOpen)
    }}>
      <DialogContent className="app-privacy-scope max-w-xl">
        <DialogHeader>
          <DialogTitle className="pr-8 text-base sm:text-lg">{action === "delete" ? "Eliminar operación de cartera" : "Editar operación de cartera"}</DialogTitle>
          <DialogDescription>
            {entry?.asset_name ? `${entry.asset_name} · ` : ""}{label}{entry?.description ? ` · ${entry.description}` : ""}
          </DialogDescription>
        </DialogHeader>
        {error ? <p className="text-sm text-destructive">{error}</p> : context
          ? <CorrectionEditor key={`${entry?.id}-${action}`} context={context} action={action} categories={categories} accounts={accounts} onDone={() => onOpenChange(false)} />
          : <p className="text-sm text-muted-foreground">Cargando operación…</p>}
      </DialogContent>
    </Dialog>
  )
}
