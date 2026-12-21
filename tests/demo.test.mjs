import {test} from 'node:test'
import assert from 'node:assert/strict'
import {demoStore,demoSend} from '../src/demo.mjs'
import {service} from '../src/service.mjs'
test('temporary inbox isolates sessions, drops source-only fields and expires',async()=>{
 let clock=0
 const store=demoStore(()=>clock)
 const a=service(store,'a',demoSend),b=service(store,'b',demoSend)
 const {id:dataset}=await a.ingest({name:'Test',rows:[{sku:'test',available:2,minimum:3,internal:'do not send'}]})
 const {suggested:map}=await a.map({dataset,type:'stock'})
 const {id}=await a.plan({dataset,map,type:'stock'})
 const {receipt}=await a.deliver({id,confirm:true})
 assert.equal(receipt.packet.records[0].key,'test')
 assert.ok(!JSON.stringify(receipt).includes('do not send'))
 assert.equal((await b.list()).runs.length,0)
 clock=21*60*1000
 assert.equal((await a.list()).runs.length,0)
 store.close()
})
