"use client"

import { useState, useTransition } from "react"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"
import { changePassword } from "@/lib/actions/profiles"
import { isDemoMode } from "@/lib/demo"
import { KeyRound, Loader2 } from "lucide-react"

export function ChangePasswordCard() {
  const { toast } = useToast()
  // The trigger on auth.users in supabase/demo/01-restrict-demo-account.sql is
  // what blocks this; the note below only keeps a visitor from filling in a form
  // that cannot succeed. Unlike the avatar control in profile-form.tsx, the card
  // stays visible with an explanation rather than disappearing -- it is a whole
  // card rather than a button inside one, and a visitor is better told why than
  // left wondering where the feature went.
  const demo = isDemoMode()
  const [isPending, startTransition] = useTransition()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")

  const mismatch = confirm.length > 0 && next !== confirm
  const tooShort = next.length > 0 && next.length < 6
  const canSubmit = current.length > 0 && next.length >= 6 && next === confirm && !isPending

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    startTransition(async () => {
      const result = await changePassword(current, next)
      if (result.success) {
        setCurrent("")
        setNext("")
        setConfirm("")
        toast({ title: "Contraseña actualizada", description: "Tu contraseña fue cambiada correctamente" })
      } else {
        toast({ title: "Error al cambiar contraseña", description: result.error, variant: "destructive" })
      }
    })
  }

  if (demo) {
    return (
      <Card className="p-6">
        <h3 className="mb-4 font-semibold">Cambiar contraseña</h3>
        <p className="text-sm text-muted-foreground">
          Las cuentas de demostración no pueden cambiar su contraseña: sus credenciales son públicas
          y compartidas por todas las personas que visitan la demo.
        </p>
      </Card>
    )
  }

  return (
    <Card className="p-6">
      <h3 className="mb-4 font-semibold">Cambiar contraseña</h3>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="current-password">Contraseña actual</Label>
          <Input
            id="current-password"
            type="password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            disabled={isPending}
            autoComplete="current-password"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="new-password">Nueva contraseña</Label>
          <Input
            id="new-password"
            type="password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            disabled={isPending}
            autoComplete="new-password"
            aria-invalid={tooShort}
          />
          {tooShort && (
            <p className="text-xs text-destructive">La contraseña debe tener al menos 6 caracteres</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirm-password">Confirmar nueva contraseña</Label>
          <Input
            id="confirm-password"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={isPending}
            autoComplete="new-password"
            aria-invalid={mismatch}
          />
          {mismatch && (
            <p className="text-xs text-destructive">Las contraseñas no coinciden</p>
          )}
        </div>

        <Button pending={isPending} type="submit" disabled={!canSubmit} className="w-full sm:w-auto">
          {isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Guardando...
            </>
          ) : (
            <>
              <KeyRound className="mr-2 h-4 w-4" />
              Cambiar contraseña
            </>
          )}
        </Button>
      </form>
    </Card>
  )
}
