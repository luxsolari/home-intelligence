"use client"

import { useState } from "react"
import { Button, Input, Label } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import { toast } from "@/lib/toast"

export function StatementDownload({ accounts }: { accounts: { id: string; name: string; currency: string }[] }) {
  const [preset, setPreset] = useState("last-month")
  const [account, setAccount] = useState("")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [busy, setBusy] = useState(false)

  const download = async (format: "csv" | "pdf") => {
    setBusy(true)
    try {
      const params = new URLSearchParams({ format, account })
      if (preset === "custom") {
        params.set("from", from)
        params.set("to", to)
      } else params.set("preset", preset)
      const response = await fetch(`/api/statement?${params}`)
      if (!response.ok) {
        const body = await response.json()
        throw new Error(body.error ?? "No se pudo generar el estado")
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? `transacciones.${format}`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast({ title: "Error al descargar", description: error instanceof Error ? error.message : "Intentá de nuevo", variant: "destructive" })
    } finally {
      setBusy(false)
    }
  }

  return <section aria-labelledby="statement-heading" className="space-y-3 border p-4">
    <h2 id="statement-heading" className="tri-section-heading">Descargar estado de transacciones</h2>
    <p className="text-xs text-muted-foreground">Un estado por cuenta, con saldos en su moneda. Incluye movimientos registrados, sin proyecciones; los períodos rápidos son calendarios completos anteriores.</p>
    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1">
        <Label htmlFor="statement-account">Cuenta</Label>
        <Select value={account} onValueChange={setAccount}>
          <SelectTrigger id="statement-account" className="w-48"><SelectValue placeholder="Elegí una cuenta" /></SelectTrigger>
          <SelectContent>
            {accounts.map((item) => <SelectItem key={item.id} value={item.id}>{item.name} ({item.currency})</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="statement-period">Período</Label>
        <Select value={preset} onValueChange={setPreset}>
          <SelectTrigger id="statement-period" className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="last-month">Mes pasado</SelectItem>
            <SelectItem value="last-quarter">Trimestre pasado</SelectItem>
            <SelectItem value="last-year">Año pasado</SelectItem>
            <SelectItem value="custom">Personalizado</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {preset === "custom" && <>
        <div className="space-y-1"><Label htmlFor="statement-from">Desde</Label><Input id="statement-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="statement-to">Hasta</Label><Input id="statement-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></div>
      </>}
      <Button variant="outline" disabled={busy || !account || (preset === "custom" && (!from || !to || from > to))} onClick={() => download("csv")}>Descargar CSV</Button>
      <Button variant="outline" disabled={busy || !account || (preset === "custom" && (!from || !to || from > to))} onClick={() => download("pdf")}>Descargar PDF</Button>
    </div>
  </section>
}
