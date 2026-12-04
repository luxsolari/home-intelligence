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
    stdin: { resolveDir: process.cwd(), sourcefile: "selective-clear-entry.tsx", loader: "tsx", contents: `
      import React from 'react'; import {createRoot} from 'react-dom/client';
      import {SettingsData} from './features/settings/ui/settings-sistema';
      window.previews=[]; window.clears=[]; window.messages=[]; window.refreshes=0;
      createRoot(document.getElementById('root')).render(<SettingsData stats={{accounts:2,transactions:5}} isAdmin={true}/>);
    ` },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"test"', "process.env": "{}" },
    plugins: [{ name: "stubs", setup(build: PluginBuild) {
      build.onResolve({ filter: /^(next\/navigation|@\/features\/settings\/actions|@\/features\/settings\/ui\/settings-finance|@\/lib\/toast)$/ },
        (args) => ({ path: args.path, namespace: "stub" }))
      build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => {
        if (args.path === "next/navigation") return { contents: "export const useRouter=()=>({refresh:()=>window.refreshes++})" }
        if (args.path.endsWith("/actions")) return { contents: `
          export const getClearCategoryImpact=async(category)=>{window.previews.push(category);return {success:true,count:2,linkedTransactions:3}};
          export const clearDataCategory=async(category)=>{window.clears.push(category);return {success:true}};
          export const upsertGlobalSetting=async()=>({success:true});
          export const upsertSetting=async()=>({success:true});` }
        if (args.path.endsWith("/settings-finance")) return { contents: "export const SettingsProjections=()=>null; export const SettingsRates=()=>null" }
        return { contents: "export const toast=(message)=>window.messages.push(message)" }
      })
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

describe.skipIf(!chrome)("selective clear in a browser", () => {
  it("previews account cascades and requires the exact confirmation before deleting", async () => {
    const page = await browser.newPage()
    await page.goto(origin)
    await page.getByText("Cuentas (2)", { exact: true }).locator("..").locator("..")
      .getByRole("button", { name: "Eliminar" }).click()
    await expect.poll(() => page.getByRole("dialog").count()).toBe(1)
    const dialog = page.getByRole("dialog")
    expect(await dialog.textContent()).toContain("2 registros")
    expect(await dialog.textContent()).toContain("3 movimientos vinculados")
    const submit = dialog.getByRole("button", { name: "Eliminar categoría" })
    expect(await submit.isDisabled()).toBe(true)
    await dialog.getByPlaceholder("CONFIRMAR").fill("confirmar")
    expect(await submit.isDisabled()).toBe(true)
    await dialog.getByPlaceholder("CONFIRMAR").fill("CONFIRMAR")
    await submit.click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { clears: string[] }).clears)).toEqual(["accounts"])
    expect(await page.evaluate(() => (window as unknown as { previews: string[] }).previews)).toEqual(["accounts"])
    await page.close()
  }, 30000)
})
