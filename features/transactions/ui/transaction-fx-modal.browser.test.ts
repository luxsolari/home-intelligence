import { afterAll, beforeAll, expect, it } from "vitest"
import { createRequire } from "node:module"
import { createServer, type Server } from "node:http"
import { existsSync } from "node:fs"
import { chromium, type Browser } from "playwright"
const esbuild = createRequire(require.resolve("vitest/package.json"))("esbuild")
const executablePath = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, chromium.executablePath(), "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p): p is string => !!p && existsSync(p))
let browser: Browser, server: Server, origin: string
beforeAll(async () => {
  const bundle = await esbuild.build({ stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {TransactionDetailsModal} from './features/transactions/ui/transaction-details-modal';
    const t={id:'tx',description:'FX test',transaction_type:'transfer',transaction_date:'2020-01-02',created_at:'2020-01-02T12:00:00Z',updated_at:'2020-01-02T12:00:00Z',amount_ars:0,amount_usd_oficial:10,amount_usd_crypto:0,investment_transfer_provenance:{transaction_id:'tx'},transaction_fx_projection:{ars:1000,usd_oficial:10,usd_crypto:null}};
    createRoot(document.getElementById('root')).render(<TransactionDetailsModal transaction={t} open onOpenChange={()=>{}}/>);
  ` }, bundle:true, write:false, platform:'browser', format:'iife', jsx:'automatic', plugins:[{name:'boundary',setup(build: {onResolve: (options: {filter: RegExp}, callback: (args: {path: string}) => {path: string; namespace: string}) => void; onLoad: (options: {filter: RegExp; namespace: string}, callback: (args: {path: string}) => {resolveDir: string; loader: 'tsx'; contents: string}) => void}) {
    build.onResolve({filter:/^(next\/link|@\/components\/ui\/(dialog|display)|@\/components\/providers\/preferences)$/},(a:{path:string})=>({path:a.path,namespace:'stub'}))
    build.onLoad({filter:/.*/,namespace:'stub'},(a:{path:string})=>({resolveDir:process.cwd(),loader:'tsx',contents:a.path==='next/link'?`import React from 'react'; export default p=><a {...p}/>`:a.path.endsWith('preferences')?`export const useTimezone=()=>"UTC",useTimeFormat=()=>"24h"`:a.path.endsWith('display')?`import React from 'react'; export const Badge=({children})=><span>{children}</span>`:`import React from 'react'; export const Dialog=({children})=><div>{children}</div>,DialogContent=({children})=><div role="dialog">{children}</div>,DialogHeader=({children})=><div>{children}</div>,DialogTitle=({children})=><h2>{children}</h2>,DialogDescription=({children})=><p>{children}</p>`}))
  }}] })
  server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(bundle.outputFiles[0].text)}else res.end('<div id="root"></div><script src="/bundle.js"></script>')}).listen(0,'127.0.0.1')
  await new Promise<void>(r=>server.once('listening',r)); origin=`http://127.0.0.1:${(server.address() as {port:number}).port}`
  if(!executablePath) throw new Error('Local Chromium executable unavailable')
  browser=await chromium.launch({executablePath})
},30000)
afterAll(async()=>{await browser?.close();if(server) await new Promise<void>(r=>server.close(()=>r()))})
it('shows reference FX and an unpriced currency without treating raw zero as the display value',async()=>{
  const page=await browser.newPage()
  try { await page.goto(origin); const dialog=page.getByRole('dialog'); await expect.poll(()=>dialog.innerText()).toContain('Sin valuación'); const text=await dialog.innerText(); expect(text).toMatch(/1\.000,00/); expect(text).toContain('no modifican los movimientos de efectivo') } finally { await page.close() }
})
