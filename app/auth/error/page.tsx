import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { AlertCircle } from "lucide-react"
import Link from "next/link"

export default function AuthErrorPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md space-y-6 p-8 text-center">
        <div className="flex justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-expense/10">
            <AlertCircle className="h-8 w-8 text-expense" />
          </div>
        </div>

        <div className="space-y-2">
          <h1 className="font-serif text-2xl font-bold">Error de autenticacion</h1>
          <p className="text-sm text-muted-foreground">
            Hubo un problema al intentar ingresar. Verifica tus credenciales e intenta nuevamente.
          </p>
        </div>

        <div className="flex gap-3 pt-4">
          <Button asChild variant="outline" className="flex-1">
            <Link href="/auth/sign-up">Crear cuenta</Link>
          </Button>
          <Button asChild className="flex-1">
            <Link href="/auth/login">Volver al login</Link>
          </Button>
        </div>
      </Card>
    </div>
  )
}
