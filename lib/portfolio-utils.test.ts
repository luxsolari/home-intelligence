import { describe, expect, it } from "vitest"
import { buildPortfolioMutationInput } from "./portfolio-utils"
import type { Account } from "./types"

function investmentAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: "portfolio-1",
    name: "Balanz",
    type: "investment",
    currency: "USD",
    initial_balance: 1250,
    initial_balance_date: "2025-08-10",
    impacts_balance: true,
    color: "#7c3aed",
    icon: "landmark",
    is_active: false,
    notes: "Largo plazo",
    cash_ars: 0,
    created_by: "user-1",
    updated_by: "user-1",
    created_at: "2025-08-10T15:00:00.000Z",
    updated_at: "2025-08-10T15:00:00.000Z",
    ...overrides,
  }
}

describe("buildPortfolioMutationInput", () => {
  it("defaults new investment portfolios outside the global balance perimeter", () => {
    const result = buildPortfolioMutationInput({
      account: undefined,
      name: "IOL",
      currency: "ARS",
      impactsBalance: false,
      color: "#123456",
      notes: null,
      localDate: "2026-06-19",
    })

    expect(result).toMatchObject({
      type: "investment",
      initial_balance: 0,
      initial_balance_date: "2026-06-19",
      impacts_balance: false,
      icon: "trending-up",
      is_active: true,
    })
  })

  it("preserves financial metadata and active state while editing", () => {
    const account = investmentAccount()
    const result = buildPortfolioMutationInput({
      account,
      name: "Balanz renovada",
      currency: "ARS",
      impactsBalance: account.impacts_balance,
      color: "#654321",
      notes: "Actualizada",
      localDate: "2026-06-19",
    })

    expect(result).toMatchObject({
      name: "Balanz renovada",
      currency: "ARS",
      initial_balance: 1250,
      initial_balance_date: "2025-08-10",
      impacts_balance: true,
      icon: "landmark",
      is_active: false,
    })
  })
})
