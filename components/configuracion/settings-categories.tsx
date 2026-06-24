"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { createCategory, updateCategory, deleteCategory, toggleCategoryActive } from "@/lib/actions/categories"
import type { Category, TransactionType } from "@/lib/types"
import type { Profile } from "@/lib/actions/profiles"
import { Loader2, Plus, Pencil, Trash2, Eye, EyeOff, Settings } from "lucide-react"
import { useRouter } from "next/navigation"
import { Switch } from "@/components/ui/switch"
import { getCategoryBadgeStyle, getStatusBadgeStyle, cn } from "@/lib/utils"
import { toast } from "sonner"

interface SettingsCategoriesProps {
  categories: Category[]
  usageCounts: Record<string, number>
  currentUserId: string
  isAdmin: boolean
  profiles: Profile[]
}

export function SettingsCategories({ categories, usageCounts, currentUserId, isAdmin, profiles }: SettingsCategoriesProps) {
  const profileMap = new Map(profiles.map((p) => [p.id, p.full_name]))
  const router = useRouter()
  const [loading, setLoading] = useState<string | null>(null)
  const [newName, setNewName] = useState("")
  const [newType, setNewType] = useState<TransactionType>("expense")
  const [newTransferDeducting, setNewTransferDeducting] = useState(false)
  const [newSavingsTransfer, setNewSavingsTransfer] = useState(false)
  const [newTransferDirection, setNewTransferDirection] = useState<"entrada" | "salida">("salida")
  const [newIsRecurring, setNewIsRecurring] = useState(false)
  const [newPaymentMethod, setNewPaymentMethod] = useState("")
  const [newIsTaxDeductible, setNewIsTaxDeductible] = useState(false)
  const [newIncomeSource, setNewIncomeSource] = useState("")
  const [newMonthlyBudget, setNewMonthlyBudget] = useState("")
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [editTransferDeducting, setEditTransferDeducting] = useState(false)
  const [editSavingsTransfer, setEditSavingsTransfer] = useState(false)
  const [editIsRecurring, setEditIsRecurring] = useState(false)
  const [editPaymentMethod, setEditPaymentMethod] = useState("")
  const [editIsTaxDeductible, setEditIsTaxDeductible] = useState(false)
  const [editIncomeSource, setEditIncomeSource] = useState("")
  const [editMonthlyBudget, setEditMonthlyBudget] = useState("")
  const [editTransferDirection, setEditTransferDirection] = useState<"entrada" | "salida" | "">("")
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null)
  const [defaultsEditId, setDefaultsEditId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const expenseCategories = categories.filter((c) => c.type === "expense")
  const incomeCategories = categories.filter((c) => c.type === "income")
  const transferCategories = categories.filter((c) => c.type === "transfer")

  const handleCreate = async () => {
    if (!newName.trim()) return
    setLoading("create")
    setError(null)
    const result = await createCategory(
      newName.trim(),
      newType,
      newType === "transfer" ? newTransferDeducting : false,
      newType === "transfer" ? newSavingsTransfer : false,
      newIsRecurring,
      newType !== "transfer" ? newPaymentMethod || null : null,
      newType !== "transfer" ? newIsTaxDeductible : false,
      newType === "income" ? newIncomeSource || null : null,
      newMonthlyBudget ? Number.parseFloat(newMonthlyBudget) : null,
      newType === "transfer" && (newTransferDeducting || newSavingsTransfer) ? newTransferDirection : null,
    )
    if (!result.success) setError(result.error || "Error al crear")
    else {
      setNewName("")
      setNewTransferDeducting(false)
      setNewSavingsTransfer(false)
      setNewTransferDirection("salida")
      setNewIsRecurring(false)
      setNewPaymentMethod("")
      setNewIsTaxDeductible(false)
      setNewIncomeSource("")
      setNewMonthlyBudget("")
      router.refresh()
    }
    setLoading(null)
  }

  const handleUpdate = async (id: string) => {
    if (!editName.trim()) return
    setLoading(id)
    setError(null)
    const categoryToUpdate = categories.find((c) => c.id === id)
    const result = await updateCategory(
      id,
      editName.trim(),
      categoryToUpdate?.type === "transfer" ? editTransferDeducting : undefined,
      categoryToUpdate?.type === "transfer" ? editSavingsTransfer : undefined,
      editIsRecurring,
      categoryToUpdate?.type !== "transfer" ? editPaymentMethod || null : undefined,
      categoryToUpdate?.type !== "transfer" ? editIsTaxDeductible : undefined,
      categoryToUpdate?.type === "income" ? editIncomeSource || null : undefined,
      editMonthlyBudget ? Number.parseFloat(editMonthlyBudget) : null,
      categoryToUpdate?.type === "transfer"
        ? (editTransferDirection as "entrada" | "salida" | null) || null
        : undefined,
    )
    if (!result.success) setError(result.error || "Error al actualizar")
    else {
      setEditId(null)
      setEditName("")
      router.refresh()
    }
    setLoading(null)
  }

  const handleDelete = async (id: string) => {
    setLoading(id)
    setError(null)
    const result = await deleteCategory(id)
    if (!result.success) {
      setError(result.error || "Error al eliminar")
    } else if (result.requested) {
      setDeleteTarget(null)
      toast.success("Solicitud enviada al administrador para su aprobación")
    } else {
      setDeleteTarget(null)
      router.refresh()
    }
    setLoading(null)
  }

  const handleToggle = async (id: string, isActive: boolean) => {
    setLoading(id)
    await toggleCategoryActive(id, !isActive)
    router.refresh()
    setLoading(null)
  }

  const renderGroup = (title: string, cats: Category[]) => (
    <div className="space-y-2">
      <h4 className="text-sm font-medium text-muted-foreground">{title}</h4>
      {cats.length === 0 ? (
        <p className="text-xs text-muted-foreground">Sin categorias</p>
      ) : (
        <div className="space-y-1">
          {cats.map((cat) => (
            <div
              key={cat.id}
              className={`flex items-center justify-between rounded-md border px-3 py-2 ${!cat.is_active ? "opacity-50" : ""}`}
            >
              <div className="flex items-center gap-3">
                {editId === cat.id ? (
                  <div className="flex items-center gap-2">
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="h-7 w-40 text-sm"
                      onKeyDown={(e) => e.key === "Enter" && handleUpdate(cat.id)}
                      autoFocus
                    />
                    {cat.type === "transfer" && (
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5 rounded-md border border-border/60 bg-muted/30 px-2 py-1">
                          <Switch
                            checked={editSavingsTransfer}
                            onCheckedChange={setEditSavingsTransfer}
                            className="scale-75"
                            id={`edit-savings-${cat.id}`}
                          />
                          <Label htmlFor={`edit-savings-${cat.id}`} className="text-xs cursor-pointer">
                            Reservas
                          </Label>
                        </div>
                        {!editSavingsTransfer && (
                          <Select
                            value={editTransferDeducting ? "yes" : "no"}
                            onValueChange={(value) => setEditTransferDeducting(value === "yes")}
                          >
                            <SelectTrigger className="h-7 w-[190px] text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="no">No impacta balance</SelectItem>
                              <SelectItem value="yes">Impacta balance</SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    )}
                    <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => handleUpdate(cat.id)} disabled={loading === cat.id}>
                      {loading === cat.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setEditId(null)}>
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{cat.name}</span>
                      {cat.type === "transfer" && (
                        <>
                          {cat.is_savings_transfer ? (
                            <Badge className={cn("text-[10px] h-5", getCategoryBadgeStyle())}>
                              Transferencia a reservas
                            </Badge>
                          ) : (
                            <Badge className={cn("text-[10px] h-5", getCategoryBadgeStyle())}>
                              {cat.balance_deducting_default
                                ? `Impacta balance · ${cat.default_transfer_direction === "entrada" ? "Entrada" : "Salida"}`
                                : "No impacta"}
                            </Badge>
                          )}
                        </>
                      )}
                      {!cat.is_active && <Badge className={cn("text-[10px] h-5", getStatusBadgeStyle("default"))}>Inactiva</Badge>}
                      {cat.is_system && <Badge variant="outline" className="h-5 text-[10px]">Sistema</Badge>}
                    </div>
                    {(cat.created_by || cat.updated_by) && (
                      <span className="text-[10px] text-muted-foreground">
                        {cat.created_by && `Creado por ${profileMap.get(cat.created_by) ?? "Sistema"}`}
                        {cat.updated_by && cat.updated_by !== cat.created_by && ` · Editado por ${profileMap.get(cat.updated_by) ?? "?"}`}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {editId !== cat.id && (
                <div className="flex items-center gap-1">
                  <span className="mr-2 text-xs text-muted-foreground">
                    {usageCounts[cat.id] || 0} tx
                  </span>
                    {!cat.is_system && <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0"
                      onClick={() => {
                        setEditId(cat.id)
                        setEditName(cat.name)
                        setEditTransferDeducting(!!cat.balance_deducting_default)
                        setEditSavingsTransfer(!!cat.is_savings_transfer)
                      }}
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>}
                    {!cat.is_system && <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0"
                      onClick={() => {
                        setDefaultsEditId(cat.id)
                        setEditName(cat.name)
                        setEditIsRecurring(!!cat.is_recurring)
                        setEditPaymentMethod(cat.default_payment_method || "")
                        setEditIsTaxDeductible(!!cat.is_tax_deductible)
                        setEditIncomeSource(cat.income_source_type || "")
                        setEditMonthlyBudget(cat.monthly_budget ? String(cat.monthly_budget) : "")
                        setEditTransferDirection(cat.default_transfer_direction || "")
                      }}
                      title="Editar valores por defecto"
                    >
                      <Settings className="h-3 w-3" />
                    </Button>}
                  {!cat.is_system && <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 p-0"
                    onClick={() => handleToggle(cat.id, cat.is_active)}
                    disabled={loading === cat.id}
                  >
                    {cat.is_active ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  </Button>}
                  {!cat.is_system && (isAdmin || cat.created_by === currentUserId) && (
                    <Dialog open={deleteTarget?.id === cat.id} onOpenChange={(open) => { if (!open) { setDeleteTarget(null); setError(null) } }}>
                      <DialogTrigger asChild>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                          onClick={() => { setDeleteTarget(cat); setError(null) }}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Eliminar categoría</DialogTitle>
                          <DialogDescription>
                            {usageCounts[cat.id]
                              ? `Esta categoría tiene ${usageCounts[cat.id]} transacciones asociadas. No se puede eliminar hasta reasignarlas.`
                              : `¿Estás seguro de eliminar "${cat.name}"? Esta acción no se puede deshacer.`}
                          </DialogDescription>
                        </DialogHeader>
                        {error && deleteTarget?.id === cat.id && (
                          <p className="text-sm text-destructive">{error}</p>
                        )}
                        <DialogFooter>
                          <Button variant="outline" onClick={() => { setDeleteTarget(null); setError(null) }}>Cancelar</Button>
                          {!usageCounts[cat.id] && (
                            <Button variant="destructive" onClick={() => handleDelete(cat.id)} disabled={loading === cat.id}>
                              {loading === cat.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                              Eliminar
                            </Button>
                          )}
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-serif text-lg font-semibold">Categorias</h3>
        <p className="text-sm text-muted-foreground">Administra las categorias de transacciones</p>
      </div>

      {/* Create new */}
      <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
        {/* Row 1: name + type */}
        <div className="flex items-end gap-3">
          <div className="flex-1 space-y-2">
            <Label htmlFor="new-cat-name">Nueva categoria</Label>
            <Input
              id="new-cat-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nombre..."
              onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            />
          </div>
          <div className="w-40 space-y-2">
            <Label>Tipo</Label>
            <Select
              value={newType}
              onValueChange={(v) => {
                setNewType(v as TransactionType)
                if (v !== "transfer") {
                  setNewTransferDeducting(false)
                  setNewSavingsTransfer(false)
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="expense">Gasto</SelectItem>
                <SelectItem value="income">Ingreso</SelectItem>
                <SelectItem value="transfer">Transferencia</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Row 2: transfer-specific options */}
        {newType === "transfer" && (
          <div className="flex flex-wrap items-end gap-3 rounded-md border border-dashed border-border/50 bg-muted/20 p-3">
            <div className="w-48 space-y-2">
              <Label htmlFor="new-savings-toggle">¿Es transferencia a reservas?</Label>
              <div className="flex h-10 items-center gap-2 rounded-md border bg-muted/30 px-3">
                <Switch
                  id="new-savings-toggle"
                  checked={newSavingsTransfer}
                  onCheckedChange={setNewSavingsTransfer}
                />
                <Label htmlFor="new-savings-toggle" className="cursor-pointer font-normal text-sm">
                  {newSavingsTransfer ? "Sí" : "No"}
                </Label>
              </div>
            </div>
            {!newSavingsTransfer && (
              <div className="w-48 space-y-2">
                <Label>Impacto en balance</Label>
                <Select
                  value={newTransferDeducting ? "yes" : "no"}
                  onValueChange={(value) => setNewTransferDeducting(value === "yes")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no">No impacta</SelectItem>
                    <SelectItem value="yes">Impacta</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {(newSavingsTransfer || newTransferDeducting) && (
              <div className="w-48 space-y-2">
                <Label>Dirección por defecto</Label>
                <Select
                  value={newTransferDirection}
                  onValueChange={(value) => setNewTransferDirection(value as "entrada" | "salida")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="salida">Salida (dinero saliente)</SelectItem>
                    <SelectItem value="entrada">Entrada (dinero entrante)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}


        {/* Default values for expense/income */}
        {newType !== "transfer" && (
          <div className="flex items-end gap-3 rounded-md border border-dashed border-border/50 bg-muted/20 p-3">
            <div className="w-40 space-y-2">
              <Label htmlFor="new-is-recurring">¿Recurrente?</Label>
              <div className="flex h-10 items-center gap-2 rounded-md border bg-muted/30 px-3">
                <Switch
                  id="new-is-recurring"
                  checked={newIsRecurring}
                  onCheckedChange={setNewIsRecurring}
                />
                <Label htmlFor="new-is-recurring" className="cursor-pointer font-normal text-sm">
                  {newIsRecurring ? "Sí" : "No"}
                </Label>
              </div>
            </div>
            <div className="flex-1 space-y-2">
              <Label htmlFor="new-payment-method">Medio de pago (default)</Label>
              <Input
                id="new-payment-method"
                value={newPaymentMethod}
                onChange={(e) => setNewPaymentMethod(e.target.value)}
                placeholder="Ej: VISA, Transferencia, Efectivo"
              />
            </div>
            <div className="w-40 space-y-2">
              <Label htmlFor="new-tax-deductible">¿Deducible?</Label>
              <div className="flex h-10 items-center gap-2 rounded-md border bg-muted/30 px-3">
                <Switch
                  id="new-tax-deductible"
                  checked={newIsTaxDeductible}
                  onCheckedChange={setNewIsTaxDeductible}
                />
                <Label htmlFor="new-tax-deductible" className="cursor-pointer font-normal text-sm">
                  {newIsTaxDeductible ? "Sí" : "No"}
                </Label>
              </div>
            </div>
            
            {newType === "income" && (
              <div className="w-48 space-y-2">
                <Label>Tipo de ingreso</Label>
                <Select value={newIncomeSource} onValueChange={setNewIncomeSource}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="salary">Salario</SelectItem>
                    <SelectItem value="freelance">Freelance</SelectItem>
                    <SelectItem value="investment">Inversión</SelectItem>
                    <SelectItem value="gift">Regalo</SelectItem>
                    <SelectItem value="other">Otro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex-1 space-y-2">
              <Label htmlFor="new-monthly-budget">Presupuesto mensual</Label>
              <Input
                id="new-monthly-budget"
                type="number"
                value={newMonthlyBudget}
                onChange={(e) => setNewMonthlyBudget(e.target.value)}
                placeholder="Ej: 50000 (opcional)"
                min="0"
                step="1000"
              />
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <Button onClick={handleCreate} disabled={loading === "create" || !newName.trim()}>
            {loading === "create" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
            Crear
          </Button>
        </div>
      </div>

      {error && !deleteTarget && (
        <p className="text-sm text-destructive">{error}</p>
      )}

      {/* Existing categories by type */}
      <div className="space-y-6">
        {renderGroup("Gastos", expenseCategories)}
        {renderGroup("Ingresos", incomeCategories)}
        {transferCategories.length > 0 && renderGroup("Transferencias", transferCategories)}
      </div>

      {/* Defaults Edit Dialog */}
      {defaultsEditId && (
        <Dialog open={!!defaultsEditId} onOpenChange={(open) => !open && setDefaultsEditId(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Valores por defecto - {categories.find((c) => c.id === defaultsEditId)?.name}</DialogTitle>
              <DialogDescription>
                Define los valores por defecto para las transacciones de esta categoría
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {/* Recurring */}
              <div className="flex items-center justify-between">
                <Label htmlFor={`defaults-recurring-${defaultsEditId}`}>Transacciones recurrentes</Label>
                <Switch
                  id={`defaults-recurring-${defaultsEditId}`}
                  checked={editIsRecurring}
                  onCheckedChange={setEditIsRecurring}
                />
              </div>

              {/* Payment Method */}
              {categories.find((c) => c.id === defaultsEditId)?.type !== "transfer" && (
                <div className="space-y-2">
                  <Label htmlFor={`defaults-payment-${defaultsEditId}`}>Medio de pago por defecto</Label>
                  <Input
                    id={`defaults-payment-${defaultsEditId}`}
                    value={editPaymentMethod}
                    onChange={(e) => setEditPaymentMethod(e.target.value)}
                    placeholder="Ej: VISA, Transferencia, Efectivo"
                  />
                </div>
              )}

              {/* Tax Deductible */}
              {categories.find((c) => c.id === defaultsEditId)?.type !== "transfer" && (
                <div className="flex items-center justify-between">
                  <Label htmlFor={`defaults-tax-${defaultsEditId}`}>Deducible de impuestos</Label>
                  <Switch
                    id={`defaults-tax-${defaultsEditId}`}
                    checked={editIsTaxDeductible}
                    onCheckedChange={setEditIsTaxDeductible}
                  />
                </div>
              )}

              {/* Income Source Type */}
              {categories.find((c) => c.id === defaultsEditId)?.type === "income" && (
                <div className="space-y-2">
                  <Label htmlFor={`defaults-income-${defaultsEditId}`}>Tipo de ingreso</Label>
                  <Select value={editIncomeSource || "none"} onValueChange={(val) => setEditIncomeSource(val === "none" ? "" : val)}>
                    <SelectTrigger id={`defaults-income-${defaultsEditId}`}>
                      <SelectValue placeholder="Seleccionar..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sin especificar</SelectItem>
                      <SelectItem value="salary">Salario</SelectItem>
                      <SelectItem value="freelance">Freelance</SelectItem>
                      <SelectItem value="investment">Inversión</SelectItem>
                      <SelectItem value="gift">Regalo</SelectItem>
                      <SelectItem value="other">Otro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Transfer direction default */}
              {categories.find((c) => c.id === defaultsEditId)?.type === "transfer" &&
                categories.find((c) => c.id === defaultsEditId)?.balance_deducting_default && (
                <div className="space-y-2">
                  <Label htmlFor={`defaults-transfer-dir-${defaultsEditId}`}>Dirección por defecto</Label>
                  <Select
                    value={editTransferDirection || "salida"}
                    onValueChange={(val) => setEditTransferDirection(val as "entrada" | "salida")}
                  >
                    <SelectTrigger id={`defaults-transfer-dir-${defaultsEditId}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="salida">Salida (dinero saliente)</SelectItem>
                      <SelectItem value="entrada">Entrada (dinero entrante)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Monthly Budget */}
              {categories.find((c) => c.id === defaultsEditId)?.type !== "transfer" && (
                <div className="space-y-2">
                  <Label htmlFor={`defaults-budget-${defaultsEditId}`}>Presupuesto mensual (ARS)</Label>
                  <Input
                    id={`defaults-budget-${defaultsEditId}`}
                    type="number"
                    value={editMonthlyBudget}
                    onChange={(e) => setEditMonthlyBudget(e.target.value)}
                    placeholder="Ej: 50000 (dejar vacío para sin límite)"
                    min="0"
                    step="1000"
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setDefaultsEditId(null)}>
                Cancelar
              </Button>
              <Button
                onClick={() => {
                  handleUpdate(defaultsEditId)
                  setDefaultsEditId(null)
                }}
                disabled={loading === defaultsEditId}
              >
                {loading === defaultsEditId && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Guardar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

function Save(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" />
      <path d="M7 3v4a1 1 0 0 0 1 1h7" />
    </svg>
  )
}
