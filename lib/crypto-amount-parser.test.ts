import { describe, expect, it } from "vitest"
import { parseAmountAndTicker } from "./crypto-amount-parser"

describe("parseAmountAndTicker", () => {
  it('parsea "100 BTC" correctamente', () => {
    const result = parseAmountAndTicker("100 BTC")
    expect(result.quantity).toBe(100)
    expect(result.ticker).toBe("BTC")
    expect(result.parsed).toBe(true)
  })

  it('parsea "0.5 ETH" correctamente', () => {
    const result = parseAmountAndTicker("0.5 ETH")
    expect(result.quantity).toBe(0.5)
    expect(result.ticker).toBe("ETH")
    expect(result.parsed).toBe(true)
  })

  it('parsea "1.25 USDT" correctamente', () => {
    const result = parseAmountAndTicker("1.25 USDT")
    expect(result.quantity).toBe(1.25)
    expect(result.ticker).toBe("USDT")
    expect(result.parsed).toBe(true)
  })

  it('rechaza "50000" (número sin ticker)', () => {
    const result = parseAmountAndTicker("50000")
    expect(result.quantity).toBeNull()
    expect(result.ticker).toBeNull()
    expect(result.parsed).toBe(false)
  })

  it('rechaza "50000.50" (decimal sin ticker)', () => {
    const result = parseAmountAndTicker("50000.50")
    expect(result.quantity).toBeNull()
    expect(result.ticker).toBeNull()
    expect(result.parsed).toBe(false)
  })

  it('rechaza "BTC 100" (orden incorrecto)', () => {
    const result = parseAmountAndTicker("BTC 100")
    expect(result.quantity).toBeNull()
    expect(result.ticker).toBeNull()
    expect(result.parsed).toBe(false)
  })

  it('rechaza "" (cadena vacía)', () => {
    const result = parseAmountAndTicker("")
    expect(result.quantity).toBeNull()
    expect(result.ticker).toBeNull()
    expect(result.parsed).toBe(false)
  })

  it('rechaza "   " (solo espacios)', () => {
    const result = parseAmountAndTicker("   ")
    expect(result.quantity).toBeNull()
    expect(result.ticker).toBeNull()
    expect(result.parsed).toBe(false)
  })

  it('parsea "100 btc" normalizando ticker a mayúsculas', () => {
    const result = parseAmountAndTicker("100 btc")
    expect(result.quantity).toBe(100)
    expect(result.ticker).toBe("BTC")
    expect(result.parsed).toBe(true)
  })

  it('parsea "  100   BTC  " ignorando espacios extra', () => {
    const result = parseAmountAndTicker("  100   BTC  ")
    expect(result.quantity).toBe(100)
    expect(result.ticker).toBe("BTC")
    expect(result.parsed).toBe(true)
  })
})
