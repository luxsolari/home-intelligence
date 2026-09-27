import { redirect } from "next/navigation"
import Link from "next/link"

import { HomeIntelligenceMark } from "@/components/identity"
import { ThemeToggle } from "@/components/providers/preferences"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/text-fields"
import { Label } from "@/components/ui/choice-controls"
import { isOnboardingComplete } from "@/features/people/registration"
import { APP_VERSION } from "@/lib/changelog"
import { signup } from "@/features/people/auth-actions"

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
    <main className="flex min-h-screen items-center justify-center p-4 sm:p-6 lg:p-10">
      <section className="grid w-full max-w-5xl overflow-hidden border bg-card/95 text-card-foreground backdrop-blur-sm lg:min-h-[36rem] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col justify-between gap-8 border-b bg-background/80 p-7 sm:p-10 lg:border-r lg:border-b-0 lg:p-12">
          <HomeIntelligenceMark className="size-16 sm:size-20" />

          <div className="space-y-5">
            <h1 className="font-mono text-4xl leading-[0.94] font-bold tracking-[-0.06em] uppercase sm:text-5xl">
              <span className="block">Home</span>
              <span className="block text-primary">Intelligence</span>
            </h1>
            <p className="max-w-xs font-sans text-base leading-relaxed text-muted-foreground sm:text-lg">
              Se entra por invitación. Un administrador de la casa te da el código.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex shrink-0 items-center gap-3 font-mono text-[0.65rem] tracking-[0.2em] text-muted-foreground uppercase">
              <span>02 — Invitación</span>
              <span aria-hidden="true" className="h-px w-5 bg-border/40" />
              <span>v{APP_VERSION}</span>
            </div>
            <ThemeToggle compact />
          </div>
        </div>

        <div className="flex flex-col justify-center bg-card p-7 sm:p-10 lg:p-12">
          <div className="mb-8 space-y-2">
            <p className="font-mono text-[0.65rem] tracking-[0.2em] text-primary uppercase">
              Nueva cuenta
            </p>
            <h2 className="font-mono text-2xl font-bold tracking-tight">Crear cuenta</h2>
            <p className="font-sans text-sm text-muted-foreground">
              Completá tus datos con el código que te pasaron.
            </p>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mb-6 border border-destructive/50 bg-destructive/10 p-3 font-sans text-sm text-destructive"
            >
              <span className="mb-1 block font-mono text-[0.6rem] tracking-[0.2em] uppercase">
                No se pudo continuar
              </span>
              {errorMessage}
            </div>
          ) : null}

          <form className="space-y-5">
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
                className="font-mono tracking-[0.12em] uppercase"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="full_name">Nombre completo</Label>
              <Input id="full_name" name="full_name" type="text" placeholder="Juan Perez" required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" placeholder="tu@email.com" required />
              <p className="font-sans text-xs text-muted-foreground">
                Tiene que ser la dirección a la que te invitaron.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <Input id="password" name="password" type="password" required minLength={6} />
              <p className="font-sans text-xs text-muted-foreground">Mínimo 6 caracteres</p>
            </div>

            <Button formAction={signup} className="w-full">
              Crear cuenta
            </Button>
          </form>

          <p className="mt-8 text-center font-sans text-xs text-muted-foreground">
            ¿Ya tenés cuenta?{" "}
            <Link
              href="/auth/login"
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
            >
              Ingresá acá
            </Link>
          </p>
        </div>
      </section>
    </main>
  )
}
