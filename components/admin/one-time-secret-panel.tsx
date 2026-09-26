"use client"

import { useState } from "react"
import { toast } from "@/lib/toast"
import { Button } from "@/components/ui/button"
import { Copy, Check, AlertTriangle } from "lucide-react"

/**
 * Shows a freshly issued secret, once.
 *
 * Shared by invite creation, invite regeneration and the admin password reset:
 * in every case only a hash is stored, so whichever surface issued the secret
 * is the only place it will ever appear. The labels are passed whole rather
 * than built from a noun, because Spanish agreement differs between "código
 * copiado" and "contraseña copiada".
 */
export function OneTimeSecretPanel({
  secret,
  copyLabel = "Copiar código",
  copiedLabel = "¡Código copiado!",
}: {
  secret: string
  copyLabel?: string
  copiedLabel?: string
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      toast({ title: "No se pudo copiar. Seleccionalo y copialo a mano.", variant: "destructive" })
    }
  }

  return (
    <div className="space-y-4">
      <div className="border bg-muted/40 p-4 text-center">
        <p className="font-mono text-lg font-semibold tracking-[0.2em] break-all">{secret}</p>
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
            {copiedLabel}
          </>
        ) : (
          <>
            <Copy className="mr-2 h-4 w-4" />
            {copyLabel}
          </>
        )}
      </Button>
    </div>
  )
}
