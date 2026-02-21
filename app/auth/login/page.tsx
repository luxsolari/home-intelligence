import { login } from "./actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { DollarSign } from "lucide-react"
import { getSetting } from "@/lib/actions/settings"
import { isOnboardingComplete } from "@/lib/actions/user-count"
import Link from "next/link"

export default async function LoginPage() {
  const [appName, onboardingComplete] = await Promise.all([
    getSetting("app_name"),
    isOnboardingComplete()
  ])

  const displayName = appName || "Finanzas Familiares"

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md space-y-8 p-8">
        <div className="flex flex-col items-center space-y-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-income/10">
            <DollarSign className="h-6 w-6 text-income" />
          </div>
          <h1 className="font-serif text-2xl font-bold tracking-tight">{displayName}</h1>
          <p className="text-sm text-muted-foreground">Ingresa con tu cuenta para continuar</p>
        </div>

        <form className="space-y-4">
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
          <p className="text-center text-xs text-muted-foreground">
            Primera vez?{" "}
            <Link href="/auth/sign-up" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
              Crear cuenta de administrador
            </Link>
          </p>
        ) : (
          <p className="text-center text-xs text-muted-foreground">
            ¿No tienes cuenta?{" "}
            <Link href="/auth/sign-up" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
              Crear cuenta
            </Link>
          </p>
        )}
      </Card>
    </div>
  )
}
