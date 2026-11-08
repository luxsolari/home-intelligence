import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser, type Page } from "playwright"

const requireFromVitest = createRequire(require.resolve("vitest/package.json"))
type BuildHooks = {
  onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }) => void
  onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => { contents: string; resolveDir?: string }) => void
}
const esbuild = requireFromVitest("esbuild") as { build: (options: unknown) => Promise<{ outputFiles: { text: string }[] }> }
const chrome = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(), "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"]
  .find((path): path is string => Boolean(path && existsSync(path)))
let server: Server, browser: Browser, page: Page, origin: string

beforeAll(async () => {
  const bundle = await esbuild.build({
    stdin: { resolveDir: process.cwd(), sourcefile: "future-balance-test.tsx", loader: "tsx", contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { TransactionsTable } from "./features/transactions/ui/transactions-list";
      const dates = ["2027-01-01", "2026-12-31", "2026-12-30"];
      const transactions = dates.map((date, i) => ({ id: String(i), description: "Movement " + i, transaction_date: date, transaction_occurred_at: "2027-01-01T01:00:00Z", transaction_type: "expense", amount_ars: 10, amount_usd_oficial: 0, amount_usd_crypto: 0, category: null, creator: null, updater: null }));
      const dayBalances = Object.fromEntries(dates.map((date, i) => [date, { ars: 101 + i, usd: 0, partial_ars: i === 1, partial_usd: false, future: i === 0 }]));
      if (new URLSearchParams(location.search).has("missing")) delete dayBalances[dates[0]].future;
      const root = createRoot(document.getElementById("root"));
      const render = () => root.render(<TransactionsTable transactions={transactions.map((t,i)=>({...t,is_account_opening_balance:i===0}))} categories={[]} periodBadges={{"0":["Período actual · ARS"],"1":["Programado del período actual · USD Cripto"]}} dayBalances={{ ...dayBalances }} />);
      window.deliverRefreshedSnapshot = () => { dayBalances[dates[0]] = { ...dayBalances[dates[0]], future: false }; render(); };
      render();
    ` },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"test"', "process.env": "{}" },
    plugins: [{ name: "boundaries", setup(build: BuildHooks) {
      build.onResolve({ filter: /^(next\/navigation|@\/components\/providers\/preferences|@\/features\/transactions\/actions|@\/features\/transactions\/ui\/(transaction-form|transaction-details-modal))$/ }, (args) => ({ path: args.path, namespace: "stub" }))
      build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => {
        if (args.path === "next/navigation") return { contents: "export const useRouter=()=>({}); export const useSearchParams=()=>new URLSearchParams()" }
        if (args.path.endsWith("preferences")) return { contents: "export const useTimezone=()=> 'Asia/Tokyo'; export const useTimeFormat=()=> '24h'" }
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
  page = await browser.newPage()
  page.on("pageerror", (error) => console.error("Browser test error:", error.message))
  await page.clock.install({ time: new Date("2027-01-01T01:00:00Z") })
  await page.goto(origin)
})

describe.skipIf(!chrome)("period dashboard partial badge rendering", () => {
  it("shows currency badges on identified rows alongside opening provenance only", async () => {
    const rows = page.locator("tbody > tr");
    await expect.poll(() => rows.nth(1).innerText()).toContain("Dashboard parcial · Período actual · ARS");
    expect(await rows.nth(1).innerText()).toContain("Auto-generada");
    expect(await rows.nth(3).innerText()).toContain("Dashboard parcial · Programado del período actual · USD Cripto");
    expect(await rows.nth(5).innerText()).not.toContain("dashboard parcial");
  });
});
