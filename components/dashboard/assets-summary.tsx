import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Wallet } from "lucide-react"

interface Asset {
  name: string
  amountUsd: number
  amountArs: number
}

interface AssetsSummaryProps {
  assets: Asset[]
}

export function AssetsSummary({ assets }: AssetsSummaryProps) {
  const formatCurrency = (value: number, currency: "ARS" | "USD" = "ARS") => {
    if (value === 0) return "-"
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  const totalUsd = assets.reduce((sum, asset) => sum + asset.amountUsd, 0)
  const totalArs = assets.reduce((sum, asset) => sum + asset.amountArs, 0)

  return (
    <Card className="border border-border h-full flex flex-col">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <Wallet className="shrink-0 h-10 w-10 text-muted-foreground" />
          <CardTitle className="font-serif text-base font-bold">Tenencias / Activos</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="pt-0 flex flex-col flex-1">
        <div className="space-y-2">
          {/* Header */}
          <div className="grid grid-cols-3 gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <span>Activo</span>
            <span className="text-right">USD</span>
            <span className="text-right">ARS</span>
          </div>

          {/* Assets */}
          {assets.map((asset) => (
            <div key={asset.name} className="grid grid-cols-3 items-center gap-2 text-sm">
              <span className="truncate">{asset.name}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(asset.amountUsd, "USD")}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(asset.amountArs)}</span>
            </div>
          ))}

          {/* Total */}
          <div className="grid grid-cols-3 items-center gap-2 border-t border-border pt-2 text-sm font-bold">
            <span>Total</span>
            <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(totalUsd, "USD")}</span>
            <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(totalArs)}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
