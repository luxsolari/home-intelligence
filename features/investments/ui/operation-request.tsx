"use client"

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/form-basics"
import { toast } from "@/lib/toast"
import { createAsset, sellAsset, registerAssetExpense, registerAssetIncome, revalueAsset, createDualInvestment, settleDualInvestment, cancelDualInvestment } from "../actions/positions"
import { swapAsset, moveAssetBetweenAccounts } from "../actions/movements"
import { createInvestmentAccount, depositToInvestment, withdrawFromInvestment, registerCashExpense, registerCashIncome, convertCash, transferBetweenInvestmentAccounts, cancelInvestmentRequest } from "../actions/portfolio"

const actions = { createAsset, sellAsset, registerAssetExpense, registerAssetIncome, revalueAsset, createDualInvestment, settleDualInvestment, cancelDualInvestment,
  swapAsset, moveAssetBetweenAccounts, createInvestmentAccount, depositToInvestment, withdrawFromInvestment, registerCashExpense, registerCashIncome, convertCash, transferBetweenInvestmentAccounts }
const labels: Record<keyof typeof actions, string> = {
  createAsset: "Compra o incorporación de activo", sellAsset: "Venta", registerAssetExpense: "Gasto con activo", registerAssetIncome: "Ingreso de activo", revalueAsset: "Revaluación",
  createDualInvestment: "Inversión dual", settleDualInvestment: "Liquidación dual", cancelDualInvestment: "Cancelación dual", createInvestmentAccount: "Nueva cartera",
  swapAsset: "Swap", moveAssetBetweenAccounts: "Movimiento entre carteras",
  depositToInvestment: "Depósito", withdrawFromInvestment: "Retiro", registerCashExpense: "Gasto en efectivo", registerCashIncome: "Ingreso en efectivo", convertCash: "Conversión", transferBetweenInvestmentAccounts: "Transferencia entre carteras",
}
type Name = keyof typeof actions
type Reply = { success: boolean; error?: string; uncertain?: boolean; canceled?: boolean }
type Pending = { id: string; actorId: string; action: Name; input: unknown; uncertain: boolean }
type Submit = <K extends Name>(action: K, input: Parameters<typeof actions[K]>[0]) => Promise<Awaited<ReturnType<typeof actions[K]>>>
const RequestContext = createContext<Submit | null>(null)

export function useInvestmentRequest() {
  const submit = useContext(RequestContext)
  if (!submit) throw new Error("Investment forms require their request provider")
  return submit
}

/** Unconfirmed intents survive reloads in this tab; the database remains authoritative. */
export function InvestmentRequestProvider({ actorId, children }: { actorId: string | null; children: ReactNode }) {
  const router = useRouter()
  const storageKey = `investment:pending:${actorId}`
  const current = useRef<Pending | null>(null)
  const busy = useRef(false)
  const ready = useRef(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [working, setWorking] = useState(false)
  const [storageError, setStorageError] = useState(false)

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey)
      if (raw) {
        const saved = JSON.parse(raw) as Pending
        if (saved.actorId !== actorId || !Object.hasOwn(actions, saved.action) || typeof saved.id !== "string") throw new Error("Invalid pending request")
        current.current = { ...saved, uncertain: true }
        setPending(current.current)
      }
      ready.current = true
    } catch { setStorageError(true) }
  }, [actorId, storageKey])

  function persist(value: Pending | null) {
    // Persist before sending; otherwise a reload could lose the only retry identity.
    const raw = sessionStorage.getItem(storageKey)
    const stored = raw ? JSON.parse(raw) as Pending : null
    if (value && stored && stored.id !== value.id) throw new Error("Another request owns this pending slot")
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value))
    // A completion from an unmounted page must not clear a newer page's request.
    else if (stored?.id === current.current?.id) sessionStorage.removeItem(storageKey)
    current.current = value
    setPending(value)
  }

  async function send(value: Pending): Promise<Reply> {
    if (busy.current) return { success: false, error: "Esperá la confirmación de la operación en curso." }
    busy.current = true; setWorking(true)
    try {
      persist(value)
      const action = actions[value.action] as (input: unknown, key: { id: string; actorId: string }) => Promise<Reply>
      const result = await action(value.input, { id: value.id, actorId: value.actorId })
      // Wrappers can catch post-commit exceptions as ordinary failures. Only a
      // confirmed outcome can release this ID, even for an actionable error.
      if (result.success || result.canceled) persist(null)
      else persist({ ...value, uncertain: true })
      return result
    } catch {
      try { persist({ ...value, uncertain: true }) } catch { setStorageError(true) }
      return { success: false, uncertain: true, error: "No recibimos la confirmación. Verificá la operación pendiente antes de registrar otra." }
    } finally { busy.current = false; setWorking(false) }
  }

  async function submit<K extends Name>(action: K, input: Parameters<typeof actions[K]>[0]): Promise<Awaited<ReturnType<typeof actions[K]>>> {
    type Result = Awaited<ReturnType<typeof actions[K]>>
    if (!ready.current || !actorId || storageError) return { success: false, error: "No podemos conservar la confirmación del guardado en este navegador. Revisá el almacenamiento de la pestaña antes de continuar." } as Result
    // Snapshot the same JSON intent persisted in the tab before the caller can
    // mutate its form object; first send and every replay must use that snapshot.
    let snapshot: unknown
    try { snapshot = JSON.parse(JSON.stringify(input)) }
    catch { return { success: false, error: "No se pueden conservar los datos de esta operación." } as Result }
    const prior = current.current
    if (prior && JSON.stringify([prior.action, prior.input]) !== JSON.stringify([action, snapshot])) return { success: false, error: "Hay una operación pendiente con otros valores. Verificala o cancelala antes de registrar otra." } as Result
    return await send(prior ?? { id: crypto.randomUUID(), actorId, action, input: snapshot, uncertain: false }) as Result
  }

  async function recover(cancel: boolean) {
    const value = current.current
    if (!value || busy.current) return
    if (!cancel) {
      const result = await send(value)
      if (result.success) { router.refresh(); toast({ title: "Operación confirmada", description: "Se registró una sola vez." }) }
      else toast({ title: "Operación pendiente", description: result.error, variant: "destructive" })
      return
    }
    busy.current = true; setWorking(true)
    try {
      const result = await cancelInvestmentRequest(value.id, { actorId: value.actorId, action: value.action, input: value.input })
      if (result.success || result.canceled) {
        persist(null); router.refresh()
        toast({ title: result.success ? "La operación ya estaba registrada" : "Operación pendiente cancelada", description: result.success ? "Se conservó el guardado original, sin duplicarlo." : "No se registró ningún cambio." })
      } else toast({ title: "No se pudo verificar", description: result.error, variant: "destructive" })
    } catch { toast({ title: "No se pudo verificar", description: "Se conserva la operación pendiente. Volvé a intentarlo.", variant: "destructive" }) }
    finally { busy.current = false; setWorking(false) }
  }

  return <RequestContext.Provider value={submit}>
    {storageError && <p role="alert" className="m-4 border p-3 text-sm">No pudimos recuperar el guardado pendiente de esta pestaña. Revisá el almacenamiento del navegador antes de continuar.</p>}
    {pending?.uncertain && <section aria-label="Operación sin confirmar" className="m-4 space-y-3 border p-4">
      <p className="font-display text-sm">Guardado sin confirmar · {labels[pending.action]}</p>
      <p className="text-xs text-muted-foreground">Conservamos los valores enviados. Verificar consultará el resultado y, si no existe un comprobante, puede volver a ejecutar y registrar la operación. Para impedir que se registre una operación pendiente, elegí cancelar; si ya se registró, se conservará el guardado.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" pending={working} disabled={working} onClick={() => recover(false)}>Verificar guardado</Button>
        <Button type="button" variant="outline" disabled={working} onClick={() => recover(true)}>Cancelar si no se registró</Button>
      </div>
    </section>}
    {children}
  </RequestContext.Provider>
}
