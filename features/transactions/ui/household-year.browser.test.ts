import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser, type Page } from "playwright"

const requireFromVitest = createRequire(require.resolve("vitest/package.json"))
type BuildHooks = {
  onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }) => void
  onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => { contents: string }) => void
}
const esbuild = requireFromVitest("esbuild") as { build: (options: unknown) => Promise<{ outputFiles: { text: string }[] }> }
const chrome = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(), "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"]
  .find((path): path is string => Boolean(path && existsSync(path)))
let server: Server, browser: Browser, page: Page, origin: string

beforeAll(async () => {
  const bundle = await esbuild.build({
    stdin: { resolveDir: process.cwd(), sourcefile: "household-year-test.tsx", loader: "tsx", contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { TransactionsFilters } from "./features/transactions/ui/transactions-list";
      createRoot(document.getElementById("root")).render(<TransactionsFilters categories={[]} profiles={[]} accounts={[]} showProjected={false} resultCount={0} householdYear={2027} />);
    ` },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"test"', "process.env": "{}" },
    plugins: [{ name: "boundaries", setup(build: BuildHooks) {
      build.onResolve({ filter: /^(next\/navigation|@\/components\/providers\/preferences|@\/features\/settings\/actions|@\/features\/transactions\/actions|@\/features\/transactions\/ui\/(transaction-form|transaction-details-modal))$/ }, (args) => ({ path: args.path, namespace: "stub" }))
      build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => {
        if (args.path === "next/navigation") return { contents: "export const useRouter=()=>({push:(url)=>window.pushedUrl=url}); export const useSearchParams=()=>new URLSearchParams(window.location.search)" }
        if (args.path.endsWith("preferences")) return { contents: "export const useTimezone=()=> 'UTC'; export const useTimeFormat=()=> '24h'" }
        if (args.path.endsWith("settings/actions")) return { contents: "export const getHouseholdTimezone=()=>Promise.resolve('Asia/Tokyo')" }
        if (args.path.endsWith("transactions/actions")) return { contents: "export const deleteMultipleTransactions=()=>{}; export const deleteTransaction=()=>{}" }
        return { contents: "export const TransactionForm=()=>null; export const TransactionDetailsModal=()=>null" }
      })
    } }],
  })
  const js = bundle.outputFiles[0].text
  server = createServer((req, res) => {
    if (req.url === "/bundle.js") { res.writeHead(200, { "Content-Type": "text/javascript" }); res.end(js) }
    else { res.writeHead(200, { "Content-Type": "text/html" }); res.end('<div id="root"></div><script src="/bundle.js"></script>') }
  }).listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => server.once("listening", resolve))
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  browser = await chromium.launch({ executablePath: chrome })
}, 30000)
afterEach(async () => { await page?.close() })
afterAll(async () => { await browser?.close(); if (server) await new Promise<void>((resolve) => server.close(() => resolve())) })
beforeEach(async () => {
  page = await browser.newPage({ timezoneId: "UTC" })
  await page.clock.install({ time: new Date("2026-12-31T15:30:00Z") })
})

describe.skipIf(!chrome)("household year in transaction filters", () => {
  it("shows the household year and its five options when the browser is still in the previous year", async () => {
    await page.goto(origin)
    const year = page.getByRole("combobox", { name: "Año" })
    await expect.poll(() => year.innerText()).toBe("2027")
    await year.click()
    expect(await page.getByRole("option").allTextContents()).toEqual(["2027", "2026", "2025", "2024", "2023"])
  })

  it("respects an explicit year and clears the cursor when changing years", async () => {
    await page.goto(`${origin}/?year=2025&after=cursor&account=abc`)
    const year = page.getByRole("combobox", { name: "Año" })
    await expect.poll(() => year.innerText()).toBe("2025")
    await year.click()
    await page.getByRole("option", { name: "2026" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { pushedUrl: string }).pushedUrl)).toBe("/transacciones?year=2026&account=abc")
  })
})
