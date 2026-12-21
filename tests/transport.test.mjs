import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {app} from '../src/http.mjs'
import {sender} from '../src/delivery.mjs'

test('REST intake → HTTP MCP client → Conduit → stdio MCP inbox',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'conduit-'))
 const key='demo'.repeat(10)
 const server=app({send:sender({CONDUIT_INBOX:dir}),keys:{demo:key}})
 server.listen(0,'127.0.0.1');await once(server,'listening')
 const base='http://127.0.0.1:'+server.address().port
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+key}
 const client=new Client({name:'conduit-test',version:'1.0.0'})
 try{
   const upload=(body,h=headers)=>fetch(base+'/v1/datasets',{method:'POST',headers:h,body:JSON.stringify(body)})
   assert.equal((await upload({},{})).status,401)
   assert.equal((await upload({},{...headers,Origin:'https://invalid.example'})).status,403)
   assert.equal((await upload({name:'bad',csv:'a,a\n1,2'})).status,400)
   assert.equal((await fetch(base+'/v1/datasets')).status,405)
   const batch={name:'pilot',csv:'sku,available,minimum,private\nQ1,2,3,secret\nQ2,3,2,secret\nQ3,wrong,2,secret'}
   const res=await upload(batch)
   assert.equal(res.status,201)
   assert.equal((await upload(batch)).status,200)
   const {id:dataset}=await res.json()
   await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers}}))
   const call=async(name,args)=>{const r=await client.callTool({name,arguments:args});assert.ok(!r.isError,r.content[0]?.text);return r.structuredContent}
   assert.equal((await call('workspace',{})).datasets.length,1)
   const {suggested:map}=await call('mapping',{dataset,type:'stock'})
   const {id}=await call('preview',{dataset,type:'stock',map})
   const run=await call('deliver',{id,confirm:true})
   assert.equal(run.status,'sent')
   const again=await call('deliver',{id,confirm:true})
   assert.equal(again.attempts,1)
   const out=await readFile(join(dir,run.receipt.id+'.json'),'utf8')
   assert.ok(!out.includes('secret'))
   assert.deepEqual(JSON.parse(out).records.map(x=>x.key),['Q1'])
   assert.equal((await call('inspect',{id})).events.at(-1).action,'sent')
 }finally{await client.close();server.close();await rm(dir,{recursive:true,force:true})}
})
