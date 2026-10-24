import { EventEmitter } from "node:events"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { SecurityEventRecord } from "./security-event-data"

const mocks = vi.hoisted(() => ({ createTransport: vi.fn(), sendMail: vi.fn(), close: vi.fn(), after: vi.fn(), connect: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("nodemailer", () => ({ default: { createTransport: mocks.createTransport } }))
vi.mock("next/server", () => ({ after: mocks.after }))
vi.mock("node:net", () => ({ createConnection: mocks.connect }))

const record: SecurityEventRecord = { event: "sync_release_failed", at: "2026-10-24T00:00:00.000Z", runId: "10000000-0000-4000-8000-000000000001" }

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubEnv("SECURITY_ALERT_EMAIL_ENABLED", "true")
  vi.stubEnv("VERCEL_ENV", "production")
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false")
  vi.stubEnv("SECURITY_ALERT_EMAIL_PROVIDER", "icloud")
  vi.stubEnv("SECURITY_ALERT_SMTP_USER", "synthetic@icloud.com")
  vi.stubEnv("SECURITY_ALERT_SMTP_PASSWORD", "synthetic-app-password")
  vi.stubEnv("SECURITY_ALERT_EMAIL_TO", "recipient@example.invalid")
  mocks.sendMail.mockReset().mockResolvedValue({})
  mocks.createTransport.mockReset().mockReturnValue({ sendMail: mocks.sendMail, close: mocks.close })
  mocks.after.mockReset()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.useRealTimers() })

describe("opt-in SMTP security alerts", () => {
  for (const [key, value] of [
    ["SECURITY_ALERT_EMAIL_ENABLED", "false"], ["VERCEL_ENV", "preview"], ["VERCEL_ENV", "development"],
    ["NEXT_PUBLIC_DEMO_MODE", "true"], ["SECURITY_ALERT_EMAIL_PROVIDER", "unknown"],
    ["SECURITY_ALERT_SMTP_USER", "injected\r\nBcc: other@example.invalid"], ["SECURITY_ALERT_EMAIL_TO", "one@example.invalid,two@example.invalid"],
    ["SECURITY_ALERT_SMTP_PASSWORD", ""],
    ["SECURITY_ALERT_SMTP_USER", "synthetic@gmail.com"],
  ]) {
    it(`skips mail for invalid or ineligible ${key}=${value}`, async () => {
      vi.stubEnv(key, value)
      const { deliverSecurityAlert } = await import("./security-alerts")
      expect(await deliverSecurityAlert(record)).toBe("skipped")
      expect(mocks.createTransport).not.toHaveBeenCalled()
    })
  }

  it("uses authenticated STARTTLS with certificate checks and no attachment fetches", async () => {
    const { deliverSecurityAlert } = await import("./security-alerts")
    expect(await deliverSecurityAlert(record)).toBe("sent")
    expect(mocks.createTransport).toHaveBeenCalledWith(expect.objectContaining({
      host: "smtp.mail.me.com", port: 587, secure: false, requireTLS: true,
      tls: { servername: "smtp.mail.me.com", rejectUnauthorized: true, minVersion: "TLSv1.2" },
      disableFileAccess: true, disableUrlAccess: true, logger: false, debug: false,
    }))
  })

  it("supports Gmail only when explicitly selected", async () => {
    vi.stubEnv("SECURITY_ALERT_EMAIL_PROVIDER", "gmail")
    vi.stubEnv("SECURITY_ALERT_SMTP_USER", "synthetic@gmail.com")
    const { deliverSecurityAlert } = await import("./security-alerts")
    await deliverSecurityAlert(record)
    expect(mocks.createTransport).toHaveBeenCalledWith(expect.objectContaining({ host: "smtp.gmail.com", requireTLS: true }))
  })

  it("does not reuse an iCloud sender when only the provider is switched to Gmail", async () => {
    vi.stubEnv("SECURITY_ALERT_EMAIL_PROVIDER", "gmail")
    const { deliverSecurityAlert } = await import("./security-alerts")
    expect(await deliverSecurityAlert(record)).toBe("skipped")
    expect(mocks.createTransport).not.toHaveBeenCalled()
  })

  it("constructs mail only from whitelisted event fields", async () => {
    const { deliverSecurityAlert } = await import("./security-alerts")
    const input = { ...record, password: "do-not-send", request: { token: "do-not-send" } }
    await deliverSecurityAlert(input)
    const mail = mocks.sendMail.mock.calls[0][0]
    expect(JSON.parse(mail.text)).toEqual(record)
    expect(mail.text).not.toContain("do-not-send")
    expect(mail.subject).toBe("[Home Intelligence] sync_release_failed")
  })

  it("drops a malformed run ID rather than emailing its contents", async () => {
    const { deliverSecurityAlert } = await import("./security-alerts")
    await deliverSecurityAlert({ ...record, runId: "synthetic-secret" })
    expect(mocks.sendMail.mock.calls[0][0].text).not.toContain("synthetic-secret")
  })

  it("rejects unknown runtime event names", async () => {
    const { deliverSecurityAlert } = await import("./security-alerts")
    expect(await deliverSecurityAlert({ ...record, event: "secret-subject" as SecurityEventRecord["event"] })).toBe("skipped")
    expect(mocks.sendMail).not.toHaveBeenCalled()
  })

  it("contains SMTP failures without logging raw credentials or server errors", async () => {
    mocks.sendMail.mockRejectedValue(new Error("synthetic-app-password recipient@example.invalid raw-server"))
    const { deliverSecurityAlert } = await import("./security-alerts")
    expect(await deliverSecurityAlert(record)).toBe("failed")
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/synthetic-app-password|recipient@example.invalid|raw-server/)
    expect(mocks.sendMail).toHaveBeenCalledTimes(1)
    expect(mocks.close).toHaveBeenCalledOnce()
  })

  it("contains transport-construction failures too", async () => {
    mocks.createTransport.mockImplementation(() => { throw new Error("synthetic-app-password") })
    const { deliverSecurityAlert } = await import("./security-alerts")
    expect(await deliverSecurityAlert(record)).toBe("failed")
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("synthetic-app-password")
  })

  it("destroys a stalled socket at the absolute deadline without retrying", async () => {
    vi.useFakeTimers()
    const socket = Object.assign(new EventEmitter(), { destroy: vi.fn() })
    mocks.connect.mockReturnValue(socket)
    mocks.sendMail.mockImplementation(() => {
      mocks.createTransport.mock.calls[0][0].getSocket({}, vi.fn())
      return new Promise(() => {})
    })
    const { deliverSecurityAlert } = await import("./security-alerts")
    const pending = deliverSecurityAlert(record)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(socket.destroy).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2)
    expect(await pending).toBe("failed")
    expect(socket.destroy).toHaveBeenCalled()
    expect(mocks.sendMail).toHaveBeenCalledTimes(1)
  })

  it("allows delivery after the former two-second deadline", async () => {
    vi.useFakeTimers()
    mocks.sendMail.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve({}), 8_000)))
    const { deliverSecurityAlert } = await import("./security-alerts")
    const pending = deliverSecurityAlert(record)
    await vi.advanceTimersByTimeAsync(8_001)
    expect(await pending).toBe("sent")
    expect(mocks.sendMail).toHaveBeenCalledTimes(1)
    expect(mocks.close).toHaveBeenCalledOnce()
  })

  it("schedules after the response and coalesces only per process/event", async () => {
    const { scheduleSecurityAlert } = await import("./security-alerts")
    scheduleSecurityAlert(record)
    scheduleSecurityAlert(record)
    expect(mocks.after).toHaveBeenCalledOnce()
    expect(mocks.sendMail).not.toHaveBeenCalled()
    await mocks.after.mock.calls[0][0]()
    expect(mocks.sendMail).toHaveBeenCalledOnce()
  })

  it("does not let missing request context break the business request", async () => {
    mocks.after.mockImplementation(() => { throw new Error("raw-request-context") })
    const { scheduleSecurityAlert } = await import("./security-alerts")
    expect(() => scheduleSecurityAlert(record)).not.toThrow()
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("raw-request-context")
  })
})
