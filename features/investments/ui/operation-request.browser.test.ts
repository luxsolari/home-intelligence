import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser, type Page } from "playwright"

// Bundle the actual provider into a browser; only server-action boundaries are synthetic.
const requireFromVitest = createRequire(require.resolve("vitest/package.json"))
type BuildHooks = {
  onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }) => void
  onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => { contents: string; resolveDir?: string }) => void
}
const esbuild = requireFromVitest("esbuild") as { build: (options: unknown) => Promise<{ outputFiles: { text: string }[] }> }
type TestWindow = {
  calls: { action: string; input: unknown; key: { id: string; actorId: string } }[]
  receipt: { success: boolean; canceled?: boolean } | null
  writes: number
  mode: string
  result: { success: boolean; error?: string } | null
  cancelCall: { id: string; intent: unknown } | undefined
  fakeAction: (action: string, input: unknown, key: { id: string; actorId: string }) => Promise<{ success: boolean; canceled?: boolean; error?: string }>
  fakeCancel: (id: string, intent: unknown) => Promise<{ success: boolean; canceled?: boolean }>
}
const actionNames = ["createAsset", "sellAsset", "registerAssetExpense", "registerAssetIncome", "revalueAsset", "createDualInvestment", "settleDualInvestment", "cancelDualInvestment", "swapAsset", "moveAssetBetweenAccounts", "createInvestmentAccount", "depositToInvestment", "withdrawFromInvestment", "registerCashExpense", "registerCashIncome", "convertCash", "transferBetweenInvestmentAccounts"]
const chromeExecutable = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(),
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
  .find((path): path is string => Boolean(path && existsSync(path)))
let server: Server, browser: Browser, page: Page, origin: string

beforeAll(async () => {
  const bundle = await esbuild.build({
    stdin: { resolveDir: process.cwd(), sourcefile: "investment-provider-test.tsx", loader: "tsx", contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { InvestmentRequestProvider, useInvestmentRequest } from "./features/investments/ui/operation-request";
      const draft = { name: "Original" };
      function Form() {
        const submit = useInvestmentRequest();
        return <><button id="send" onClick={async () => { window.result = await submit("createInvestmentAccount", draft); }}>Send</button>
          <button id="mutate" onClick={() => { draft.name = "Mutated"; }}>Mutate</button>
          <button id="changed" onClick={async () => { window.result = await submit("createInvestmentAccount", { name: "Changed" }); }}>Changed</button></>;
      }
      createRoot(document.getElementById("root")).render(<InvestmentRequestProvider actorId="actor"><Form /></InvestmentRequestProvider>);
    ` },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
    plugins: [{ name: "boundaries", setup(build: BuildHooks) {
      build.onResolve({ filter: /^(next\/navigation|@\/components\/ui\/form-basics|@\/lib\/toast|\.\.\/actions\/(positions|movements|portfolio))$/ }, (args) => ({ path: args.path, namespace: "stub" }))
      build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => {
        if (args.path === "next/navigation") return { contents: "export const useRouter=()=>({refresh(){}})" }
        if (args.path.endsWith("form-basics")) return { contents: "import React from 'react'; export function Button({children,pending,...props}) { return React.createElement('button',props,children) }", resolveDir: process.cwd() }
        if (args.path.endsWith("toast")) return { contents: "export const toast=()=>{}" }
        return { contents: `${actionNames.map((name) => `export const ${name}=(input,key)=>window.fakeAction(${JSON.stringify(name)},input,key);`).join("\n")}\nexport const cancelInvestmentRequest=(id,intent)=>window.fakeCancel(id,intent);` }
      })
    } }],
  })
  const js = bundle.outputFiles[0].text
  server = createServer((req, res) => {
    if (req.url === "/bundle.js") { res.writeHead(200, { "Content-Type": "text/javascript" }); res.end(js) }
    else { res.writeHead(200, { "Content-Type": "text/html" }); res.end('<div id="root"></div><script src="/bundle.js"></script>') }
  }).listen(0, "127.0.0.1")
  await new Promise<void>((r) => server.once("listening", r))
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  browser = await chromium.launch({ executablePath: chromeExecutable })
}, 30000)
afterEach(async () => { await page?.close() })
afterAll(async () => { await browser?.close(); if (server) await new Promise<void>((r) => server.close(() => r())) })
beforeEach(async () => {
  page = await browser.newPage()
  await page.addInitScript(() => {
    const w = window as unknown as TestWindow
    w.calls = []; w.receipt = null; w.writes = 0; w.mode = "commitThenError"; w.result = null
    w.fakeAction = async (action: string, input: unknown, key: { id: string; actorId: string }) => {
      w.calls.push(structuredClone({ action, input, key }))
      if (w.receipt) return w.receipt
      if (w.mode === "validation") return { success: false, error: "El nombre es obligatorio" }
      if (w.mode === "throw") { w.writes++; w.receipt = { success: true }; throw new Error("revalidate failed") }
      w.writes++; w.receipt = { success: true }
      if (w.mode === "commitThenError") return { success: false, error: "revalidate failed" }
      return w.receipt
    }
    w.fakeCancel = async (id: string, intent: unknown) => { w.cancelCall = { id, intent }; if (w.receipt) return w.receipt; w.receipt = { success: false, canceled: true }; return w.receipt }
  })
  await page.goto(origin)
  await page.locator("#send").waitFor()
})

describe.skipIf(!chromeExecutable)("actual investment request provider", () => {
  it("retains identity after an ordinary post-commit error and replays the original intent", async () => {
    await page.locator("#send").click()
    await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).result)).toMatchObject({ success: false, error: "revalidate failed" })
    const original = await page.evaluate(() => JSON.parse(sessionStorage.getItem("investment:pending:actor") || "null"))
    expect(original).toMatchObject({ actorId: "actor", action: "createInvestmentAccount", input: { name: "Original" }, uncertain: true })
    await page.locator("#changed").click()
    expect(await page.evaluate(() => (window as unknown as TestWindow).result?.error)).toContain("pendiente")
    await page.getByRole("button", { name: /Verificar/ }).click()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("investment:pending:actor"))).toBeNull()
    const state = await page.evaluate(() => ({ calls: (window as unknown as TestWindow).calls, writes: (window as unknown as TestWindow).writes }))
    expect(state.calls).toHaveLength(2)
    expect(state.calls[0]).toEqual(state.calls[1])
    expect(state.calls[0].key.id).toBe(original.id)
    expect(state.writes).toBe(1)
  })
  it("retains actionable validation errors and cancels the exact pending intent", async () => {
    await page.evaluate(() => { (window as unknown as TestWindow).mode = "validation" })
    await page.locator("#send").click()
    await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).result?.error)).toBe("El nombre es obligatorio")
    const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem("investment:pending:actor") || "null"))
    expect(saved).not.toBeNull()
    await page.getByRole("button", { name: /Cancelar si no se registró/ }).click()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("investment:pending:actor"))).toBeNull()
    const state = await page.evaluate(() => ({ cancel: (window as unknown as TestWindow).cancelCall, writes: (window as unknown as TestWindow).writes }))
    expect(state.cancel).toEqual({ id: saved.id, intent: { actorId: saved.actorId, action: saved.action, input: saved.input } })
    expect(state.writes).toBe(0)
    const late = await page.evaluate(async (pending) => {
      const w = window as unknown as TestWindow
      w.mode = "success"
      const result = await w.fakeAction(pending.action, pending.input, { id: pending.id, actorId: pending.actorId })
      return { result, writes: w.writes }
    }, saved)
    expect(late).toEqual({ result: { success: false, canceled: true }, writes: 0 })
  })
  it("does not let later form mutations change the pending intent", async () => {
    await page.locator("#send").click()
    await page.getByRole("region", { name: "Operación sin confirmar" }).waitFor()
    await page.locator("#mutate").click()
    await page.getByRole("button", { name: /Verificar/ }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).calls.length)).toBe(2)
    const calls = await page.evaluate(() => (window as unknown as TestWindow).calls)
    expect(calls[0]).toEqual(calls[1])
    expect(calls[1].input).toEqual({ name: "Original" })
  })
  it("verification executes with the original identity if no receipt exists", async () => {
    await page.evaluate(() => { (window as unknown as TestWindow).mode = "validation" })
    await page.locator("#send").click()
    const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem("investment:pending:actor") || "null"))
    await page.evaluate(() => { (window as unknown as TestWindow).mode = "success" })
    await page.getByRole("button", { name: /Verificar/ }).click()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("investment:pending:actor"))).toBeNull()
    const state = await page.evaluate(() => ({ calls: (window as unknown as TestWindow).calls, writes: (window as unknown as TestWindow).writes }))
    expect(state.calls).toHaveLength(2)
    expect(state.calls[0]).toEqual(state.calls[1])
    expect(state.calls[0].key.id).toBe(saved.id)
    expect(state.writes).toBe(1)
  })
  it("restores the same pending identity and intent after reload", async () => {
    await page.evaluate(() => { (window as unknown as TestWindow).mode = "validation" })
    await page.locator("#send").click()
    const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem("investment:pending:actor") || "null"))
    await page.reload()
    await page.getByRole("region", { name: "Operación sin confirmar" }).waitFor()
    await page.evaluate(() => { (window as unknown as TestWindow).mode = "success" })
    await page.getByRole("button", { name: /Verificar/ }).click()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("investment:pending:actor"))).toBeNull()
    const call = await page.evaluate(() => (window as unknown as TestWindow).calls[0])
    expect(call).toEqual({ action: saved.action, input: saved.input, key: { id: saved.id, actorId: saved.actorId } })
  })
  it("cancel reports an already committed operation without another write", async () => {
    await page.locator("#send").click()
    await page.getByRole("button", { name: /Cancelar si no se registró/ }).click()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("investment:pending:actor"))).toBeNull()
    expect(await page.evaluate(() => (window as unknown as TestWindow).writes)).toBe(1)
  })
  it("warns verification may execute an absent receipt; cancel prevents that pending write", async () => {
    await page.evaluate(() => { (window as unknown as TestWindow).mode = "validation" })
    await page.locator("#send").click()
    const panel = page.getByRole("region", { name: "Operación sin confirmar" })
    await expect.poll(() => panel.textContent()).toMatch(/si no (hay|existe).*?(ejecut|registr)/i)
    expect(await panel.textContent()).toMatch(/cancel/i)
  })
  it("retains the ID on an unexpected throw and retries without a second write", async () => {
    await page.evaluate(() => { (window as unknown as TestWindow).mode = "throw" })
    await page.locator("#send").click()
    const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem("investment:pending:actor") || "null"))
    expect(saved?.uncertain).toBe(true)
    await page.getByRole("button", { name: /Verificar/ }).click()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("investment:pending:actor"))).toBeNull()
    const state = await page.evaluate(() => ({ calls: (window as unknown as TestWindow).calls, writes: (window as unknown as TestWindow).writes }))
    expect(state.calls[0]).toEqual(state.calls[1])
    expect(state.writes).toBe(1)
  })
})
