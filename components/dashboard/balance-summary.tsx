import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { BarChart3 } from "lucide-react"

interface BalanceSummaryProps {
  data: {
    year: number
    totalIncome: { ars: number; usd_oficial: number; usd_crypto: number }
    totalExpenses: { ars: number; usd_oficial: number; usd_crypto: number }
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
    balanceUsed: number
  }
}

export function BalanceSummary({ data }: BalanceSummaryProps) {
  const formatCurrency = (value: number, currency: "ARS" | "USD" = "ARS") => {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  return (
    <Card className="border border-border h-full flex flex-col">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="shrink-0 h-10 w-10 text-muted-foreground" />
          <CardTitle className="font-serif text-base font-bold">Balance Anual {data.year}</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="pt-0 flex flex-col flex-1">
        <div className="space-y-4">
          {/* Progress Bar */}
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-muted-foreground">Balance Utilizado</span>
              <span className="privacy-sensitive font-medium">{data.balanceUsed.toFixed(2)}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-expense transition-all"
                style={{ width: `${Math.min(data.balanceUsed, 100)}%` }}
              />
            </div>
          </div>

          {/* Summary Table */}
          <div className="space-y-2">
            <div className="grid grid-cols-4 gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span></span>
              <span className="text-right">ARS</span>
              <span className="text-right">USD Oficial</span>
              <span className="text-right">USD Crypto</span>
            </div>

            <div className="grid grid-cols-4 items-center gap-2 border-t border-border pt-2 text-sm">
              <span className="font-medium text-income">Ingresos</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.totalIncome.ars)}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.totalIncome.usd_oficial, "USD")}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.totalIncome.usd_crypto, "USD")}</span>
            </div>

            <div className="grid grid-cols-4 items-center gap-2 text-sm">
              <span className="font-medium text-expense">Gastos</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.totalExpenses.ars)}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.totalExpenses.usd_oficial, "USD")}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">
                {formatCurrency(data.totalExpenses.usd_crypto, "USD")}
              </span>
            </div>

            <div className="grid grid-cols-4 items-center gap-2 border-t border-border pt-2 text-sm font-bold">
              <span>Balance</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.balance.ars)}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.balance.usd_oficial, "USD")}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.balance.usd_crypto, "USD")}</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
