"use client"

import { useState } from "react"
import { Card } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"

interface MonthlyCommitmentCardProps {
  monthlyOnlyCost: number
  annualsDueThisMonthCost: number
}

export function MonthlyCommitmentCard({ monthlyOnlyCost, annualsDueThisMonthCost }: MonthlyCommitmentCardProps) {
  const [includeAnnuals, setIncludeAnnuals] = useState(false)
  const displayed = includeAnnuals ? monthlyOnlyCost + annualsDueThisMonthCost : monthlyOnlyCost

  return (
    <Card className="p-4">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Compromiso Mensual</p>
          <div className="flex items-center gap-1.5 shrink-0">
            <Label htmlFor="include-annuals" className="text-xs text-muted-foreground cursor-pointer select-none">
              Anuales
            </Label>
            <Switch
              id="include-annuals"
              checked={includeAnnuals}
              onCheckedChange={setIncludeAnnuals}
              className="scale-75 origin-right"
            />
          </div>
        </div>
        <p className="privacy-sensitive font-mono text-2xl font-bold">
          ${displayed.toFixed(2)}{" "}
          <span className="text-sm font-normal text-muted-foreground">USD/mes</span>
        </p>
        {includeAnnuals && (
          <p className="text-xs text-muted-foreground">
            incl. anuales con venc. este mes
          </p>
        )}
      </div>
    </Card>
  )
}
