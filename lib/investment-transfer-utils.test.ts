import { describe, expect, it } from "vitest"
import {
  buildInvestmentAccountDeletionPlan,
  buildInvestmentTransferMetadata,
  getActiveInvestmentOperationAccounts,
  getUserSelectableTransactionCategories,
} from "./investment-transfer-utils"

describe("investment transfer helpers", () => {
  it("builds descriptive metadata for deposits created from Activos", () => {
    const metadata = buildInvestmentTransferMetadata({
      operation: "deposit",
      originName: "Santander Rio",
      destinationName: "Nexo",
      currency: "ARS",
      amount: 1_000_000,
      userNotes: null,
    })

    expect(metadata.description).toBe("Depósito a Nexo desde Santander Rio")
    expect(metadata.notes).toContain("Creado desde Activos")
    expect(metadata.notes).toContain("Origen: Santander Rio")
    expect(metadata.notes).toContain("Destino: Nexo")
    expect(metadata.notes).toContain("Monto: ARS 1.000.000,00")
  })

  it("preserves user notes while appending withdrawal details", () => {
    const metadata = buildInvestmentTransferMetadata({
      operation: "withdraw",
      originName: "Nexo",
      destinationName: "Mercado Pago",
      currency: "USD",
      amount: 250,
      userNotes: "Retiro parcial",
    })

    expect(metadata.description).toBe("Retiro de Nexo a Mercado Pago")
    expect(metadata.notes).toContain("Retiro parcial")
    expect(metadata.notes).toContain("Monto: USD 250,00")
  })

  it("hides system categories from manual transaction creation", () => {
    const visible = getUserSelectableTransactionCategories([
      { id: "normal", type: "transfer", is_system: false },
      { id: "system", type: "transfer", is_system: true },
      { id: "expense", type: "expense", is_system: false },
    ], "transfer")

    expect(visible.map((category) => category.id)).toEqual(["normal"])
  })

  it("keeps the existing system category visible only while editing that transaction", () => {
    const visible = getUserSelectableTransactionCategories(
      [
        { id: "normal", type: "transfer", is_system: false },
        { id: "system", type: "transfer", is_system: true },
      ],
      "transfer",
      "system",
    )

    expect(visible.map((category) => category.id)).toEqual(["normal", "system"])
  })

  it("exposes only active investment accounts for cash and asset operations", () => {
    const accounts = getActiveInvestmentOperationAccounts([
      { id: "active", type: "investment", is_active: true },
      { id: "closed", type: "investment", is_active: false },
      { id: "bank", type: "bank", is_active: true },
    ])

    expect(accounts.map((account) => account.id)).toEqual(["active"])
  })

  it("plans destructive deletion for every row tied to an investment account", () => {
    expect(buildInvestmentAccountDeletionPlan("account-1")).toEqual({
      transferAccountId: "account-1",
      transferDestinationAccountId: "account-1",
      movementAccountId: "account-1",
      assetAccountId: "account-1",
      accountId: "account-1",
    })
  })
})
