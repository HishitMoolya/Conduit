import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { fileURLToPath } from 'node:url'
import { hash } from './service.mjs'

export function sender(env=process.env){
  const sheet=env.CONDUIT_SHEET
  const label=sheet?'Google Sheets · '+hash(sheet).slice(0,10):'Operations inbox'
  async function send(packet){
    const client=new Client({name:'conduit',version:'0.1.0'})
    const transport=new StdioClientTransport(sheet?
      {command:'mcp-google-sheets',args:[],env:{
        SERVICE_ACCOUNT_PATH:env.SERVICE_ACCOUNT_PATH||'',ENABLED_TOOLS:'get_sheet_data,update_cells,create_sheet,list_sheets'}}:
      {command:process.execPath,args:[fileURLToPath(new URL('./inbox.mjs',import.meta.url))],
        env:{CONDUIT_INBOX:env.CONDUIT_INBOX||'.data/inbox'}})
    async function call(name,args){
      const result=await client.callTool({name,arguments:args},undefined,{timeout:10000})
      if(result.isError)throw Error('Receiver error')
      if(result.structuredContent)return result.structuredContent
      if(name==='list_sheets'){
        const all=result.content.map(c=>c.text)
        if(!all.length)return []
        if(all.length===1 && all[0].startsWith('['))return JSON.parse(all[0])
        return all
      }
      return JSON.parse(result.content[0].text)
    }
    try{
      await client.connect(transport,{timeout:10000})
      if(!sheet){
        const response=await call('accept_exceptions',packet)
        if(response.id!==packet.id || response.count!==packet.records.length)throw Error('Receipt mismatch')
        return {id:response.id,count:response.count,destination:label}
      }
      return await toSheet(call,sheet,packet,label)
    }finally{await client.close().catch(()=>{})}
  }
  return Object.assign(send,{label})
}

// An isolated tab per packet avoids append-on-retry duplicates. Never overwrite
// unexpected values. Prefix all dynamic cells to avoid spreadsheet evaluation.
export async function toSheet(call,spreadsheet_id,p,label){
  const tab='conduit_'+p.id
  const data=[['Reference','Queue','Reason','Source row'],...p.records.map(r=>[
    'ID: '+r.key,'Team: '+p.team,'Rule: '+r.reason,'Row: '+r.row])]
  const args={spreadsheet_id,sheet:tab,range:'A1:D'+data.length}
  const read=async()=>{
    const v=await call('get_sheet_data',args)
    if(!Array.isArray(v.valueRanges))throw Error('Missing range')
    return v.valueRanges[0].values??[]
  }
  const tabs=await call('list_sheets',{spreadsheet_id})
  const names=Array.isArray(tabs)?tabs:tabs.result
  if(!Array.isArray(names))throw Error('Unrecognized tab list')
  if(!names.includes(tab))await call('create_sheet',{spreadsheet_id,title:tab})
  const old=await read()
  if(!old.length)await call('update_cells',{...args,data})
  if(JSON.stringify(await read())!==JSON.stringify(data))throw Error('Check the destination before retrying.')
  return {id:p.id,count:p.records.length,destination:label,tab}
}
