"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Copy, Check, AlertTriangle } from "lucide-react"

/**
 * Shows a freshly issued invite code, once.
 *
 * Shared by the create dialog and the invite list's regenerate action: only the
 * hash is stored, so whichever surface issued the code is the only place it
 * will ever appear.
 */
export function InviteCodePanel({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      toast.error("No se pudo copiar. Seleccionalo y copialo a mano.")
    }
  }

  return (
    <div className="space-y-4">
      <div className="border bg-muted/40 p-4 text-center">
        <p className="font-mono text-lg font-semibold tracking-[0.2em] break-all">{code}</p>
      </div>

      <div className="flex items-start gap-2 border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
        <span className="leading-relaxed">
          Copialo ahora. Guardamos sólo un hash, así que no vamos a poder mostrártelo de nuevo.
        </span>
      </div>

      <Button className="w-full" onClick={handleCopy} variant={copied ? "outline" : "default"}>
        {copied ? (
          <>
            <Check className="mr-2 h-4 w-4 text-income" />
            ¡Código copiado!
          </>
        ) : (
          <>
            <Copy className="mr-2 h-4 w-4" />
            Copiar código
          </>
        )}
      </Button>
    </div>
  )
}
