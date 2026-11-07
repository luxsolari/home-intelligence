import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser } from "playwright"
type BuildHooks = {
  onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }) => void
  onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => { contents: string }) => void
}
const esbuild = createRequire(require.resolve("vitest/package.json"))("esbuild")
const chrome = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(), "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p): p is string => !!p && existsSync(p))
let server: Server, browser: Browser, origin: string
beforeAll(async () => {
  if (!chrome) return
  const bundle = await esbuild.build({ stdin: { resolveDir: process.cwd(), sourcefile: "top-test.tsx", loader: "tsx", contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import {TopTransactions} from './features/dashboard/ui/transaction-panels'; createRoot(document.getElementById('root')).render(<TopTransactions initialTransactions={[]} referenceDate="2024-02-29" />)` }, bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"test"', "process.env": "{}" }, plugins: [{ name: "boundaries", setup(build: BuildHooks) {
    build.onResolve({ filter: /^(next\/link|@\/components\/providers\/preferences|@\/features\/transactions\/ui\/transaction-details-modal)$/ }, (args) => ({ path: args.path, namespace: "stub" }))
    build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({ contents: args.path === "next/link" ? "export default ({children})=>children" : args.path.endsWith("preferences") ? "export const useTimezone=()=> 'UTC'; export const useTimeFormat=()=> '24h'" : "export const TransactionDetailsModal=()=>null" }))
  } }] })
  server = createServer((req, res) => {
    if (req.url === "/bundle.js") { res.writeHead(200, { "Content-Type": "text/javascript" }); res.end(bundle.outputFiles[0].text) }
    else if (req.url?.startsWith('/api/')) { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({success:true,transactions:[{id:'1',description:'Undated',category:'Other',amount:1,type:'expense',date:null}]})) }
    else { res.writeHead(200, { "Content-Type": "text/html" }); res.end('<div id="root"></div><script src="/bundle.js"></script>') }
  }).listen(0, "127.0.0.1")
  await new Promise<void>(r => server.once("listening", r))
  origin = `http://127.0.0.1:${(server.address() as {port:number}).port}`
  browser = await chromium.launch({ executablePath: chrome })
}, 30000)
afterAll(async () => { await browser?.close(); if (server) await new Promise<void>(r => server.close(() => r())) })
describe.skipIf(!chrome)("top transactions snapshot period", () => {
  it("shows a fetch error without replacing the previous results", async () => {
    const page = await browser.newPage()
    await page.route('**/api/dashboard/top-transactions?*', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({success:false,error:'db failed'}) }))
    await page.goto(origin)
    await page.getByRole('button', {name:'Histórico'}).click()
    await expect.poll(() => page.locator('[role=alert]').innerText()).toContain('No se pudieron cargar')
    await page.close()
  })
  it("reuses the rendered snapshot when toggled with a stale browser clock and handles undated history", async () => {
    const page = await browser.newPage()
    await page.clock.install({ time: new Date("2030-12-01T00:00:00Z") })
    await page.goto(origin)
    const history = page.waitForResponse(r => r.url().includes('scope=all'))
    await page.getByRole('button', {name:'Histórico'}).click(); await history
    await expect.poll(() => page.locator('body').innerText()).toContain('Undated')
    expect(await page.locator('body').innerText()).toContain('Sin fecha')
    const current = page.waitForResponse(r => r.url().includes('scope=month'))
    await page.getByRole('button', {name:'Mes actual'}).click()
    const response = await current
    expect(new URL(response.url()).searchParams.get('referenceDate')).toBe('2024-02-29')
    await page.close()
  })
})
