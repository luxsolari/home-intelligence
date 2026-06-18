"use client"

import { useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Plus, Loader2 } from "lucide-react"
import { createAccount, updateAccount } from "@/lib/actions/accounts"
import { logClientError } from "@/lib/server-error-utils"
import type { Account } from "@/lib/types"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"

interface PortfolioFormProps {
  account?: Account
  trigger?: React.ReactNode
}

export function PortfolioForm({ account, trigger }: PortfolioFormProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [selectedCurrency, setSelectedCurrency] = useState<Account["currency"]>(account?.currency ?? "ARS")

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setIsSubmitting(true)

    const formData = new FormData(e.currentTarget)
    const data = {
      name:                 formData.get("name") as string,
      type:                 "investment" as const,
      currency:             selectedCurrency,
      initial_balance:      0,
      initial_balance_date: new Date().toISOString().split("T")[0],
      impacts_balance:      true,
      color:                formData.get("color") as string || "#7c3aed",
      icon:                 "trending-up",
      is_active:            true,
      notes:                (formData.get("notes") as string) || null,
    }

    try {
      const result = account
        ? await updateAccount(account.id, data)
        : await createAccount(data)

      if (result.success) {
        const isPending = "pending" in result && result.pending
        setOpen(false)
        router.refresh()
        toast({
          title: isPending ? "Solicitud enviada" : account ? "Cartera actualizada" : "Cartera creada",
          description: isPending
            ? "La edición quedó pendiente de aprobación"
            : account
              ? "La cartera se actualizó correctamente"
              : "La cartera se creó correctamente",
        })
      } else {
        toast({ title: "Error", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error submitting portfolio:", error)
      toast({ title: "Error", description: "Ocurrió un error inesperado", variant: "destructive" })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline">
            <Plus className="mr-2 h-4 w-4" />
            Nueva Cartera
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{account ? "Editar Cartera" : "Nueva Cartera de Inversión"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Nombre</Label>
            <Input
              id="name"
              name="name"
              defaultValue={account?.name}
              placeholder="Balanz, IOL, Lemon..."
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="currency">Moneda base</Label>
              <Select
                name="currency"
                value={selectedCurrency}
                onValueChange={(v) => setSelectedCurrency(v as Account["currency"])}
              >
                <SelectTrigger id="currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ARS">ARS</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="color">Color</Label>
              <Input
                id="color"
                name="color"
                type="color"
                defaultValue={account?.color ?? "#7c3aed"}
                className="h-10 w-full cursor-pointer rounded-md border p-1"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Notas</Label>
            <Textarea
              id="notes"
              name="notes"
              defaultValue={account?.notes ?? ""}
              placeholder="Broker, plataforma, estrategia..."
              rows={2}
            />
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {account ? "Guardar cambios" : "Crear cartera"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
