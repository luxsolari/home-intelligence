"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/text-fields"
import { Card } from "@/components/ui/display"
import { Badge } from "@/components/ui/display"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { clearAllData } from "@/features/settings/actions"
import {
  Loader2, Download, Trash2, FileText, CreditCard,
  TrendingUp, WalletCards, Tag, AlertTriangle,
  CheckCircle2, XCircle,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "@/lib/toast"
import { getSeverityBadgeStyle } from "@/lib/utils"

interface SettingsDataProps {
  stats: Record<string, number>
  isAdmin?: boolean
}

const STAT_ITEMS = [
  { key: "transactions",  label: "Transacciones", icon: FileText   },
  { key: "categories",    label: "Categorías",    icon: Tag        },
  { key: "subscriptions", label: "Suscripciones", icon: CreditCard },
  { key: "exchange_rates",label: "Cotizaciones",  icon: TrendingUp },
  { key: "accounts",      label: "Cuentas",       icon: WalletCards},
]

const EXPORTS = [
  {
    type: "transactions",
    label: "Transacciones",
    description: "Todas las transacciones con categoría, cuenta y montos en ARS/USD",
  },
  {
    type: "accounts",
    label: "Cuentas",
    description: "Nombre, tipo, moneda, saldo inicial y estado de cada cuenta",
  },
  {
    type: "categories",
    label: "Categorías",
    description: "Catálogo completo de categorías con tipo, color e ícono",
  },
]

function HealthIndicator({
  ok,
  label,
  detail,
}: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="flex items-start gap-3 border px-4 py-3">
      {ok
        ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
      }
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </div>
      {!ok && (
        <Badge variant="outline" className={`ml-auto shrink-0 ${getSeverityBadgeStyle("warning")}`}>
          Revisar
        </Badge>
      )}
    </div>
  )
}

export function SettingsData({ stats, isAdmin = false }: SettingsDataProps) {
  const router = useRouter()
  const [exporting, setExporting] = useState<string | null>(null)
  const [clearing, setClearing] = useState(false)
  const [confirmText, setConfirmText] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)

  const handleExport = async (type: string) => {
    setExporting(type)
    try {
      const res = await fetch(`/api/export?type=${type}`)
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        toast({ title: "Error al exportar", variant: "destructive", description: body?.error ?? `HTTP ${res.status}` })
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      const date = new Date().toISOString().slice(0, 10)
      a.download = `home-intelligence-${type}-${date}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      toast({ title: "Error al exportar", variant: "destructive", description: "No se pudo conectar con el servidor" })
    } finally {
      setExporting(null)
    }
  }

  const handleClear = async () => {
    if (confirmText !== "CONFIRMAR") return
    setClearing(true)
    const result = await clearAllData()
    if (!result.success) {
      toast({ title: "Error al limpiar datos", variant: "destructive", description: result.error })
    } else {
      setDialogOpen(false)
      setConfirmText("")
      router.refresh()
    }
    setClearing(false)
  }

  const nullCatCount    = stats.null_category_transactions ?? 0
  const inactiveAccCount = stats.inactive_accounts ?? 0

  return (
    <div className="space-y-8">
      {/* Stats */}
      <div>
        <h3 className="tri-section-heading mb-3">Resumen</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {STAT_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <Card key={item.key} className="flex flex-col items-center gap-2 p-4">
                <Icon className="h-5 w-5 text-muted-foreground" />
                <span className="font-mono text-2xl font-bold">
                  {(stats[item.key] ?? 0).toLocaleString("es-AR")}
                </span>
                <span className="text-xs text-muted-foreground">{item.label}</span>
              </Card>
            )
          })}
        </div>
      </div>

      {/* Data health */}
      <div>
        <h3 className="tri-section-heading mb-3">Salud de datos</h3>
        <div className="space-y-2">
          <HealthIndicator
            ok={nullCatCount === 0}
            label="Transacciones sin categoría"
            detail={
              nullCatCount === 0
                ? "Todas las transacciones tienen categoría asignada"
                : `${nullCatCount.toLocaleString("es-AR")} transacción${nullCatCount !== 1 ? "es" : ""} sin categoría`
            }
          />
          <HealthIndicator
            ok={inactiveAccCount === 0}
            label="Cuentas inactivas"
            detail={
              inactiveAccCount === 0
                ? "Todas las cuentas están activas"
                : `${inactiveAccCount} cuenta${inactiveAccCount !== 1 ? "s" : ""} marcada${inactiveAccCount !== 1 ? "s" : ""} como inactiva${inactiveAccCount !== 1 ? "s" : ""}`
            }
          />
        </div>
      </div>

      {/* Export — admin only */}
      {isAdmin && (
        <div>
          <h3 className="tri-section-heading mb-3">Exportar datos</h3>
          <div className="space-y-2">
            {EXPORTS.map(({ type, label, description }) => (
              <div key={type} className="flex items-center justify-between border px-4 py-3">
                <div className="min-w-0 pr-4">
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">{description}</p>
                </div>
                <Button pending={exporting === type}
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  disabled={exporting !== null}
                  onClick={() => handleExport(type)}
                >
                  {exporting === type
                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    : <Download className="mr-2 h-4 w-4" />
                  }
                  Exportar CSV
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Danger zone — admin only */}
      {isAdmin && (
        <div>
          <h3 className="tri-section-heading mb-3 text-destructive">Zona peligrosa</h3>
          <div className="border border-destructive/30 bg-destructive/5 px-4 py-3">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">Limpiar todos los datos</p>
                <p className="text-xs text-muted-foreground">
                  Elimina cuentas, transacciones, cotizaciones y suscripciones. Las categorías y configuraciones se mantienen.
                </p>
              </div>
              <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="destructive" size="sm" className="shrink-0">
                    <Trash2 className="mr-2 h-4 w-4" />
                    Limpiar datos
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                      <XCircle className="h-5 w-5 text-destructive" />
                      Limpiar todos los datos
                    </DialogTitle>
                    <DialogDescription>
                      Esta acción eliminará permanentemente{" "}
                      <strong>{stats.accounts} cuentas</strong>,{" "}
                      <strong>{stats.transactions} transacciones</strong>,{" "}
                      <strong>{stats.exchange_rates} cotizaciones</strong> y{" "}
                      <strong>{stats.subscriptions} suscripciones</strong>. Las categorías y configuraciones se mantienen.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Escribí CONFIRMAR para continuar:</p>
                    <Input
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder="CONFIRMAR"
                    />
                  </div>
                  <DialogFooter>
                    <Button
                      variant="outline"
                      onClick={() => { setDialogOpen(false); setConfirmText("") }}
                    >
                      Cancelar
                    </Button>
                    <Button pending={clearing}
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
