import { afterEach, describe, expect, it, vi } from "vitest"
import {
  isDynamicServerUsageError,
  isMissingAuthSessionError,
  logServerError,
} from "@/lib/server-error-utils"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("isMissingAuthSessionError", () => {
  it("reconoce la visita sin sesión", () => {
    // Lo que devuelve Supabase cuando entra alguien sin autenticar.
    expect(isMissingAuthSessionError({ name: "AuthSessionMissingError", status: 400 })).toBe(true)
  })

  it("reconoce la cookie de sesión vencida", () => {
    expect(isMissingAuthSessionError({ code: "refresh_token_not_found", status: 400 })).toBe(true)
  })

  it("no reconoce fallas reales de autenticación", () => {
    // Un límite de tasa sí es señal: hay que seguir viéndolo.
    expect(isMissingAuthSessionError({ code: "over_request_rate_limit", status: 429 })).toBe(false)
    expect(isMissingAuthSessionError({ name: "AuthApiError", code: "invalid_credentials" })).toBe(false)
  })

  it("tolera valores que no son objetos", () => {
    expect(isMissingAuthSessionError(null)).toBe(false)
    expect(isMissingAuthSessionError(undefined)).toBe(false)
    expect(isMissingAuthSessionError("boom")).toBe(false)
  })
})

describe("logServerError", () => {
  it("calla la visita anónima y la cookie vencida", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logServerError("ctx", { name: "AuthSessionMissingError" })
    logServerError("ctx", { code: "refresh_token_not_found" })
    expect(spy).not.toHaveBeenCalled()
  })

  it("sigue callando el uso dinámico del servidor", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logServerError("ctx", { digest: "DYNAMIC_SERVER_USAGE" })
    expect(spy).not.toHaveBeenCalled()
    expect(isDynamicServerUsageError({ digest: "DYNAMIC_SERVER_USAGE" })).toBe(true)
  })

  it("registra cualquier otro error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const error = new Error("algo se rompió")
    logServerError("ctx", error)
    expect(spy).toHaveBeenCalledWith("ctx", error)
  })
})
