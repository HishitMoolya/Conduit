import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {z} from 'zod'
import {empty,hash} from './service.mjs'
import {check} from './rules.mjs'

// No external services, credentials, shared demo account or persistent storage.
export function demoStore(now=Date.now){
  const sessions=new Map()
  const sweep=()=>{
    for(const [id,item] of sessions)if(item.expires<=now())sessions.delete(id)
  }
  const timer=setInterval(sweep,30000)
  timer.unref()
  return {
    close:()=>clearInterval(timer),
    async tx(id,fn){
      sweep()
      const existing=sessions.get(id)
      check(existing||sessions.size<120,'Demo busy. Please try again in a few minutes.')
      const state=structuredClone(existing?.state??empty())
      const result=fn(state)
      check(state.datasets.length<=10 && state.runs.length<=24 && Buffer.byteLength(JSON.stringify(state))<=400000,
        'This demo session is full. Open a fresh tab to start over.')
      sessions.set(id,{state,expires:now()+20*60000})
      return structuredClone(result)
    }
  }
}
export async function demoSend(packet){
  const client=new Client({name:'conduit-demo',version:'1.0.0'})
  const inbox=new McpServer({name:'temporary-inbox',version:'1.0.0'})
  inbox.registerTool('accept_exceptions',{inputSchema:{
    id:z.string().length(64),type:z.string(),team:z.string(),
    records:z.array(z.object({key:z.string(),row:z.number().int(),reason:z.string()})).min(1).max(100)
  }},async data=>({content:[{type:'text',text:JSON.stringify(data)}]}))
  const [a,b]=InMemoryTransport.createLinkedPair()
  try{
    await inbox.connect(b)
    await client.connect(a)
    const result=await client.callTool({name:'accept_exceptions',arguments:packet})
    if(result.isError)throw Error('Inbox refused packet')
    const received=JSON.parse(result.content[0].text)
    if(received.id!==packet.id||received.team!==packet.team||received.type!==packet.type||
       hash(received.records.map(r=>[r.row,r.key,r.reason]))!==hash(packet.records.map(r=>[r.row,r.key,r.reason])))throw Error('Receipt mismatch')
    return {id:received.id,count:received.records.length,destination:demoSend.label,packet:received}
  }finally{await client.close();await inbox.close()}
}
demoSend.label='Temporary inbox'
