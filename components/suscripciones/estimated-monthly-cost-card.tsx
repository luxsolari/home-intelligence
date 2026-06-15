"use client"

import { useState } from "react"
import { Card } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"

interface EstimatedMonthlyCostCardProps {
  monthlyOnlyCost: number
  estimatedMonthlyCost: number
}

export function EstimatedMonthlyCostCard({ monthlyOnlyCost, estimatedMonthlyCost }: EstimatedMonthlyCostCardProps) {
  const [includeAnnuals, setIncludeAnnuals] = useState(false)
  const displayed = includeAnnuals ? estimatedMonthlyCost : monthlyOnlyCost

  return (
    <Card className="p-4">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Costo Mensual Est.</p>
          <div className="flex items-center gap-1.5 shrink-0">
            <Label htmlFor="est-include-annuals" className="text-xs text-muted-foreground cursor-pointer select-none">
              Anuales
            </Label>
            <Switch
              id="est-include-annuals"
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
          <p className="text-xs text-muted-foreground">incl. anuales prorrateados</p>
        )}
      </div>
    </Card>
  )
}
