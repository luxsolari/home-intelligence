"use client"

import { useState } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react"
import { cn, formatDateCompactAR } from "@/lib/utils"
import { deleteTransaction } from "@/lib/actions/transactions"
import type { Transaction, Category } from "@/lib/types"
import { TransactionForm } from "./transaction-form"
import { TransactionDetailsModal } from "./transaction-details-modal"

type TransactionWithCategory = Transaction & {
  category: { id: string; name: string; type: string; color: string; icon: string } | null
  creator: { full_name: string; avatar_color: string } | null
  updater: { full_name: string; avatar_color: string } | null
}

interface TransactionsTableProps {
  transactions: TransactionWithCategory[]
  categories: Category[]
  largeAmountThreshold?: number
}

export function TransactionsTable({ transactions, categories, largeAmountThreshold = 100000 }: TransactionsTableProps) {
  const [editingTransaction, setEditingTransaction] = useState<TransactionWithCategory | null>(null)
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionWithCategory | null>(null)

  // Helper function to calculate category spending for current month
  const getCategoryMonthSpending = (categoryId: string | null) => {
    if (!categoryId) return 0
    const currentDate = new Date()
    const currentYear = currentDate.getFullYear()
    const currentMonth = currentDate.getMonth() + 1
    
    return transactions
      .filter(t => t.category_id === categoryId && t.year === currentYear && t.month === currentMonth && t.transaction_type === "expense")
      .reduce((sum, t) => sum + Math.abs(t.amount_ars), 0)
  }

  // Get monthly budget for selected transaction's category
  const getMonthlyBudget = (categoryId: string | null) => {
    if (!categoryId) return null
    const category = categories.find(c => c.id === categoryId)
    return category?.monthly_budget || null
  }

  const formatCurrency = (value: number, currency: "ARS" | "USD" = "ARS") => {
    if (!value || value === 0) return "-"
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  const getTypeStyles = (type: string) => {
    switch (type) {
      case "income":
        return "bg-income/10 text-income border-income/20"
      case "expense":
        return "bg-expense/10 text-expense border-expense/20"
      case "transfer":
        return "bg-transfer/10 text-transfer border-transfer/20"
      default:
        return ""
    }
  }

  const getTypeLabel = (type: string) => {
    switch (type) {
      case "income":
        return "Ingreso"
      case "expense":
        return "Gasto"
      case "transfer":
        return "Transf."
      default:
        return type
    }
  }

  async function handleDelete(id: string) {
    if (confirm("¿Estás seguro de eliminar esta transacción?")) {
      await deleteTransaction(id)
    }
  }

  return (
    <>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[100px]">Fecha</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead>Categoría</TableHead>
              <TableHead className="w-[80px]">Tipo</TableHead>
              <TableHead className="text-right">ARS</TableHead>
              <TableHead className="text-right">USD Oficial</TableHead>
              <TableHead className="text-right">USD Crypto</TableHead>
              <TableHead className="w-[120px]">Creador</TableHead>
              <TableHead className="w-[120px]">Editor</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transactions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="h-24 text-center text-muted-foreground">
                  No hay transacciones registradas
                </TableCell>
              </TableRow>
            ) : (
              transactions.map((transaction) => (
                <TableRow key={transaction.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setSelectedTransaction(transaction)}>
                  <TableCell className="font-mono text-sm">{formatDateCompactAR(transaction.transaction_date, { includeTime: true })}</TableCell>
                  <TableCell className="privacy-sensitive font-medium">{transaction.description}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {transaction.category ? (
                        <Badge variant="outline" className="font-normal">
                          {transaction.category.name}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                      {transaction.transaction_type === "transfer" && transaction.category?.is_savings_transfer && (
                        <Badge variant="outline" className="text-xs">
                          🏦 Ahorros
                        </Badge>
                      )}
                      {transaction.transaction_type === "transfer" && transaction.is_balance_deducting && !transaction.category?.is_savings_transfer && (
                        <Badge variant="outline" className="text-xs">
                          📊 Impacta balance
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={cn("text-xs", getTypeStyles(transaction.transaction_type))}>
                      {getTypeLabel(transaction.transaction_type)}
                    </Badge>
                  </TableCell>
                  <TableCell
                    className={cn(
                      "privacy-sensitive text-right font-mono",
                      transaction.transaction_type === "income" && "text-income",
                      transaction.transaction_type === "expense" && "text-expense",
                      transaction.transaction_type === "transfer" && "text-transfer",
                    )}
                  >
                    {formatCurrency(transaction.amount_ars)}
                  </TableCell>
                  <TableCell className="privacy-sensitive text-right font-mono text-muted-foreground">
                    {formatCurrency(transaction.amount_usd_oficial, "USD")}
                  </TableCell>
                  <TableCell className="privacy-sensitive text-right font-mono text-muted-foreground">
                    {formatCurrency(transaction.amount_usd_crypto, "USD")}
                  </TableCell>
                  <TableCell>
                    {transaction.creator ? (
                      <Badge 
                        variant="outline" 
                        className="text-[10px] h-5 font-medium"
                        style={{ 
                          backgroundColor: `${transaction.creator.avatar_color}26`,
                          borderColor: transaction.creator.avatar_color,
                          color: transaction.creator.avatar_color 
                        }}
                      >
                        {transaction.creator.full_name}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {transaction.updater ? (
                      <Badge 
                        variant="outline" 
                        className="text-[10px] h-5 font-medium"
                        style={{ 
                          backgroundColor: `${transaction.updater.avatar_color}26`,
                          borderColor: transaction.updater.avatar_color,
                          color: transaction.updater.avatar_color 
                        }}
                      >
                        {transaction.updater.full_name}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                          <span className="sr-only">Acciones</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setEditingTransaction(transaction) }}>
                          <Pencil className="mr-2 h-4 w-4" />
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleDelete(transaction.id) }} className="text-destructive">
                          <Trash2 className="mr-2 h-4 w-4" />
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {editingTransaction && (
        <TransactionForm
          open={!!editingTransaction}
          onOpenChange={(open) => !open && setEditingTransaction(null)}
          categories={categories}
          transaction={editingTransaction}
        />
      )}

      <TransactionDetailsModal
        transaction={selectedTransaction}
        open={!!selectedTransaction}
        onOpenChange={(open) => !open && setSelectedTransaction(null)}
        largeAmountThreshold={largeAmountThreshold}        monthlyBudget={selectedTransaction ? getMonthlyBudget(selectedTransaction.category_id) : undefined}
        currentMonthSpending={selectedTransaction ? getCategoryMonthSpending(selectedTransaction.category_id) : undefined}      />
    </>
  )
}
