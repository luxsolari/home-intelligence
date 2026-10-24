import { afterEach, expect, it, vi } from "vitest"
import { logSecurityEvent } from "./security-events"
vi.mock("server-only", () => ({}))
vi.mock("./security-alerts", () => ({ scheduleSecurityAlert: vi.fn() }))
afterEach(() => vi.restoreAllMocks())

it("records a structured failure without serializing unapproved fields", () => {
  const logger = vi.spyOn(console, "error").mockImplementation(() => {})
  const context = { runId: "10000000-0000-4000-8000-000000000001", password: "synthetic-private", token: "synthetic-token" }
  logSecurityEvent("sync_release_failed", context)
  const text = logger.mock.calls[0][0] as string
  expect(JSON.parse(text)).toEqual({ event: "sync_release_failed", at: expect.any(String), runId: context.runId })
  expect(text).not.toContain("synthetic-private")
  expect(text).not.toContain("synthetic-token")
})

it("does not print malformed correlation identifiers", () => {
  const logger = vi.spyOn(console, "error").mockImplementation(() => {})
  logSecurityEvent("sync_control_unavailable", { runId: "synthetic-secret" })
  expect(logger.mock.calls[0][0]).not.toContain("synthetic-secret")
})
