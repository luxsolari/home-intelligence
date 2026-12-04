import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser } from "playwright"

type PluginBuild = {
  onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }) => void
  onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void
}
const esbuild = createRequire(require.resolve("vitest/package.json"))("esbuild")
const chrome = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(), "C:/Program Files/Google/Chrome/Application/chrome.exe"]
  .find((path): path is string => Boolean(path && existsSync(path)))
let server: Server, browser: Browser, origin: string

beforeAll(async () => {
  const bundle = await esbuild.build({
    stdin: { resolveDir: process.cwd(), sourcefile: "statement-download-entry.tsx", loader: "tsx", contents: `
      import React from 'react'; import {createRoot} from 'react-dom/client';
      import {StatementDownload} from './features/transactions/ui/statement-download';
      window.requests=[]; window.messages=[];
      window.fetch=async url => { window.requests.push(String(url)); return new Response('account;balance\\nCuenta;100', {
        status:200, headers:{'Content-Disposition':'attachment; filename="statement.csv"'}
      }) };
      createRoot(document.getElementById('root')).render(<StatementDownload accounts={[
        {id:'20000000-0000-4000-8000-000000000001',name:'Cuenta',currency:'ARS'}
      ]}/>);
    ` },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"test"', "process.env": "{}" },
    plugins: [{ name: "stubs", setup(build: PluginBuild) {
      build.onResolve({ filter: /^@\/lib\/toast$/ }, (args) => ({ path: args.path, namespace: "stub" }))
      build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
        contents: "export const toast=(message)=>window.messages.push(message)",
      }))
    } }],
  })
  server = createServer((request, response) => {
    if (request.url === "/bundle.js") {
      response.writeHead(200, { "Content-Type": "text/javascript" })
      response.end(bundle.outputFiles[0].text)
    } else response.end('<div id="root"></div><script src="/bundle.js"></script>')
  }).listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => server.once("listening", resolve))
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  if (chrome) browser = await chromium.launch({ executablePath: chrome })
}, 30000)

afterAll(async () => {
  await browser?.close()
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe.skipIf(!chrome)("statement download in a browser", () => {
  it("requires an account and submits the selected complete-calendar preset", async () => {
    const page = await browser.newPage({ acceptDownloads: true })
    await page.goto(origin)
    const csv = page.getByRole("button", { name: "Descargar CSV" })
    expect(await csv.isDisabled()).toBe(true)
    await page.getByRole("combobox", { name: "Cuenta" }).click()
    await page.getByRole("option", { name: "Cuenta (ARS)" }).click()
    await csv.click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { requests: string[] }).requests.length)).toBe(1)
    const url = await page.evaluate(() => (window as unknown as { requests: string[] }).requests[0])
    expect(url).toContain("preset=last-month")
    expect(url).toContain("account=20000000-0000-4000-8000-000000000001")
    await page.close()
  }, 30000)

  it("uses inclusive custom dates and blocks inverted dates", async () => {
    const page = await browser.newPage({ acceptDownloads: true })
    await page.goto(origin)
    await page.getByRole("combobox", { name: "Cuenta" }).click()
    await page.getByRole("option", { name: "Cuenta (ARS)" }).click()
    await page.getByRole("combobox", { name: "Período" }).click()
    await page.getByRole("option", { name: "Personalizado" }).click()
    await page.getByLabel("Desde").fill("2026-11-30")
    await page.getByLabel("Hasta").fill("2026-11-01")
    expect(await page.getByRole("button", { name: "Descargar PDF" }).isDisabled()).toBe(true)
    await page.getByLabel("Desde").fill("2026-11-01")
    await page.getByRole("button", { name: "Descargar PDF" }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { requests: string[] }).requests.length)).toBe(1)
    const url = await page.evaluate(() => (window as unknown as { requests: string[] }).requests[0])
    expect(url).toContain("format=pdf")
    expect(url).toContain("from=2026-11-01")
    expect(url).toContain("to=2026-11-01")
    await page.close()
  }, 30000)
})
