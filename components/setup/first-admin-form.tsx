"use client"

import { createFirstAdmin } from "@/lib/actions/setup"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { ShieldCheck, AlertCircle } from "lucide-react"

const ERROR_MESSAGES: Record<string, string> = {
  datos: "Revisá los datos: falta algo o el formato no es válido.",
  cuenta: "No se pudo crear la cuenta. ¿Ese email ya está registrado?",
}

export function FirstAdminForm({ errorCode }: { errorCode: string | null }) {
  const errorMessage = errorCode ? ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.cuenta : null

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-8 p-6 sm:p-8">
        <div className="flex flex-col items-center space-y-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-income/10">
            <ShieldCheck className="h-6 w-6 text-income" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Configuración inicial</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            No hay ninguna cuenta todavía. La primera que crees va a ser la administradora del hogar.
          </p>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2 border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <form className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="full_name">Nombre completo</Label>
            <Input id="full_name" name="full_name" type="text" placeholder="Juan Perez" required />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" placeholder="tu@email.com" required />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Contraseña</Label>
            <Input id="password" name="password" type="password" required minLength={6} />
            <p className="text-xs text-muted-foreground">Mínimo 6 caracteres</p>
          </div>

          <Button formAction={createFirstAdmin} className="w-full">
            Crear cuenta de administrador
          </Button>
        </form>

        <p className="text-center text-xs text-muted-foreground leading-relaxed">
          Después de esto, el resto de las cuentas se crean sólo por invitación.
        </p>
      </Card>
    </div>
  )
}
