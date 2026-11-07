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
const chrome = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(), "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p): p is string => Boolean(p && existsSync(p)))
let server: Server, browser: Browser, origin: string
beforeAll(async () => {
  const bundle = await esbuild.build({ stdin: { resolveDir: process.cwd(), sourcefile: "bulk-selection-entry.tsx", loader: "tsx", contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {TransactionsTable} from './features/transactions/ui/transactions-list';
    const make = id => ({id, description: 'Movement '+id, transaction_date:'2026-01-01', transaction_type:'expense', amount_ars:10, amount_usd_oficial:0, amount_usd_crypto:0, category:null, creator:null, updater:null});
    let rows=['a','b','c'].map(make), scope='one'; const root=createRoot(document.getElementById('root'));
    window.renderRows = (ids, nextScope=scope) => { rows=ids.map(make); scope=nextScope; render() };
    window.refreshRows = () => { window.refreshed=true; rows=['b','c'].map(make); render() };
    function render(){root.render(<TransactionsTable transactions={rows} categories={[]} selectionContext={scope}/>)} render();
  ` }, bundle:true, write:false, platform:'browser', format:'iife', jsx:'automatic', define:{'process.env.NODE_ENV':'"test"','process.env':'{}'}, plugins:[{name:'stubs',setup(build: PluginBuild) {
    build.onResolve({filter:/^(next\/navigation|@\/components\/providers\/preferences|@\/features\/transactions\/actions|@\/features\/transactions\/ui\/(transaction-form|transaction-details-modal)|@\/lib\/toast)$/}, (args: {path:string}) => ({path:args.path,namespace:'stub'}))
    build.onLoad({filter:/.*/,namespace:'stub'}, (args: {path:string}) => {
      if(args.path==='next/navigation') return {contents:"export const useRouter=()=>({refresh:()=>window.refreshRows()}); export const useSearchParams=()=>new URLSearchParams()"}
      if(args.path.endsWith('preferences')) return {contents:"export const useTimezone=()=> 'UTC'; export const useTimeFormat=()=> '24h'"}
      if(args.path.endsWith('actions')) return {contents:"export const deleteMultipleTransactions=async(ids)=>{ window.calls=(window.calls||0)+1; if(window.defer) await new Promise(resolve=>window.finish=resolve); return {successCount:1,pendingCount:1,errorCount:1,errors:['failed'],outcomes:[{id:'a',status:'success'},{id:'b',status:'error'},{id:'c',status:'pending'}]} }; export const deleteTransaction=()=>{}"}
      if(args.path.endsWith('toast')) return {contents:'export const toast=()=>{}'}
      return {contents:'export const TransactionForm=()=>null; export const TransactionDetailsModal=()=>null'}
    })
  }}] })
  server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(bundle.outputFiles[0].text)}else res.end('<div id="root"></div><script src="/bundle.js"></script>')}).listen(0,'127.0.0.1')
  await new Promise<void>(resolve=>server.once('listening',resolve)); origin=`http://127.0.0.1:${(server.address() as {port:number}).port}`
  if(chrome) browser=await chromium.launch({executablePath:chrome})
},30000)
afterAll(async()=>{await browser?.close();if(server) await new Promise<void>(resolve=>server.close(()=>resolve()))})
describe.skipIf(!chrome)('bulk selection in a browser',()=>{
  it('retains only the failed selectable row after refresh and clears it on scope change',async()=>{
    const page=await browser.newPage(); await page.goto(origin)
    await page.getByRole('checkbox',{name:'Seleccionar todas'}).click()
    await page.getByRole('button',{name:'Eliminar selección'}).click()
    await page.getByRole('alertdialog').getByRole('button',{name:'Eliminar'}).click()
    await expect.poll(()=>page.getByText('1 transacciones seleccionadas').count()).toBe(1)
    const boxes=page.getByRole('checkbox',{name:'Seleccionar transacción'})
    expect(await boxes.nth(0).getAttribute('data-state')).toBe('checked')
    expect(await boxes.nth(1).getAttribute('data-state')).toBe('unchecked')
    await page.evaluate(()=> (window as unknown as {renderRows:(ids:string[], scope:string)=>void}).renderRows(['b','c'],'two'))
    await expect.poll(()=>page.getByText('1 transacciones seleccionadas').count()).toBe(0)
    await page.close()
  },30000)
  it('does not apply an old result to a newly selected scope',async()=>{
    const page=await browser.newPage(); await page.goto(origin)
    await page.evaluate(()=>{(window as unknown as {defer:boolean}).defer=true})
    await page.getByRole('checkbox',{name:'Seleccionar todas'}).click()
    await page.getByRole('button',{name:'Eliminar selección'}).click()
    await page.getByRole('alertdialog').getByRole('button',{name:'Eliminar'}).click()
    await page.evaluate(()=> (window as unknown as {renderRows:(ids:string[], scope:string)=>void}).renderRows(['b','c'],'two'))
    await page.getByRole('checkbox',{name:'Seleccionar todas'}).click()
    await page.evaluate(()=> (window as unknown as {finish:()=>void}).finish())
    await expect.poll(()=>page.evaluate(()=> (window as unknown as {refreshed?:boolean}).refreshed)).toBe(true)
    await expect.poll(()=>page.getByText('2 transacciones seleccionadas').count()).toBe(1)
    expect(await page.evaluate(()=> (window as unknown as {calls:number}).calls)).toBe(1)
    await page.close()
  },30000)
})
