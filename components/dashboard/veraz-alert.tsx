import { Card, CardContent } from "@/components/ui/card"
import { AlertTriangle, CheckCircle } from "lucide-react"
import { cn } from "@/lib/utils"

interface VerazAlertProps {
  lastCheck: string
  daysUntilNext: number
}

export function VerazAlert({ lastCheck, daysUntilNext }: VerazAlertProps) {
  const isUrgent = daysUntilNext <= 30
  const isWarning = daysUntilNext <= 60 && daysUntilNext > 30

  return (
    <Card
      className={cn(
        "border",
        isUrgent && "border-expense bg-expense/5",
        isWarning && "border-primary/40 bg-primary/5",
        !isUrgent && !isWarning && "border-border",
      )}
    >
      <CardContent className="flex items-center justify-between p-4">
        <div className="flex items-center gap-3">
          {isUrgent ? (
            <AlertTriangle className="h-5 w-5 text-expense" />
          ) : (
            <CheckCircle className="h-5 w-5 text-muted-foreground" />
          )}
          <div>
            <p className="text-sm font-medium">Próximo Veraz Gratuito</p>
            <p className="text-xs text-muted-foreground">Último: {lastCheck}</p>
          </div>
        </div>
        <div className="text-right">
          <p
            className={cn("font-serif text-2xl font-bold", isUrgent && "text-expense", isWarning && "text-primary")}
          >
            {daysUntilNext}
          </p>
          <p className="text-xs text-muted-foreground">días</p>
        </div>
      </CardContent>
    </Card>
  )
}
