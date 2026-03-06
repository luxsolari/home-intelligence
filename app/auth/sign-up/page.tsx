import { signup } from "./actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { DollarSign } from "lucide-react"
import Link from "next/link"

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ initial_role?: string }>
}) {
  const params = await searchParams
  const initialRole = params.initial_role === "viewer" ? "viewer" : "member"

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md space-y-8 p-8">
        <div className="flex flex-col items-center space-y-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-income/10">
            <DollarSign className="h-6 w-6 text-income" />
          </div>
          <h1 className="font-serif text-2xl font-bold tracking-tight">Crear cuenta</h1>
          <p className="text-sm text-muted-foreground">Registrate para acceder a la aplicacion</p>
        </div>

        <form className="space-y-4">
          <input type="hidden" name="initial_role" value={initialRole} />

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
