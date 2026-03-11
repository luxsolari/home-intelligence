"use client"

import { useState, useTransition } from "react"
import { useToast } from "@/hooks/use-toast"
import { upsertSetting } from "@/lib/actions/settings"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Loader2 } from "lucide-react"

const INTERVAL_OPTIONS = [
  { label: "Desactivado",               value: "0" },
  { label: "15 segundos",               value: "15000" },
  { label: "30 segundos (por defecto)", value: "30000" },
  { label: "1 minuto",                  value: "60000" },
  { label: "2 minutos",                 value: "120000" },
  { label: "5 minutos",                 value: "300000" },
] as const

interface SettingsSistemaProps {
  currentInterval: string
}

export function SettingsSistema({ currentInterval }: SettingsSistemaProps) {
  const [value, setValue] = useState(currentInterval)
  const [pending, startTransition] = useTransition()
  const { toast } = useToast()

  const handleChange = (next: string) => {
    setValue(next)
    startTransition(async () => {
      const result = await upsertSetting("auto_refresh_interval", next)
      if (!result.success) {
        toast({ title: "Error al guardar", description: result.error, variant: "destructive" })
      }
    })
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold mb-1">Actualización automática</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Define cada cuánto tiempo se actualiza la información en pantalla para todos los usuarios conectados.
          La actualización se pausa automáticamente cuando la pestaña está en segundo plano.
        </p>
        <div className="rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <Label className="text-sm">Intervalo de actualización</Label>
            <div className="flex items-center gap-2">
              {pending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
              <Select value={value} onValueChange={handleChange}>
                <SelectTrigger className="w-56 h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INTERVAL_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="text-sm">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
