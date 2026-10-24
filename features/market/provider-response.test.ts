import { afterEach, describe, expect, it, vi } from "vitest"
import { fetchSyncResponse } from "./provider-response"
vi.mock("server-only", () => ({}))
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

describe("bounded sync provider responses", () => {
  it("retains status and JSON and attaches a deadline", async () => {
    const fetcher = vi.fn(async () => Response.json({ price: 123 }, { status: 201 }))
    vi.stubGlobal("fetch", fetcher)
    const response = await fetchSyncResponse("https://example.test/prices", { cache: "no-store" })
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ price: 123 })
    expect(fetcher).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ signal: expect.any(AbortSignal) }))
  })
  it("cancels oversized streamed responses before JSON parsing", async () => {
    const cancel = vi.fn()
    let chunks = 0
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({
      pull(controller) { chunks++; controller.enqueue(new Uint8Array(1024 * 1024)); }, cancel,
    }))))
    await expect(fetchSyncResponse("https://example.test/prices", {})).rejects.toThrow("límite")
    expect(cancel).toHaveBeenCalledOnce()
    expect(chunks).toBeLessThanOrEqual(11)
  })
  it("aborts a stalled provider at the configured deadline", async () => {
    vi.useFakeTimers()
    vi.spyOn(AbortSignal, "timeout").mockImplementation((milliseconds) => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new Error("Synthetic deadline")), milliseconds)
      return controller.signal
    })
    vi.stubGlobal("fetch", vi.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true })
    })))
    const result = expect(fetchSyncResponse("https://example.test/prices", {})).rejects.toThrow("Synthetic deadline")
    await vi.advanceTimersByTimeAsync(15_000)
    await result
  })
})
