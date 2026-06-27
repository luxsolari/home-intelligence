"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Header } from "@/components/layout/header"
import { PortfolioHealthCard } from "@/components/activos/portfolio-health-card"
import { AssetsSection } from "@/components/activos/assets-section"
import { AssetFormPanel } from "@/components/activos/asset-form-panel"
import { RebalanceMode } from "@/components/activos/rebalance-mode"
import { PortfolioDetailMenu } from "@/components/activos/portfolio-detail-menu"
import { deleteAsset } from "@/lib/actions/assets"
import {
  closePortfolio,
  deletePortfolio,
  updateAssetAllocations,
  updatePortfolioBalance,
} from "@/lib/actions/accounts"
import { logClientError } from "@/lib/server-error-utils"
import { useToast } from "@/hooks/use-toast"
import type { Account, Asset, CryptoPrice, ExchangeRate } from "@/lib/types"

interface PortfolioDetailClientProps {
  portfolio: Account
  assets: Asset[]
  portfolioBalance: number
  deployedAmount: number
  exchangeRate?: number
  cryptoPrices?: CryptoPrice[]
  exchangeRates?: ExchangeRate[]
}

export function PortfolioDetailClient({
  portfolio,
  assets,
  portfolioBalance,
  deployedAmount,
  exchangeRate = 1,
  cryptoPrices,
  exchangeRates,
}: PortfolioDetailClientProps) {
  const router = useRouter()
  const { toast } = useToast()

  const [assetFormOpen, setAssetFormOpen] = useState(false)
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null)
  const [rebalanceOpen, setRebalanceOpen] = useState(false)
  const [closeDialogOpen, setCloseDialogOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [processingLifecycle, setProcessingLifecycle] = useState(false)

  // Abre el panel en modo creación.
  function handleAddAsset() {
    setSelectedAsset(null)
    setAssetFormOpen(true)
  }

  // Abre el panel en modo edición con el activo precargado.
  function handleEditAsset(asset: Asset) {
    setSelectedAsset(asset)
    setAssetFormOpen(true)
  }

  // Elimina (o solicita eliminar) un activo y recarga los datos de la cartera.
  async function handleDeleteAsset(id: string) {
    try {
      const result = await deleteAsset(id)
      if (result.success) {
        toast({
          title: result.pending ? "Solicitud enviada" : "Activo eliminado",
          description: result.pending
            ? "Un administrador debe aprobar la eliminación."
            : "El activo se eliminó correctamente.",
        })
        router.refresh()
      } else {
        toast({
          title: "Error",
          description: result.error ?? "No se pudo eliminar el activo",
          variant: "destructive",
        })
      }
    } catch (error) {
      logClientError("Error deleting asset from portfolio detail:", error)
      toast({
        title: "Error",
        description: "Ocurrió un error inesperado",
        variant: "destructive",
      })
    }
  }

  // Guarda el nuevo efectivo disponible (initial_balance) de la cartera.
  async function handleSaveBalance(balance: number) {
    try {
      const result = await updatePortfolioBalance(portfolio.id, balance)
      if (result.success) {
        toast({
          title: "Saldo actualizado",
          description: "El efectivo disponible se actualizó correctamente.",
        })
        router.refresh()
      } else {
        toast({
          title: "Error",
          description: result.error ?? "No se pudo actualizar el saldo",
          variant: "destructive",
        })
      }
    } catch (error) {
      logClientError("Error updating portfolio balance:", error)
      toast({
        title: "Error",
        description: "Ocurrió un error inesperado",
        variant: "destructive",
      })
    }
  }

  // Cierra el panel de formulario y recarga los datos de la cartera.
  function handleFormClose(open: boolean) {
    setAssetFormOpen(open)
    if (!open) {
      setSelectedAsset(null)
      router.refresh()
    }
  }

  // Actualiza de forma atómica los montos de todos los activos según las
  // nuevas asignaciones porcentuales definidas en el modo rebalanceo.
  async function handleRebalanceSave(allocations: Record<string, number>) {
    try {
      const result = await updateAssetAllocations(portfolio.id, allocations)
      if (result.success) {
        toast({
          title: "Portafolio rebalanceado",
          description: "La distribución se actualizó correctamente.",
        })
        setRebalanceOpen(false)
        router.refresh()
      } else {
        toast({
          title: "Error",
          description: result.error ?? "No se pudo rebalancear la cartera",
          variant: "destructive",
        })
      }
    } catch (error) {
      logClientError("Error rebalancing portfolio:", error)
      toast({
        title: "Error",
        description: "Ocurrió un error inesperado",
        variant: "destructive",
      })
    }
  }

  // Abre el diálogo de confirmación para cerrar la cartera.
  function handleCloseClick() {
    setCloseDialogOpen(true)
  }

  // Cierra la cartera (is_active = false): conserva el historial pero deshabilita la edición.
  async function handleConfirmClose() {
    setProcessingLifecycle(true)
    try {
      const result = await closePortfolio(portfolio.id)
      if (result.success) {
        toast({
          title: "Cartera cerrada",
          description: "La cartera se cerró correctamente. El historial se conserva.",
        })
        setCloseDialogOpen(false)
        router.push("/activos")
      } else {
        toast({
          title: "Error",
          description: result.error ?? "No se pudo cerrar la cartera",
          variant: "destructive",
        })
      }
    } catch (error) {
      logClientError("Error closing portfolio:", error)
      toast({
        title: "Error",
        description: "Ocurrió un error inesperado",
        variant: "destructive",
      })
    } finally {
      setProcessingLifecycle(false)
    }
  }

  // Abre el diálogo de confirmación para eliminar la cartera.
  function handleDeleteClick() {
    setDeleteDialogOpen(true)
  }

  // Elimina la cartera de forma permanente y vuelve al listado de activos.
  async function handleConfirmDelete() {
    setProcessingLifecycle(true)
    try {
      const result = await deletePortfolio(portfolio.id)
      if (result.success) {
        toast({
          title: "Cartera eliminada",
          description: "La cartera se eliminó correctamente.",
        })
        setDeleteDialogOpen(false)
        router.push("/activos")
      } else {
        toast({
          title: "Error",
          description: result.error ?? "No se pudo eliminar la cartera",
          variant: "destructive",
        })
      }
    } catch (error) {
      logClientError("Error deleting portfolio:", error)
      toast({
        title: "Error",
        description: "Ocurrió un error inesperado",
        variant: "destructive",
      })
    } finally {
      setProcessingLifecycle(false)
    }
  }

  return (
    <div className="flex flex-col">
      <Header title={portfolio.name} subtitle="Detalle de Cartera">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/activos">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Volver
            </Link>
          </Button>
          <PortfolioDetailMenu
            onRebalanceClick={() => setRebalanceOpen(true)}
            onCloseClick={handleCloseClick}
            onDeleteClick={handleDeleteClick}
          />
        </div>
      </Header>

      <div className="space-y-6 p-6">
      <PortfolioHealthCard
        portfolioBalance={portfolioBalance}
        deployedAmount={deployedAmount}
        exchangeRate={exchangeRate}
        onEditBalance={handleSaveBalance}
      />

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Activos</h2>
        <Button size="sm" onClick={handleAddAsset}>
          <Plus className="mr-2 h-4 w-4" />
          Agregar Activo
        </Button>
      </div>

      <AssetsSection assets={assets} onEdit={handleEditAsset} onDelete={handleDeleteAsset} />

      <AssetFormPanel
        asset={selectedAsset ?? undefined}
        accountId={portfolio.id}
        open={assetFormOpen}
        onOpenChange={handleFormClose}
        cryptoPrices={cryptoPrices}
        exchangeRates={exchangeRates}
      />

        <RebalanceMode
          assets={assets}
          portfolioTotal={portfolioBalance}
          open={rebalanceOpen}
          onOpenChange={setRebalanceOpen}
          onSave={handleRebalanceSave}
        />

        <AlertDialog
          open={closeDialogOpen}
          onOpenChange={(open) => {
            if (open) setCloseDialogOpen(true)
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Cerrar cartera?</AlertDialogTitle>
              <AlertDialogDescription>
                La cartera <strong>{portfolio.name}</strong> conservará todo su historial,
                pero dejará de aceptar nuevos movimientos.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel
                disabled={processingLifecycle}
                onClick={() => setCloseDialogOpen(false)}
              >
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={(event) => {
                  event.preventDefault()
                  void handleConfirmClose()
                }}
                disabled={processingLifecycle}
              >
                {processingLifecycle ? "Cerrando..." : "Cerrar cartera"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog
          open={deleteDialogOpen}
          onOpenChange={(open) => {
            if (open) setDeleteDialogOpen(true)
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Eliminar cartera?</AlertDialogTitle>
              <AlertDialogDescription>
                Esta acción no se puede deshacer. Se eliminará permanentemente la cartera{" "}
                <strong>{portfolio.name}</strong>. Los activos vinculados quedarán sin
                cartera asignada.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel
                disabled={processingLifecycle}
                onClick={() => setDeleteDialogOpen(false)}
              >
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={(event) => {
                  event.preventDefault()
                  void handleConfirmDelete()
                }}
                disabled={processingLifecycle}
              >
                {processingLifecycle ? "Eliminando..." : "Eliminar"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  )
}
