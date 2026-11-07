import { afterAll, beforeAll, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser } from "playwright"
type PluginBuild = {
  onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }) => void
  onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void
}

type TestWindow = Window & {
  calls: Array<{ action: string; id: string | null; data: Record<string, FormDataEntryValue> }>
  toasts: Array<{ description?: string }>
  result: { success: boolean; error?: string }
  reject: (error: Error) => void
  save: (action: string, id: string | null, form: FormData) => Promise<{ success: boolean; error?: string }>
}

const esbuild = createRequire(require.resolve("vitest/package.json"))("esbuild")
const executablePath = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(), "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p): p is string => !!p && existsSync(p))
let browser: Browser, server: Server, origin: string

beforeAll(async () => {
  const bundle = await esbuild.build({ stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {TransactionForm} from './features/transactions/ui/transaction-form';
    function App(){const [open,setOpen]=React.useState(true); return <><button id="reopen" onClick={()=>setOpen(true)}>Open</button>{open && <TransactionForm open={open} onOpenChange={setOpen} categories={[]} transaction={{id: "tx1", transaction_type: "expense", description: "original", transaction_date: "2026-01-01"}} />}</>}
    createRoot(document.getElementById('root')).render(<App/>);
  ` }, bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", plugins: [{ name: "boundary", setup(build: PluginBuild) {
    build.onResolve({ filter: /^(next\/link|@\/components\/ui\/(form-basics|selections|dialog)|@\/components\/providers\/preferences|@\/components\/financial\/money-inputs|@\/features\/transactions\/actions|@\/features\/accounts\/actions|@\/features\/investments\/actions\/portfolio|@\/lib\/toast)$/ }, (a) => ({ path: a.path, namespace: "stub" }))
    build.onLoad({ filter: /.*/, namespace: "stub" }, (a) => {
      const p = a.path
      if (p === 'next/link') return { contents: "import React from 'react'; export default p=>React.createElement('a',p) ", resolveDir: process.cwd() }
      if (p.endsWith('form-basics')) return { contents: `import React from 'react'; export const Input=p=><input {...p}/>; export const Textarea=p=><textarea {...p}/>; export const Label=p=><label {...p}/>; export const Button=({pending,variant,...p})=><button {...p}/>; export const LoadingOverlay=()=>null`, loader: 'tsx', resolveDir: process.cwd() }
      if (p.endsWith('dialog')) return { contents: `import React from 'react'; export const Dialog=({open,children})=>open?children:null; export const DialogContent=({children})=><div role="dialog">{children}</div>; export const DialogHeader=({children})=><div>{children}</div>; export const DialogTitle=({children})=><h2>{children}</h2>; export const DialogDescription=({children})=><p>{children}</p>; export const DialogFooter=({children})=><div>{children}</div>`, loader:'tsx', resolveDir:process.cwd() }
      if (p.endsWith('selections')) return { contents: `import React from 'react'; export const Select=({children})=><div>{children}</div>; export const SelectTrigger=({children})=><div>{children}</div>; export const SelectContent=()=>null; export const SelectItem=()=>null; export const SelectValue=()=>null`, loader:'tsx', resolveDir:process.cwd() }
      if (p.endsWith('money-inputs')) return { contents: `import React from 'react'; export const AmountInput=p=><input {...p}/>; export const MultiCurrencyAmounts=({names})=><><input name={names.ars}/><input name={names.usdOficial}/><input name={names.usdCrypto}/></>`, loader:'tsx', resolveDir:process.cwd() }
      if (p.endsWith('preferences')) return { contents: `export const useTimezone=()=>"UTC"` }
      if (p.endsWith('toast')) return { contents: `export const toast=x=>window.toasts.push(x)` }
      if (p.endsWith('transactions/actions')) return { contents: `export const createTransaction=f=>window.save('create',null,f); export const updateTransaction=(id,f)=>window.save('update',id,f)` }
      if (p.endsWith('accounts/actions')) return { contents: `export const getAccountsWithBalances=async()=>({success:true,balances:{}})` }
      return { contents: `export const getInvestmentOverview=async()=>({success:false})` }
    })
  } }] })
  server = createServer((req,res)=> { if(req.url === '/bundle.js') { res.writeHead(200,{'Content-Type':'text/javascript'}); res.end(bundle.outputFiles[0].text) } else {res.end('<div id="root"></div><script src="/bundle.js"></script>')} }).listen(0,'127.0.0.1')
  await new Promise<void>(r=>server.once('listening',r)); origin=`http://127.0.0.1:${(server.address() as {port:number}).port}`
  if (!executablePath) throw new Error('Local Chromium executable unavailable')
  browser=await chromium.launch({executablePath})
},30000)
afterAll(async()=>{await browser?.close(); if(server) await new Promise<void>(r=>server.close(()=>r()))})

it('requires acknowledgement after an unclassified edit failure and preserves the draft', async()=>{
  const page=await browser.newPage()
  try {
    await page.addInitScript(()=>{const w=window as unknown as TestWindow; w.calls=[]; w.toasts=[]; w.save=async(action,id,form)=>{w.calls.push({action,id,data:Object.fromEntries(form)}); return {success:false,error:'connection lost'}}})
    await page.goto(origin); await page.locator('[name=description]').fill('draft'); await page.locator('[name=notes]').fill('keep'); await page.locator('button[type=submit]').click()
    await expect.poll(()=>page.getByRole('alert').count()).toBe(1)
    expect(await page.getByRole('alert').innerText()).toMatch(/edici[oó]n[\s\S]*solicitud|solicitud[\s\S]*edici[oó]n/i)
    expect(await page.locator('[name=description]').inputValue()).toBe('draft')
    expect(await page.locator('[name=notes]').inputValue()).toBe('keep')
    await page.locator('form').evaluate((form:HTMLFormElement)=>form.requestSubmit())
    expect(await page.evaluate(()=>(window as unknown as TestWindow).calls.length)).toBe(1)
    await page.getByRole('checkbox').check(); await page.locator('button[type=submit]').click()
    await expect.poll(()=>page.evaluate(()=>(window as unknown as TestWindow).calls.length)).toBe(2)
    expect(await page.getByRole('checkbox').isChecked()).toBe(false)
  } finally {await page.close()}
})

it('retains the lock and warning when an edit throws after close and reopen', async()=>{
  const page=await browser.newPage()
  try {
    await page.addInitScript(()=>{const w=window as unknown as TestWindow; w.calls=[]; w.toasts=[]; w.save=(action,id,form)=>{w.calls.push({action,id,data:Object.fromEntries(form)}); return new Promise((_,reject)=>{w.reject=reject})}})
    await page.goto(origin); await page.locator('[name=description]').fill('first'); await page.locator('button[type=submit]').click()
    await page.getByText('Cancelar').click(); await page.locator('#reopen').click()
    await page.locator('[name=description]').fill('new draft')
    await page.locator('form').evaluate((form:HTMLFormElement)=>form.requestSubmit())
    expect(await page.evaluate(()=>(window as unknown as TestWindow).calls.length)).toBe(1)
    await page.evaluate(()=>(window as unknown as TestWindow).reject(Error('lost')))
    await expect.poll(()=>page.getByRole('alert').count()).toBe(1)
    expect(await page.locator('[name=description]').inputValue()).toBe('new draft')
    expect(await page.locator('button[type=submit]').isDisabled()).toBe(true)
    await page.getByText('Cancelar').click(); await page.locator('#reopen').click()
    expect(await page.getByRole('alert').count()).toBe(1)
    expect(await page.locator('button[type=submit]').isDisabled()).toBe(true)
  } finally { await page.close() }
})
