"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { clearAllData } from "@/lib/actions/settings"
import { Loader2, Download, Trash2, Database, FileText, CreditCard, TrendingUp, Package, WalletCards } from "lucide-react"
import { useRouter } from "next/navigation"

interface SettingsDataProps {
  stats: Record<string, number>
  isAdmin?: boolean
}

const STAT_ITEMS = [
  { key: "transactions", label: "Transacciones", icon: FileText },
  { key: "categories", label: "Categorias", icon: Database },
  { key: "subscriptions", label: "Suscripciones", icon: CreditCard },
  { key: "exchange_rates", label: "Cotizaciones", icon: TrendingUp },
  { key: "assets", label: "Activos", icon: Package },
  { key: "accounts", label: "Cuentas", icon: WalletCards },
]

export function SettingsData({ stats, isAdmin = false }: SettingsDataProps) {
  const router = useRouter()
  const [clearing, setClearing] = useState(false)
  const [confirmText, setConfirmText] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleClear = async () => {
    if (confirmText !== "CONFIRMAR") return
    setClearing(true)
    setError(null)
    const result = await clearAllData()
    if (!result.success) {
      setError(result.error || "Error al limpiar datos")
    } else {
      setDialogOpen(false)
      setConfirmText("")
      router.refresh()
    }
    setClearing(false)
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-serif text-lg font-semibold">Datos</h3>
        <p className="text-sm text-muted-foreground">Estadisticas, exportacion y mantenimiento de la base de datos</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {STAT_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <Card key={item.key} className="flex flex-col items-center gap-2 p-4">
              <Icon className="h-5 w-5 text-muted-foreground" />
              <span className="font-mono text-2xl font-bold">{(stats[item.key] || 0).toLocaleString("es-AR")}</span>
              <span className="text-xs text-muted-foreground">{item.label}</span>
            </Card>
          )
        })}
      </div>

      {/* Export — admin only */}
      {isAdmin && (
        <div className="space-y-3">
          <h4 className="text-sm font-medium">Exportar datos</h4>
          <div className="flex items-center justify-between rounded-lg border px-4 py-3">
            <div>
              <p className="text-sm font-medium">Descargar transacciones como CSV</p>
              <p className="text-xs text-muted-foreground">Exporta todas las transacciones en formato compatible con el importador</p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <a href="/api/export" download>
                <Download className="mr-2 h-4 w-4" />
                Exportar CSV
              </a>
            </Button>
          </div>
        </div>
      )}

      {/* Danger zone — admin only */}
      {isAdmin && (
        <div className="space-y-3">
          <h4 className="text-sm font-medium text-destructive">Zona peligrosa</h4>
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Limpiar todos los datos</p>
                <p className="text-xs text-muted-foreground">
                  Elimina cuentas, transacciones, cotizaciones, suscripciones y activos. Las categorías y configuraciones se mantienen.
                </p>
              </div>
              <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="destructive" size="sm">
                    <Trash2 className="mr-2 h-4 w-4" />
                    Limpiar datos
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Limpiar todos los datos</DialogTitle>
                    <DialogDescription>
                      Esta acción eliminará permanentemente cuentas ({stats.accounts}), transacciones ({stats.transactions}), cotizaciones ({stats.exchange_rates}), suscripciones ({stats.subscriptions}) y activos ({stats.assets}). Las categorías y configuraciones se mantienen.
                    </DialogDescription>
                  </DialogHeader>

                  <div className="space-y-2">
                    <p className="text-sm font-medium">Escribi CONFIRMAR para continuar:</p>
                    <Input
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder="CONFIRMAR"
                    />
                    {error && <p className="text-sm text-destructive">{error}</p>}
                  </div>

                  <DialogFooter>
                    <Button variant="outline" onClick={() => { setDialogOpen(false); setConfirmText("") }}>
                      Cancelar
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={handleClear}
                      disabled={confirmText !== "CONFIRMAR" || clearing}
                    >
                      {clearing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Eliminar todo
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
