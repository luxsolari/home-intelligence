import { redirect } from "next/navigation"
import Link from "next/link"
import { signup } from "./actions"
import { isOnboardingComplete } from "@/lib/actions/user-count"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { DollarSign, AlertCircle } from "lucide-react"

const ERROR_MESSAGES: Record<string, string> = {
  invalid: "El código de invitación no es válido.",
  expired: "La invitación venció. Pedile una nueva al administrador.",
  redeemed: "Esa invitación ya fue usada.",
  revoked: "Esa invitación fue revocada.",
  email_mismatch: "Esa invitación es para otra dirección de email.",
  error: "No pudimos validar la invitación. Probá de nuevo en un momento.",
  datos: "Revisá los datos: falta algo o el formato no es válido.",
  registro: "No se pudo crear la cuenta. Probá de nuevo.",
}

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  // Before the first profile exists there is nobody to have issued an invite,
  // so the setup flow owns that case.
  if (!(await isOnboardingComplete())) {
    redirect("/auth/setup")
  }

  const params = await searchParams
  const errorMessage = params.error ? ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES.registro : null

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-8 p-6 sm:p-8">
        <div className="flex flex-col items-center space-y-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-income/10">
            <DollarSign className="h-6 w-6 text-income" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Crear cuenta</h1>
          <p className="text-sm text-muted-foreground">
            Necesitás un código de invitación para registrarte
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
            <Label htmlFor="invite_code">Código de invitación</Label>
            <Input
              id="invite_code"
              name="invite_code"
              type="text"
              placeholder="ABCDE-FGHJK-MNPQR"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="font-mono tracking-wider"
              required
            />
            <p className="text-xs text-muted-foreground">
              Te lo tiene que dar un administrador de la casa.
            </p>
          </div>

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
            <p className="text-xs text-muted-foreground">Minimo 6 caracteres</p>
          </div>

          <Button formAction={signup} className="w-full">
            Crear cuenta
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          Ya tenes cuenta?{" "}
          <Link href="/auth/login" className="font-medium text-foreground hover:underline">
            Ingresa aca
          </Link>
        </p>
      </Card>
    </div>
  )
}
