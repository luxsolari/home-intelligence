"use client"

import { useEffect, useId, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import useSWR, { useSWRConfig } from "swr"
import { Eye, Search } from "lucide-react"
import { Button, Input, Label } from "@/components/ui/form-basics"
import { Checkbox } from "@/components/ui/selections"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { getTrackedCryptoOptions } from "@/features/market/actions"
import { parseCryptoMetadata } from "@/features/market/crypto"
import { upsertMultipleSettings } from "@/features/settings/actions"
import { toast } from "@/lib/toast"

type Coin = { id: string; symbol: string; name: string }
type TrackingData = Awaited<ReturnType<typeof getTrackedCryptoOptions>>

export function CryptoTrackingDialog({ userId }: { userId: string | null }) {
  const { mutate: mutateCache } = useSWRConfig()
  const [open, setOpen] = useState(false)
  const { data, error, isLoading, isValidating, mutate } = useSWR(open && userId ? `crypto-tracking-manager:${userId}` : null, getTrackedCryptoOptions, {
    revalidateOnFocus: false, revalidateOnReconnect: false,
  })
  return <Dialog warnOnUnsavedChanges open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button variant="outline" size="sm" className="gap-2" disabled={!userId}><Eye className="h-4 w-4" /> Criptos que seguís</Button></DialogTrigger>
    <DialogContent className="app-privacy-scope sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Criptos que seguís</DialogTitle>
        <DialogDescription>Esta lista es personal. Seguir una cripto no crea una posición, y dejar de seguirla no vende ni modifica tus activos.</DialogDescription>
      </DialogHeader>
      {isLoading || isValidating ? <p role="status" className="text-sm text-muted-foreground">Cargando tu seguimiento…</p> : error || !data?.success || !data.snapshot ?
        <div className="space-y-3"><p role="alert" className="text-sm text-destructive">No se pudo cargar tu seguimiento.</p><Button variant="outline" onClick={() => mutate()}>Reintentar</Button></div> :
        <CryptoTrackingForm key={`${userId}:${JSON.stringify(data.snapshot)}`} data={data} onReload={() => mutate()} onSaved={() => { setOpen(false); void mutate().catch(() => {}); void mutateCache("tracked-crypto-options").catch(() => {}) }} />}
    </DialogContent>
  </Dialog>
}

function CryptoTrackingForm({ data, onReload, onSaved }: { data: TrackingData; onReload: () => Promise<unknown>; onSaved: () => void }) {
  const router = useRouter()
  const id = useId()
  const [coins, setCoins] = useState<Coin[]>(() => data.data.map((coin) => ({ id: coin.coin_id, symbol: coin.symbol, name: coin.name })))
  const [selected, setSelected] = useState<string[]>(() => data.data.map((coin) => coin.coin_id))
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<Coin[]>([])
  const searchController = useRef<AbortController | null>(null)
  useEffect(() => () => searchController.current?.abort(), [])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)

  async function search() {
    if (query.trim().length < 2 || searching) return
    searchController.current?.abort()
    const controller = new AbortController()
    searchController.current = controller
    setSearching(true); setError(null); setSearched(false); setResults([])
    try {
      const response = await fetch(`/api/cotizaciones/crypto/search?query=${encodeURIComponent(query.trim())}`, { signal: controller.signal })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error("search")
      if (searchController.current !== controller) return
      setResults(result.data as Coin[]); setSearched(true)
    } catch {
      if (!controller.signal.aborted) setError("No se pudo buscar la cripto. Probá de nuevo.")
    } finally { if (searchController.current === controller) setSearching(false) }
  }

  function follow(coin: Coin) {
    setCoins((current) => current.some((item) => item.id === coin.id) ? current : [...current, coin])
    setSelected((current) => current.includes(coin.id) ? current : [...current, coin.id])
    setQuery(""); setResults([]); setSearched(false)
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (conflict || saving || !data.snapshot) return
    setSaving(true); setError(null)
    try {
      const metadata = parseCryptoMetadata(data.snapshot.custom_cryptos)
      for (const coin of coins) if (!metadata[coin.id]) metadata[coin.id] = { symbol: coin.symbol, name: coin.name }
      const result = await upsertMultipleSettings([
        { key: "tracked_cryptos", value: selected.join(",") },
        { key: "custom_cryptos", value: JSON.stringify(Object.entries(metadata).map(([coinId, value]) => ({ id: coinId, ...value }))) },
      ], data.snapshot)
      if (!result.success) { setConflict(Boolean(result.conflict)); setError(result.error ?? "No se pudo guardar el seguimiento."); return }
      onSaved()
      router.refresh()
      toast({ title: "Seguimiento actualizado" })
    } catch {
      setError("No se pudo guardar el seguimiento. Tu selección sigue acá.")
    } finally { setSaving(false) }
  }

  return <form onSubmit={save} className="min-w-0 space-y-4">
    <fieldset disabled={saving || conflict} className="min-w-0 space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${id}-search`}>Buscar otra cripto</Label>
        <div className="flex gap-2">
          <Input id={`${id}-search`} value={query} onChange={(event) => { searchController.current?.abort(); searchController.current = null; setSearching(false); setQuery(event.target.value); setResults([]); setSearched(false) }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void search() } }} placeholder="bitcoin, usdt…" />
          <Button type="button" variant="outline" onClick={search} pending={searching} disabled={searching || query.trim().length < 2}><Search className="mr-2 h-4 w-4" /> Buscar</Button>
        </div>
        {results.length > 0 && <div className="max-h-40 overflow-y-auto border">{results.map((coin) => <button key={coin.id} type="button" className="flex w-full justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => follow(coin)}><span className="min-w-0 break-words">{coin.symbol} · {coin.name}</span><span className="shrink-0 text-xs">{selected.includes(coin.id) ? "Ya la seguís" : "Seguir"}</span></button>)}</div>}
        {searched && results.length === 0 && <p role="status" className="text-xs text-muted-foreground">No se encontraron criptos con ese nombre.</p>}
      </div>
      <div className="max-h-64 overflow-y-auto border">
        {coins.length === 0 ? <p className="p-3 text-sm text-muted-foreground">Todavía no seguís ninguna cripto. Podés buscar una arriba.</p> : coins.map((coin, index) => <label key={coin.id} htmlFor={`${id}-${index}`} className="flex cursor-pointer items-center gap-3 border-b p-3 text-sm last:border-b-0">
          <Checkbox id={`${id}-${index}`} checked={selected.includes(coin.id)} onCheckedChange={(checked) => setSelected((current) => checked === true ? [...new Set([...current, coin.id])] : current.filter((value) => value !== coin.id))} />
          <span className="min-w-0 break-words"><span className="font-mono">{coin.symbol}</span> · {coin.name}</span>
        </label>)}
      </div>
      <p className="text-xs text-muted-foreground">Seguís {selected.length} {selected.length === 1 ? "cripto" : "criptos"}. Tus posiciones siguen cotizando aunque las quites de esta lista.</p>
    </fieldset>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {conflict && <div className="space-y-2"><p className="text-xs text-muted-foreground">Cargar la lista actual descarta esta selección sin guardar.</p><Button type="button" variant="outline" onClick={onReload}>Cargar lista actual</Button></div>}
    <DialogFooter><Button type="submit" pending={saving} disabled={saving || conflict}>Guardar seguimiento</Button></DialogFooter>
  </form>
}
