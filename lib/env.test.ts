import { describe, it, expect, afterEach } from "vitest"
import { getAppEnvironment } from "@/lib/constants"

describe("getAppEnvironment", () => {
  const original = process.env.VERCEL_ENV

  afterEach(() => {
    process.env.VERCEL_ENV = original
  })

  it('returns "production" when VERCEL_ENV is "production"', () => {
    process.env.VERCEL_ENV = "production"
    expect(getAppEnvironment()).toBe("production")
  })

  it('returns "preview" when VERCEL_ENV is "preview"', () => {
    process.env.VERCEL_ENV = "preview"
    expect(getAppEnvironment()).toBe("preview")
  })

  it('returns "development" when VERCEL_ENV is undefined', () => {
    delete process.env.VERCEL_ENV
    expect(getAppEnvironment()).toBe("development")
  })

  it('returns "development" for any unrecognised value', () => {
    process.env.VERCEL_ENV = "something-else"
    expect(getAppEnvironment()).toBe("development")
  })
})
