import { describe, expect, it } from "vitest"
import {
  clampDeploymentAmount,
  getNativeDeploymentAmount,
  getRemainingCash,
} from "./asset-allocation-utils"

describe("asset allocation", () => {
  it("uses the portfolio native currency as deployment cash", () => {
    expect(getNativeDeploymentAmount("ARS", { amountArs: 1500, amountUsd: 2 })).toBe(1500)
    expect(getNativeDeploymentAmount("USD", { amountArs: 1500, amountUsd: 2 })).toBe(2)
  })

  it("clamps slider and manual input to available undeployed cash", () => {
    expect(clampDeploymentAmount(1200, 1000)).toBe(1000)
    expect(clampDeploymentAmount(-10, 1000)).toBe(0)
    expect(clampDeploymentAmount(250, 1000)).toBe(250)
  })

  it("never reports negative remaining cash", () => {
    expect(getRemainingCash(1000, 250)).toBe(750)
    expect(getRemainingCash(1000, 1250)).toBe(0)
  })
})
