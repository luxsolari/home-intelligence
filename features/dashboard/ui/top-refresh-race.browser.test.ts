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
  const bundle = await esbuild.build({ stdin: { resolveDir: process.cwd(), sourcefile: "refresh-test.tsx", loader: "tsx", contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import {TopTransactions} from './features/dashboard/ui/transaction-panels'; const root=createRoot(document.getElementById('root')); window.renderTop=(date,description)=>root.render(<TopTransactions referenceDate={date} initialTransactions={[{id:description,description,category:'Other',amount:1,type:'expense',date:null}]} />); window.renderTop('2024-02-29','Old current')` }, bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"test"', "process.env": "{}" }, plugins: [{ name: "boundaries", setup(build: BuildHooks) {
    build.onResolve({ filter: /^(next\/link|@\/components\/providers\/preferences|@\/features\/transactions\/ui\/transaction-details-modal)$/ }, args => ({ path: args.path, namespace: "stub" }))
    build.onLoad({ filter: /.*/, namespace: "stub" }, args => ({ contents: args.path === "next/link" ? "export default ({children})=>children" : args.path.endsWith("preferences") ? "export const useTimezone=()=> 'UTC'; export const useTimeFormat=()=> '24h'" : "export const TransactionDetailsModal=()=>null" }))
  } }] })
  server = createServer((req, res) => { if (req.url === "/bundle.js") { res.writeHead(200, { "Content-Type": "text/javascript" }); res.end(bundle.outputFiles[0].text) } else { res.writeHead(200, { "Content-Type": "text/html" }); res.end('<div id="root"></div><script src="/bundle.js"></script>') } }).listen(0, "127.0.0.1")
  await new Promise<void>(r => server.once("listening", r))
  origin = `http://127.0.0.1:${(server.address() as {port:number}).port}`
  browser = await chromium.launch({ executablePath: chrome })
}, 30000)
afterAll(async () => { await browser?.close(); if (server) await new Promise<void>(r => server.close(() => r())) })
describe.skipIf(!chrome)("top transactions refreshed props", () => {
  it("replaces current results when the mounted component receives refreshed props", async () => {
    const page = await browser.newPage()
    await page.goto(origin)
    await expect.poll(() => page.locator('body').innerText()).toContain('Old current')
    await page.evaluate(() => (window as unknown as {renderTop: (date: string, description: string) => void}).renderTop('2024-02-29', 'Fresh current'))
    await expect.poll(() => page.locator('body').innerText()).toContain('Fresh current')
    await page.close()
  })
  it("preserves historical results across refresh and requests the new month on return", async () => {
    const page = await browser.newPage()
    const dates: string[] = []
    await page.route('**/api/dashboard/top-transactions?*', async route => {
      const url = new URL(route.request().url())
      dates.push(url.searchParams.get('referenceDate') ?? '')
      const description = url.searchParams.get('scope') === 'all' ? 'History retained' : 'March fetched'
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({success:true,transactions:[{id:description,description,category:'Other',amount:1,type:'expense',date:null}]}) })
    })
    await page.goto(origin)
    await page.getByRole('button', {name:'Histórico'}).click()
    await expect.poll(() => page.locator('body').innerText()).toContain('History retained')
    await page.evaluate(() => (window as unknown as {renderTop: (date: string, description: string) => void}).renderTop('2024-03-01', 'March snapshot'))
    await expect.poll(() => page.locator('body').innerText()).toContain('History retained')
    expect(await page.locator('body').innerText()).not.toContain('March snapshot')
    await page.getByRole('button', {name:'Mes actual'}).click()
    await expect.poll(() => page.locator('body').innerText()).toContain('March fetched')
    expect(dates).toEqual(['2024-02-29', '2024-03-01'])
    await page.close()
  })
  it("ignores an older slow history response after the reference date rolls over", async () => {
    const page = await browser.newPage()
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    let requested!: () => void
    const started = new Promise<void>(resolve => { requested = resolve })
    await page.route('**/api/dashboard/top-transactions?*', async route => {
      if (new URL(route.request().url()).searchParams.get('referenceDate') === '2024-03-01') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({success:true,transactions:[{id:'fresh',description:'Fresh history',category:'Other',amount:1,type:'expense',date:null}]}) })
        return
      }
      requested()
      await gate
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, transactions: [{id:'stale',description:'Stale history',category:'Other',amount:1,type:'expense',date:null}] }) }).catch(() => {})
    })
    await page.goto(origin)
    await page.getByRole('button', {name:'Histórico'}).click()
    await started
    await page.evaluate(() => (window as unknown as {renderTop: (date: string, description: string) => void}).renderTop('2024-03-01', 'March current'))
    await expect.poll(() => page.locator('body').innerText()).toContain('March current')
    await page.getByRole('button', {name:'Histórico'}).click()
    await expect.poll(() => page.locator('body').innerText()).toContain('Fresh history')
    release()
    await page.waitForTimeout(300)
    const text = await page.locator('body').innerText()
    expect(text).toContain('Fresh history')
    expect(text).not.toContain('Stale history')
    await page.close()
  })
})
