import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { CreatorBadge } from "@/components/ui/creator-badge"
import { Receipt, ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { cn } from "@/lib/utils"

interface Transaction {
  id: string
  description: string
  category: string
  amount: number
  type: "expense" | "income" | "transfer"
  date: string
  creator?: { full_name: string; avatar_color: string } | null
}

interface RecentTransactionsProps {
  transactions: Transaction[]
}

export function RecentTransactions({ transactions }: RecentTransactionsProps) {
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  const formatDate = (dateStr: string) => {
    const [year, month, day] = dateStr.split("-").map((part) => Number.parseInt(part, 10))
    const date = new Date(year, (month || 1) - 1, day || 1)
    return date.toLocaleDateString("es-AR", { day: "2-digit", month: "short" })
  }

  const getTypeColor = (type: string) => {
    switch (type) {
      case "income":
        return "text-income"
      case "expense":
        return "text-expense"
      case "transfer":
        return "text-transfer"
      default:
        return "text-foreground"
    }
  }

  const getTypePrefix = (type: string) => {
    switch (type) {
      case "income":
        return "+"
      case "expense":
        return "-"
      default:
        return ""
    }
  }

  return (
    <Card className="border border-border">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="font-serif text-base font-bold">Últimas Transacciones</CardTitle>
        </div>
        <Button variant="ghost" size="sm" className="text-xs" asChild>
          <Link href="/transacciones">
            Ver todas
            <ArrowRight className="ml-1 h-3 w-3" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="pt-0">
        {transactions.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No hay transacciones recientes</p>
        ) : (
          <div className="space-y-3">
            {transactions.map((transaction) => (
              <div key={transaction.id} className="flex items-center justify-between py-2">
                <div className="flex items-center gap-3">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium">{transaction.description}</span>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs font-normal">
                        {transaction.category}
                      </Badge>
                      <span className="text-xs text-muted-foreground">{formatDate(transaction.date)}</span>
                      {transaction.creator && (
                        <CreatorBadge
                          name={transaction.creator.full_name}
                          color={transaction.creator.avatar_color}
                          showName={false}
                          size="sm"
                        />
                      )}
                    </div>
                  </div>
                </div>
                <span className={cn("font-mono text-sm font-medium", getTypeColor(transaction.type))}>
                  {getTypePrefix(transaction.type)}
                  {formatCurrency(Math.abs(transaction.amount))}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
