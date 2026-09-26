import { describe, expect, it } from "vitest"
import {
  buildInvestmentAccountDeletionPlan,
  buildInvestmentTransferMetadata,
  computeAccountCash,
  getActiveInvestmentOperationAccounts,
  getInvestmentTransferUserNotes,
  getUserSelectableTransactionCategories,
  isAssetLinkedCardMovement,
  isInvestmentSystemTransactionCategory,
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
    expect(getInvestmentTransferUserNotes(metadata.notes)).toBe("Retiro parcial")
  })

  it("does not duplicate generated transfer details when editing a transfer without user notes", () => {
    const metadata = buildInvestmentTransferMetadata({
      operation: "between",
      originName: "Binance",
      destinationName: "Nexo",
      currency: "USD",
      amount: 75,
      userNotes: null,
    })

    expect(getInvestmentTransferUserNotes(metadata.notes)).toBe("")
  })

  it("hides only investment system categories from manual transaction creation", () => {
    const visible = getUserSelectableTransactionCategories([
      { id: "normal", type: "transfer", is_system: false },
      { id: "own", type: "transfer", is_system: true, links_to_account_type: null, links_to_destination_account_type: null },
      { id: "to-reserve", type: "transfer", is_system: true, links_to_account_type: null, links_to_destination_account_type: "savings" },
      { id: "from-reserve", type: "transfer", is_system: true, links_to_account_type: "savings", links_to_destination_account_type: null },
      { id: "to-investment", type: "transfer", is_system: true, links_to_account_type: null, links_to_destination_account_type: "investment" },
      { id: "from-investment", type: "transfer", is_system: true, links_to_account_type: "investment", links_to_destination_account_type: null },
      { id: "expense", type: "expense", is_system: false },
    ], "transfer")

    expect(visible.map((category) => category.id)).toEqual(["normal", "own", "to-reserve", "from-reserve"])
  })

  it("keeps the existing investment system category visible only while editing that transaction", () => {
    const visible = getUserSelectableTransactionCategories(
      [
        { id: "normal", type: "transfer", is_system: false },
        { id: "system", type: "transfer", is_system: true, links_to_destination_account_type: "investment" },
      ],
      "transfer",
      "system",
    )

    expect(visible.map((category) => category.id)).toEqual(["normal", "system"])
  })

  it("detects only investment-linked system transaction categories", () => {
    expect(isInvestmentSystemTransactionCategory({ is_system: true, links_to_destination_account_type: "investment" })).toBe(true)
    expect(isInvestmentSystemTransactionCategory({ is_system: true, links_to_account_type: "investment" })).toBe(true)
    expect(isInvestmentSystemTransactionCategory({ is_system: true, links_to_destination_account_type: "savings" })).toBe(false)
    expect(isInvestmentSystemTransactionCategory({ is_system: true })).toBe(false)
    expect(isInvestmentSystemTransactionCategory({ is_system: false, links_to_destination_account_type: "investment" })).toBe(false)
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

  it("treats card expense/income tied to a specific asset as not touching the cash pool", () => {
    expect(isAssetLinkedCardMovement("expense", "asset-1")).toBe(true)
    expect(isAssetLinkedCardMovement("income", "asset-1")).toBe(true)
    expect(isAssetLinkedCardMovement("expense", null)).toBe(false)
    expect(isAssetLinkedCardMovement("income", null)).toBe(false)
    expect(isAssetLinkedCardMovement("buy", "asset-1")).toBe(false)
    expect(isAssetLinkedCardMovement("sell", "asset-1")).toBe(false)
  })

  it("computes available cash excluding asset-linked card expense/income (regression: false 'Efectivo insuficiente' on Binance buy)", () => {
    // Reproduces a real cartera: an ARS deposit followed by two virtual-card
    // expenses paid out of a crypto position (not the ARS cash pool) — the kind
    // of history that used to make getAccountCash() diverge from the "Efectivo
    // ARS" figure actually shown in the UI, wrongly rejecting a same-size buy.
    const accountId = "binance-account"
    const assetId = "usdt-asset"

    const movements = [
      { type: "expense", asset_id: null, amount_ars: -219179.34, amount_usd: 0 }, // Gasto en efectivo (Youtube ARS)
      { type: "expense", asset_id: null, amount_ars: -820.66, amount_usd: 0 }, // Gasto en efectivo (Youtube ARS, resto)
      { type: "expense", asset_id: assetId, amount_ars: -14849.27, amount_usd: 0 }, // Gasto pagado con USDT
      { type: "expense", asset_id: assetId, amount_ars: -320113.44, amount_usd: 0 }, // Gasto pagado con USDT
      { type: "income", asset_id: assetId, amount_ars: 0, amount_usd: 206.66 }, // Reintegro acreditado en USDT
    ]

    const transfers = [
      { account_id: "banco", destination_account_id: accountId, amount_ars: 220000, amount_usd_oficial: 0 },
      { account_id: "banco", destination_account_id: accountId, amount_ars: 440507.23, amount_usd_oficial: 0 },
    ]

    const cash = computeAccountCash(accountId, movements, transfers)

    // Available ARS cash must equal what deposits minus cash-only expenses leave —
    // the asset-linked expenses must NOT reduce it, since they were paid from the
    // crypto position itself, not from cash.
    expect(cash.ars).toBeCloseTo(440507.23, 2)
    expect(cash.usd).toBeCloseTo(0, 6)
  })
})
