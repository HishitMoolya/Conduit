import {demoStore,demoSend} from './demo.mjs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { parse } from 'csv-parse/sync'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { check, InputError } from './rules.mjs'
import { service, memory, hash } from './service.mjs'
import { sender } from './delivery.mjs'

const ref=z.string().regex(/^[a-f0-9]{64}$/)
const registry=[
  ['workspace','list','List import metadata, recipes and recent runs.',{}],
  ['mapping','map','Suggest source columns. Returns up to three example rows.',{dataset:ref,type:z.string()}],
  ['preview','plan','Freeze the mapping and classify the source without delivery.',
    {dataset:ref,type:z.string(),map:z.record(z.string().max(80)),options:z.object({
      team:z.string().max(40),direction:z.enum(['above','below']),limit:z.number()
    }).optional()}],
  ['inspect','inspect','Inspect held rows, decisions, audit events and delivery receipt.',{id:ref}],
  ['deliver','deliver','Send only exceptions to the configured queue. Confirm after operator review.',{id:ref,confirm:z.literal(true)}]
]
async function mcp(req,res,body,api){
  const server=new McpServer({name:'conduit',version:'0.1.0'})
  for(const [name,method,description,inputSchema] of registry){
    server.registerTool(name,{description,inputSchema,annotations:{readOnlyHint:['list','map','inspect'].includes(method)}},async args=>{
      try{
        const output=await api[method](args)
        return {content:[{type:'text',text:JSON.stringify(output)}],structuredContent:output}
      }catch(e){
        return {isError:true,content:[{type:'text',text:e instanceof InputError?e.message:'Storage unavailable. Inspect this run before retrying.'}]}
      }
    })
  }
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
  await server.connect(transport)
  res.on('close',()=>server.close().catch(()=>{}))
  await transport.handleRequest(req,res,body)
}
async function json(req){
  check(req.headers['content-type']?.split(';')[0]==='application/json','Send JSON.')
  const chunks=[]
  let total=0
  for await(const chunk of req){
    total+=chunk.length
    check(total<=256*1024,'Request exceeds 256 KiB.')
    chunks.push(chunk)
  }
  try{return JSON.parse(Buffer.concat(chunks).toString())}catch{throw new InputError('Invalid JSON.')}
}
const assets=new Map([['/sans.woff2',['../node_modules/@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2','font/woff2']],['/',['../web/index.html','text/html']],['/app.js',['../web/app.js','text/javascript']],
  ['/style.css',['../web/style.css','text/css']],['/examples.json',['../examples/exports.json','application/json']]])
export function app({store=memory(),send=sender(),keys={},origin,demo=false}={}){
  if(demo){
    if(Object.keys(keys).length||process.env.DATABASE_URL||process.env.CONDUIT_SHEET)throw Error('Do not mount live credentials in public mode')
    store=demoStore()
    send=demoSend
  }
  let budget=240,last=Date.now()
  const auth=new Map()
  for(const [space,key] of Object.entries(keys)){
    if(!/^[a-z0-9_-]{1,48}$/.test(space)||typeof key!=='string'||key.length<32||auth.has(hash(key)))throw Error('Invalid workspace keys')
    auth.set(hash(key),space)
  }
  if(!demo && !auth.size && (origin||process.env.CONDUIT_SHEET||process.env.DATABASE_URL))throw Error('Workspace keys required')
  if(auth.size>1 && process.env.CONDUIT_SHEET)throw Error('Use a separate deployment for each Google Sheet.')
  const server=createServer(async(req,res)=>{
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cache-Control','no-store')
    const respond=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))}
    try{
      if(req.url==='/healthz' && req.method==='GET')return respond(200,{ok:true})
      const local=['127.0.0.1','localhost'].map(h=>'http://'+h+':'+req.socket.localPort)
      const allowed=origin?[origin]:local
      if(!allowed.some(o=>new URL(o).host===req.headers.host) ||
        (req.headers.origin&&!allowed.includes(req.headers.origin)))return respond(403,{error:'Invalid origin.'})
      if(req.method==='GET'&&assets.has(req.url)){
        const [path,mime]=assets.get(req.url)
        const data=await readFile(new URL(path,import.meta.url))
        res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'});return res.end(data)
      }
      if(!['/mcp','/v1/datasets'].includes(req.url))return respond(404,{error:'Unknown route.'})
      if(req.method!=='POST'){res.setHeader('Allow','POST');return respond(405,{error:'Use POST.'})}
      const key=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
      if(demo){
        const now=Date.now()
        budget=Math.min(240,budget+(now-last)*0.02);last=now
        if(budget<1)return respond(429,{error:'Demo busy. Try again shortly.'})
        budget--
        if(!/^[a-f0-9-]{36}$/.test(req.headers['x-conduit-session']||''))return respond(400,{error:'Open the demo in a new tab.'})
      }
      const space=demo?hash(req.headers['x-conduit-session']):auth.size?auth.get(hash(key||'')):'sandbox'
      if(!space)return respond(401,{error:'Enter your workspace key.'})
      const body=await json(req)
      const api=service(store,space,send)
      const list=api.list
      api.list=async()=>({...await list(),sandbox:!auth.size,demo})
      if(req.url==='/mcp')return await mcp(req,res,body,api)
      check(body && typeof body==='object' && (Array.isArray(body.rows)!==(typeof body.csv==='string')),'Supply rows or CSV.')
      let rows=body.rows
      if(typeof body.csv==='string'){
        try{rows=parse(body.csv,{bom:true,skip_empty_lines:true,columns:h=>{
          if(h.length!==new Set(h).size)throw Error('Duplicate')
          return h
        }})}catch{throw new InputError('Check CSV headers, quotes and row widths.')}
      }
      if(demo)check(rows.length<=100 && Buffer.byteLength(JSON.stringify(rows))<=32768,'The hosted demo accepts up to 100 rows and 32 KiB of parsed data.')
      const receipt=await api.ingest({name:body.name,rows})
      respond(receipt.replayed?200:201,receipt)
    }catch(e){
      if(res.headersSent)return res.end()
      respond(e instanceof InputError?400:500,{error:e instanceof InputError?e.message:'Operation failed.'})
    }
  })
  if(demo)server.on("close",store.close)
  return server
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {PORT=7860,WORKSPACE_KEYS='{}',DATABASE_URL}=process.env
  const demo=process.env.CONDUIT_DEMO==='1'
  const PUBLIC_ORIGIN=process.env.PUBLIC_ORIGIN||(demo?process.env.RENDER_EXTERNAL_URL:undefined)
  if(PUBLIC_ORIGIN && !/^https:\/\/[^/]+$/.test(PUBLIC_ORIGIN))throw Error('Provide the external HTTPS origin.')
  const store=DATABASE_URL?await (await import('./postgres.mjs')).postgres(DATABASE_URL):memory()
  const host=PUBLIC_ORIGIN?'0.0.0.0':'127.0.0.1'
  app({store,demo,keys:JSON.parse(WORKSPACE_KEYS),origin:PUBLIC_ORIGIN}).listen(Number(PORT),host,()=>console.log('Conduit ready:',PUBLIC_ORIGIN||'http://127.0.0.1:'+PORT))
}
