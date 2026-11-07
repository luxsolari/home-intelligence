import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser } from "playwright"
type TestWindow = { calls: number; renderRows: (ids: string[], scope: string) => void; finish: () => void; refreshed?: boolean; notice: string; noticeTitle: string }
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
    window.refreshRows = () => { window.refreshed=true };
    function render(){root.render(<TransactionsTable transactions={rows} categories={[]} selectionContext={scope}/>)} render();
  ` }, bundle:true, write:false, platform:'browser', format:'iife', jsx:'automatic', define:{'process.env.NODE_ENV':'"test"','process.env':'{}'}, plugins:[{name:'stubs',setup(build: PluginBuild) {
    build.onResolve({filter:/^(next\/navigation|@\/components\/providers\/preferences|@\/features\/transactions\/actions|@\/features\/transactions\/ui\/(transaction-form|transaction-details-modal)|@\/lib\/toast)$/}, (args: {path:string}) => ({path:args.path,namespace:'stub'}))
    build.onLoad({filter:/.*/,namespace:'stub'}, (args: {path:string}) => {
      if(args.path==='next/navigation') return {contents:"export const useRouter=()=>({refresh:()=>window.refreshRows()}); export const useSearchParams=()=>new URLSearchParams()"}
      if(args.path.endsWith('preferences')) return {contents:"export const useTimezone=()=> 'UTC'; export const useTimeFormat=()=> '24h'"}
      if(args.path.endsWith('actions')) return {contents:"export const deleteMultipleTransactions=async(ids)=>{ (window.targets ||= []).push(ids); window.calls=(window.calls||0)+1; if(window.defer) await new Promise(resolve=>window.finish=resolve); if(window.reject) throw Error('lost'); if(window.unknown) return {successCount:0,pendingCount:0,errorCount:0,errors:[],outcomes:[{id:'a',status:'unknown'},{id:'b',status:'unattempted'},{id:'c',status:'unattempted'}]}; return {successCount:0,pendingCount:0,errorCount:ids.length,errors:['failed'],outcomes:ids.map(id=>({id,status:'error'}))} }; export const deleteTransaction=async(id)=>{(window.singleTargets ||= []).push(id); window.calls=(window.calls||0)+1; if(window.defer) await new Promise(resolve=>window.finish=resolve); if(window.reject) throw Error('lost'); if(window.unknown) return {success:false,unknown:true}; return {success:true} }"}
      if(args.path.endsWith('toast')) return {contents:'export const toast=(x)=>{window.notice=x.description; window.noticeTitle=x.title}'}
      return {contents:'export const TransactionForm=()=>null; export const TransactionDetailsModal=()=>null'}
    })
  }}] })
  server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(bundle.outputFiles[0].text)}else res.end('<div id="root"></div><script src="/bundle.js"></script>')}).listen(0,'127.0.0.1')
  await new Promise<void>(resolve=>server.once('listening',resolve)); origin=`http://127.0.0.1:${(server.address() as {port:number}).port}`
  if(chrome) browser=await chromium.launch({executablePath:chrome})
},30000)
afterAll(async()=>{await browser?.close();if(server) await new Promise<void>(resolve=>server.close(()=>resolve()))})
describe.skipIf(!chrome)("single deletion quarantine",()=>{
 for(const scenario of ["reject","unknown"]) it(scenario+" blocks retries across scopes and preserves unrelated selection",async()=>{
  const page=await browser.newPage(); page.setDefaultTimeout(4000); await page.goto(origin);
  await page.evaluate((scenario)=>Object.assign(window,{defer:true,[scenario]:true}),scenario);
  const row=(id:string)=>page.getByRole('row').filter({hasText:'Movement '+id});
  await row('a').getByRole('button',{name:'Acciones'}).click();
  await page.getByRole('menuitem',{name:'Eliminar',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'Eliminar'}).click();
  await expect.poll(()=>page.evaluate(()=> (window as unknown as TestWindow).calls)).toBe(1);
  await page.evaluate(()=> (window as unknown as TestWindow).renderRows(['a','d'],'two'));
  await page.keyboard.press('Escape');
  await row('d').getByRole('checkbox').click();
  await page.evaluate(()=> (window as unknown as TestWindow).finish());
  await expect.poll(()=>page.evaluate(()=> (window as unknown as TestWindow).refreshed)).toBe(true);
  await expect.poll(()=>row('a').getByRole('checkbox').isDisabled()).toBe(true);
  expect(await row('d').getByRole('checkbox').isChecked()).toBe(true);
  await row('a').getByRole('button',{name:'Acciones'}).click();
  expect(await page.getByRole('menuitem',{name:'Eliminar',exact:true}).getAttribute('data-disabled')).not.toBeNull();
  await page.keyboard.press('Escape');
  await page.evaluate(()=> (window as unknown as TestWindow).renderRows(['a','d'],'three'));
  expect(await row('a').getByRole('checkbox').isDisabled()).toBe(true);
  expect(await page.evaluate(()=> (window as unknown as TestWindow).calls)).toBe(1);
  await page.getByRole('button',{name:'Confirmar revisión'}).click();
  expect(await row('a').getByRole('checkbox').isDisabled()).toBe(false);
  await page.close();
 },30000)
 it("confirmed success does not quarantine",async()=>{
  const page=await browser.newPage(); page.setDefaultTimeout(4000); await page.goto(origin);
  const row=page.getByRole('row').filter({hasText:'Movement a'});
  await row.getByRole('button',{name:'Acciones'}).click();
  await page.getByRole('menuitem',{name:'Eliminar',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'Eliminar'}).click();
  await expect.poll(()=>page.evaluate(()=> (window as unknown as TestWindow).refreshed)).toBe(true);
  expect(await row.getByRole('checkbox').isDisabled()).toBe(false);
  expect(await page.getByRole('button',{name:'Confirmar revisión'}).count()).toBe(0);
  await page.close();
 },30000)
})
