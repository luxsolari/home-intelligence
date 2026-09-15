import Link from "next/link"

import { HomeIntelligenceMark } from "@/components/brand/home-intelligence-mark"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { isOnboardingComplete } from "@/lib/actions/user-count"
import { APP_VERSION } from "@/lib/changelog"
import { login } from "./actions"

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

          {!onboardingComplete ? (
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
