import { Card } from "@/components/ui/card"
import { Loader2 } from "lucide-react"

export default function SignUpSuccessLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md space-y-6 p-8 text-center">
        <div className="flex justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
        <p className="text-sm text-muted-foreground">Cargando...</p>
      </Card>
    </div>
  )
}
