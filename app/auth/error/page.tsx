import Link from "next/link"

import { HomeIntelligenceMark } from "@/components/brand/home-intelligence-mark"
import { Button } from "@/components/ui/button"

export default function AuthErrorPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4 sm:p-6">
      <section className="w-full max-w-md space-y-8 border bg-card p-7 text-card-foreground sm:p-10">
        <HomeIntelligenceMark className="size-12" />

        <div className="space-y-2">
          <p className="font-mono text-[0.65rem] tracking-[0.2em] text-destructive uppercase">
            Error de autenticación
          </p>
          <h1 className="font-mono text-2xl font-bold tracking-tight">No pudimos ingresarte</h1>
          <p className="font-sans text-sm leading-relaxed text-muted-foreground">
            Hubo un problema al intentar ingresar. Revisá tus credenciales y probá de nuevo.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Button asChild variant="outline" className="flex-1">
            <Link href="/auth/sign-up">Tengo una invitación</Link>
          </Button>
          <Button asChild className="flex-1">
            <Link href="/auth/login">Volver a ingresar</Link>
          </Button>
        </div>
      </section>
    </main>
  )
}
