import { randomUUID, createHash } from 'node:crypto'
import { check, columns, preview, recipes, suggest } from './rules.mjs'

export const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const empty = () => ({datasets:[],runs:[],events:[]})
export function memory(){
  const data=new Map()
  return {async tx(space,fn){
    const state=structuredClone(data.get(space)??empty())
    const result=fn(state)
    data.set(space,state)
    return structuredClone(result)
  }}
}
function event(s,run,action,time,details={}){
  s.events.push({run,action,time:new Date(time).toISOString(),...details})
}
function find(list,id){const x=list.find(x=>x.id===id);check(x,'Record not found.');return x}
function info({rows,...d}){return {...d,count:rows.length}}
function brief({items,...r}){return r}
export function service(store,space,send,clock=Date.now){
  const tx=fn=>store.tx(space,fn)
  return {
    ingest({name,rows}){
      const headers=columns(rows)
      check(typeof name==='string' && name.trim() && name.length<=90,'Name must be 1–90 characters.')
      const id=hash(rows)
      return tx(s=>{
        const existing=s.datasets.find(x=>x.id===id)
        if(existing)return {...info(existing),replayed:true}
        check(s.datasets.length<40,'Workspace limit reached. Use a new pilot workspace.')
        const d={id,name:name.trim(),rows,headers,time:clock()}
        s.datasets.unshift(d);event(s,id,'imported',clock(),{count:rows.length})
        return info(d)
      })
    },
    list(){return tx(s=>({recipes,datasets:s.datasets.map(info),runs:s.runs.map(brief),destination:send.label}))},
    map({dataset,type}){
      return tx(s=>{const d=find(s.datasets,dataset)
        return {headers:d.headers,suggested:suggest(d.headers,type),sample:d.rows.slice(0,3)}
      })
    },
    plan({dataset,type,map,options}){
      return tx(s=>{
        const d=find(s.datasets,dataset)
        const result=preview(d.rows,type,map,options)
        const id=hash([dataset,result,send.label])
        const prev=s.runs.find(x=>x.id===id)
        if(prev)return prev
        check(s.runs.length<120,'Run limit reached.')
        const run={id,dataset,name:d.name,...result,status:'preview',attempts:0,time:clock(),destination:send.label}
        s.runs.unshift(run);event(s,id,'preview',clock(),{...result.summary})
        return run
      })
    },
    inspect({id}){return tx(s=>{
      const r=find(s.runs,id)
      return {...r,events:s.events.filter(e=>e.run===id || e.run===r.dataset)}
    })},
    async deliver({id,confirm}){
      check(confirm===true,'Explicit confirmation is required.')
      const token=randomUUID()
      const claim=await tx(s=>{
        const r=find(s.runs,id), now=clock()
        if(r.status==='sent')return {replay:r}
        check(r.destination===send.label,'Destination changed. Preview again.')
        check(r.summary.route>0,'There are no exceptions to send.')
        check(r.status!=='sending'||r.lease<=now,'Delivery in progress.')
        check(!r.next||r.next<=now,'Wait for the retry window.')
        check(r.attempts<5,'Retry budget exhausted. Inspect the destination.')
        r.status='sending';r.attempts++;r.lease=now+90000;r.token=token
        event(s,id,'claimed',now,{attempt:r.attempts})
        return {payload:{id:hash([space,id]),team:r.team,type:r.type,
          records:r.items.filter(i=>i.state==='route').map(({row,key,reason})=>({row,key,reason}))}}
      })
      if(claim.replay)return claim.replay
      let receipt
      try{ receipt=await send(claim.payload) }catch{ receipt=null }
      return tx(s=>{
        const r=find(s.runs,id)
        check(r.token===token,'Lease was replaced. Refresh the run.')
        delete r.token;delete r.lease
        if(receipt){
          r.status='sent';r.receipt=receipt;delete r.next
        }else{
          r.status=r.attempts>=5?'blocked':'failed'
          r.next=clock()+1000*(2**r.attempts)
        }
        event(s,id,r.status,clock(),{attempt:r.attempts,transfer:claim.payload.id})
        return r
      })
    }
  }
}
