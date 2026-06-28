import Link from "next/link"
import { AlertCircle, ArrowLeft } from "lucide-react"
import { Header } from "@/components/layout/header"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { PortfolioDetailClient } from "@/components/activos/portfolio-detail-client"
import { getPortfolioDetail } from "@/lib/actions/accounts"
import { getTrackedCryptoOptions } from "@/lib/actions/crypto-prices"
import { getLatestExchangeRates } from "@/lib/actions/exchange-rates"

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function PortfolioDetailPage({ params }: PageProps) {
  const { id } = await params
  const [result, cryptoResult, ratesResult] = await Promise.all([
    getPortfolioDetail(id),
    getTrackedCryptoOptions(),
    getLatestExchangeRates(),
  ])

  // Estado de error: cartera no encontrada o fallo al cargar.
  if (!result.success || !result.data) {
    return (
      <div className="flex flex-col">
        <Header title="Cartera no encontrada" subtitle="Detalle de Cartera">
          <Button variant="outline" size="sm" asChild>
            <Link href="/activos">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Volver
            </Link>
          </Button>
        </Header>
        <div className="p-6">
          <Card className="border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <p className="text-red-900 dark:text-red-100">
                {result.error || "Error al cargar la cartera"}
              </p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  const { portfolio, assets, portfolioBalance, cashArs, deployedAmount } = result.data

  return (
    <PortfolioDetailClient
      portfolio={portfolio}
      assets={assets}
      portfolioBalance={portfolioBalance}
      cashArs={cashArs}
      deployedAmount={deployedAmount}
      cryptoPrices={cryptoResult.data}
      exchangeRates={ratesResult.data ?? []}
    />
  )
}
