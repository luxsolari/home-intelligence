import { Card } from "@/components/ui/card"

interface MonthlyCommitmentCardProps {
  monthlyOnlyCost: number
  annualsDueThisMonthCost: number
}

export function MonthlyCommitmentCard({ monthlyOnlyCost, annualsDueThisMonthCost }: MonthlyCommitmentCardProps) {
  const displayed = monthlyOnlyCost + annualsDueThisMonthCost

  return (
    <Card className="p-4">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Compromiso de este mes</p>
        <p className="privacy-sensitive font-mono text-2xl font-bold">
          ${displayed.toFixed(2)}{" "}
          <span className="text-sm font-normal text-muted-foreground">USD/mes</span>
        </p>
        {annualsDueThisMonthCost > 0 && (
          <p className="text-xs text-muted-foreground">incl. anuales con venc. este mes</p>
        )}
      </div>
    </Card>
  )
}
