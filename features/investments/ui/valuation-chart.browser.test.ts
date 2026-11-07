import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser } from "playwright"

const esbuild = createRequire(require.resolve("vitest/package.json"))("esbuild")
const chrome = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(), "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p): p is string => !!p && existsSync(p))
let server: Server, browser: Browser, origin: string

beforeAll(async () => {
  if (!chrome) return
  const bundle = await esbuild.build({
    stdin: { resolveDir: process.cwd(), sourcefile: "valuation-chart-entry.tsx", loader: "tsx", contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { ValuationChart } from './features/investments/ui/overview';
      const point = { value_ars: 110000000, value_usd: 100000, cost_ars: 0, cost_usd: 0, cost_basis_known: false, valuation_complete: true };
      createRoot(document.getElementById('root')).render(<ValuationChart title="Valuación de la cartera" data={[
        {...point, recorded_at:'2026-11-02', valuation_complete:false},
        {...point, recorded_at:'2026-11-03'}, {...point, recorded_at:'2026-11-04'}
      ]}/>);
    ` },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"test"', "process.env": "{}" },
    plugins: [{ name: "unrelated-boundaries", setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: () => { contents: string }) => void }) {
      build.onResolve({ filter: /^(\.\/operation-request|\.\/asset-ui|\.\/cash-operations|\.\/dual-investment|@\/features\/accounts\/actions|@\/features\/investments\/actions\/portfolio|@\/features\/market\/ui\/crypto-tracking|next\/navigation|next\/link)$/ }, (args) => ({ path: args.path, namespace: "stub" }))
      build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export default () => null; export const useInvestmentRequest=()=>{}, AssetDetailModal=()=>null, DualInvestmentCard=()=>null, AssetsList=()=>null, InvestmentOperationsMenu=()=>null, updateAccount=()=>{}, setInvestmentOpeningCash=()=>{}, CryptoTrackingDialog=()=>null, useRouter=()=>({});" }))
    } }],
  })
  server = createServer((req, res) => {
    if (req.url === "/bundle.js") { res.writeHead(200, { "Content-Type": "text/javascript" }); res.end(bundle.outputFiles[0].text) }
    else { res.writeHead(200, { "Content-Type": "text/html" }); res.end('<div id="root" style="width:1000px;height:500px"></div><script src="/bundle.js"></script>') }
  }).listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => server.once("listening", resolve))
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  browser = await chromium.launch({ executablePath: chrome })
}, 30000)
afterAll(async () => { await browser?.close(); if (server) await new Promise<void>((resolve) => server.close(() => resolve())) })

describe.skipIf(!chrome)("historical valuation chart", () => {
  it("explains unknown acquisition costs and incomplete valuations", async () => {
    const page = await browser.newPage()
    try {
      await page.clock.install({ time: new Date("2026-11-07T12:00:00Z") })
      await page.goto(origin)
      await page.getByText("El costo no se grafica en los días con costo de adquisición desconocido.", { exact: true }).waitFor({ state: "visible" })
      await page.getByText("Los días sin una valuación completa aparecen como cortes en el gráfico.", { exact: true }).waitFor({ state: "visible" })
      expect(await page.getByText("costo desplegado", { exact: true }).count()).toBe(0)
    } finally { await page.close() }
  })
})
