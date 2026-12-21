import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {service,memory} from '../src/service.mjs'
import {preview,suggest,columns} from '../src/rules.mjs'
import {toSheet} from '../src/delivery.mjs'
const data=JSON.parse(readFileSync(new URL('../examples/exports.json',import.meta.url)))
const expected={stock:[1,3,4],issues:[0,3,1],tickets:[1,2,2],contacts:[2,2,1],custom:[0,1,2]}
for(const [key,rows] of Object.entries(data))test(key+' classifications',()=>{
  const map=suggest(columns(rows),key)
  const result=preview(rows,key,map,{limit:100,direction:'above',team:'Risk'})
  assert.deepEqual(Object.values(result.summary),expected[key])
})
test('ambiguous headers and schema drift do not silently route',()=>{
  const rows=[{sku:'A',available:2,sellable:2,minimum:3},{sku:'B',minimum:3}]
  const m=suggest(columns(rows),'stock')
  assert.equal(m.available,'')
  assert.throws(()=>preview(rows,'stock',m))
  m.available='sellable'
  assert.equal(preview(rows,'stock',m).items[1].state,'hold')
})
test('workspace isolation, replay, failed receiver and concurrent retry',async()=>{
  const db=memory(), ids=[]
  let now=100
  const send=Object.assign(async p=>{
    ids.push(p.id)
    assert.equal(p.records.length,3)
    if(ids.length===1)throw Error('Simulated timeout')
    return {count:p.records.length}
  },{label:'test'})
  const a=service(db,'a',send,()=>now), b=service(db,'b',send)
  const batch={name:'Inventory',rows:data.stock}
  const {id:dataset}=await a.ingest(batch)
  assert.equal((await a.ingest(batch)).replayed,true)
  assert.equal((await b.list()).datasets.length,0)
  const {suggested:map}=await a.map({dataset,type:'stock'})
  const {id}=await a.plan({dataset,map,type:'stock'})
  await assert.rejects(a.deliver({id,confirm:false}))
  const args={id,confirm:true}
  assert.equal((await a.deliver(args)).status,'failed')
  await assert.rejects(a.deliver(args))
  now+=2500
  const results=await Promise.allSettled([a.deliver(args),a.deliver(args)])
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
  assert.equal((await a.deliver(args)).status,'sent')
  assert.equal(ids.length,2);assert.equal(ids[0],ids[1])
})
test('Sheets contract: safe cells, read back, no duplicate writes, reject edits',async()=>{
  const p={id:'a'.repeat(64),team:'Ops',records:[{row:1,key:'=1+1',reason:'Review'}]}
  let tabs=[],cells=[],writes=0
  const call=async(name,a)=>{
    if(name==='list_sheets')return tabs
    if(name==='create_sheet')tabs.push(a.title)
    if(name==='get_sheet_data')return {valueRanges:[{values:cells}]}
    if(name==='update_cells'){cells=a.data;writes++}
  }
  await toSheet(call,'sandbox',p,'Sheets');await toSheet(call,'sandbox',p,'Sheets')
  assert.equal(writes,1);assert.equal(cells[1][0],'ID: =1+1')
  cells[1][0]='Edited'
  await assert.rejects(toSheet(call,'sandbox',p,'Sheets'))
  assert.equal(writes,1)
})

test('recovery after lease expiry fences stale completion',async()=>{
  let now=0, release, signal
  const started=new Promise(r=>{signal=r})
  const gate=new Promise(r=>{release=r})
  const transferIds=[]
  const deliver=Object.assign(async p=>{
    transferIds.push(p.id)
    if(transferIds.length===1){signal();await gate}
    return {id:p.id,count:p.records.length}
  },{label:'inbox'})
  const api=service(memory(),'ops',deliver,()=>now)
  const {id:dataset}=await api.ingest({name:'warehouse',rows:data.stock})
  const {suggested:map}=await api.map({dataset,type:'stock'})
  const {id}=await api.plan({dataset,type:'stock',map})
  const first=api.deliver({id,confirm:true})
  await started
  await assert.rejects(api.deliver({id,confirm:true}),/in progress/)
  now+=91000
  assert.equal((await api.deliver({id,confirm:true})).status,'sent')
  release()
  await assert.rejects(first,/replaced/)
  assert.equal(transferIds[0],transferIds[1])
  assert.equal((await api.inspect({id})).attempts,2)
})
test('persistent failure stops after five attempts',async()=>{
  let now=0
  const failing=Object.assign(async()=>{throw Error('offline')},{label:'inbox'})
  const api=service(memory(),'ops',failing,()=>now)
  const {id:dataset}=await api.ingest({name:'stock',rows:data.stock})
  const {suggested:map}=await api.map({dataset,type:'stock'})
  const {id}=await api.plan({dataset,type:'stock',map})
  for(let attempt=1;attempt<=5;attempt++){
    const r=await api.deliver({id,confirm:true})
    assert.equal(r.status,attempt===5?'blocked':'failed')
    now=r.next
  }
  await assert.rejects(api.deliver({id,confirm:true}),/exhausted/)
})

test('a numeric email holds its row without interrupting the contact batch',()=>{
  const rows=[{email:404,owner:''},{email:'sample@example.com',owner:''}]
  const result=preview(rows,'contacts',{email:'email',owner:'owner'})
  assert.equal(result.items[0].reason,'Invalid email')
  assert.deepEqual(result.summary,{hold:1,route:1,clear:0})
})
