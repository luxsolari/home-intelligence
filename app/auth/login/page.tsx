import Link from "next/link"

import { HomeIntelligenceMark } from "@/components/identity"
import { ThemeToggle } from "@/components/providers/preferences"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/text-fields"
import { Label } from "@/components/ui/choice-controls"
import { isOnboardingComplete } from "@/features/people/registration"
import { DEMO_ACCOUNTS, isDemoMode } from "@/lib/demo"
import { APP_VERSION } from "@/lib/changelog"
import { login } from "@/features/people/auth-actions"

export default async function LoginPage() {
  const onboardingComplete = await isOnboardingComplete()
  const displayName = "Home Intelligence"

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
              Finanzas del hogar, bajo control.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex shrink-0 items-center gap-3 font-mono text-[0.65rem] tracking-[0.2em] text-muted-foreground uppercase">
              <span>01 — Acceso seguro</span>
              <span aria-hidden="true" className="h-px w-5 bg-border/40" />
              <span>v{APP_VERSION}</span>
            </div>
            <ThemeToggle compact />
          </div>
        </div>

        <div className="flex flex-col justify-center bg-card p-7 sm:p-10 lg:p-12">
          <div className="mb-8 space-y-2">
            <p className="font-mono text-[0.65rem] tracking-[0.2em] text-primary uppercase">{displayName}</p>
            <h2 className="font-mono text-2xl font-bold tracking-tight">Iniciar sesión</h2>
            <p className="font-sans text-sm text-muted-foreground">Ingresa con tu cuenta para continuar.</p>
          </div>

          {isDemoMode() ? (
            <div className="mb-6 border-2 border-[#8a0303] bg-[#8a0303]/5 p-4">
              <p className="font-mono text-[0.65rem] font-bold tracking-[0.2em] text-[#8a0303] uppercase">
                Demo — entrá con una de estas cuentas
              </p>
              <div className="mt-3 space-y-3">
                {DEMO_ACCOUNTS.map((account) => (
                  <div key={account.email} className="border-l-2 border-[#8a0303]/40 pl-3">
                    <p className="font-mono text-xs font-medium text-foreground">{account.name}</p>
                    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 font-mono text-sm">
                      <dt className="text-muted-foreground">Email</dt>
                      <dd className="font-medium text-foreground break-all">{account.email}</dd>
                      <dt className="text-muted-foreground">Clave</dt>
                      <dd className="font-medium text-foreground">{account.password}</dd>
                    </dl>
                    <p className="mt-1 font-sans text-xs leading-relaxed text-muted-foreground">
                      {account.blurb}
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-3 font-sans text-xs leading-relaxed text-muted-foreground">
                Los datos se restauran a su estado original cada hora, así que podés
                probar lo que quieras.
              </p>
            </div>
          ) : null}

          <form className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" placeholder="tu@email.com" required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <Input id="password" name="password" type="password" required />
            </div>

            <Button formAction={login} className="w-full">
              Ingresar
            </Button>
          </form>

          {isDemoMode() ? null : !onboardingComplete ? (
            <p className="mt-8 text-center font-sans text-xs text-muted-foreground">
              ¿Primera vez?{" "}
              <Link href="/auth/sign-up" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
                Crear cuenta de administrador
              </Link>
            </p>
          ) : (
            <p className="mt-8 text-center font-sans text-xs text-muted-foreground">
              ¿No tienes cuenta?{" "}
              <Link href="/auth/sign-up" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
                Crear cuenta
              </Link>
            </p>
          )}
        </div>
      </section>
    </main>
  )
}
