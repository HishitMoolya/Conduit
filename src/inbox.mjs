// A separate, local MCP receiver for an operations team.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { mkdir, writeFile, readFile, link, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'

const server=new McpServer({name:'operations-inbox',version:'1.0.0'})
const dir=process.env.CONDUIT_INBOX||'.data/inbox'
const schema={id:z.string().regex(/^[a-f0-9]{64}$/),team:z.string().max(40),type:z.string().max(30),
  records:z.array(z.object({row:z.number().int(),key:z.string().max(100),reason:z.string().max(180)})).min(1).max(500)}
server.registerTool('accept_exceptions',{inputSchema:schema,description:'Store an immutable review packet.'},async packet=>{
  await mkdir(dir,{recursive:true,mode:0o700})
  const path=join(dir,packet.id+'.json'),tmp=join(dir,randomUUID()+'.tmp')
  const bytes=JSON.stringify(packet,null,2)
  await writeFile(tmp,bytes,{flag:'wx',mode:0o600})
  try{await link(tmp,path)}catch(e){
    if(e.code!=='EEXIST')throw e
  }finally{await unlink(tmp)}
  if(await readFile(path,'utf8')!==bytes)throw Error('Packet differs')
  return {content:[{type:'text',text:JSON.stringify({id:packet.id,count:packet.records.length})}]}
})
await server.connect(new StdioServerTransport())
