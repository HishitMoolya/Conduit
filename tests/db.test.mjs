import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import {postgres} from '../src/postgres.mjs'
import {service} from '../src/service.mjs'

const url=process.env.TEST_DATABASE_URL
test('PostgreSQL: serialized import, reopen, event ACL, tenant isolation and rollback',{skip:!url},async()=>{
  if(!['127.0.0.1','localhost'].includes(new URL(url).hostname)||new URL(url).pathname!=='/conduit_test')throw Error('Only disposable local conduit_test databases')
  const db=await postgres(url), client=new pg.Client({connectionString:url})
  await client.connect()
  try{
    const a=service(db,'alpha',{label:'inbox'}),b=service(db,'beta',{label:'inbox'})
    const batch={name:'Tiny',rows:[{sku:'X1',available:1,minimum:5}]}
    const responses=await Promise.all(Array.from({length:6},()=>a.ingest(batch)))
    assert.equal(responses.filter(x=>!x.replayed).length,1)
    const dataset=responses[0].id
    const {suggested:map}=await a.map({dataset,type:'stock'})
    const run=await a.plan({dataset,map,type:'stock'})
    assert.equal(run.summary.route,1)
    assert.equal((await b.list()).datasets.length,0)
    await assert.rejects(db.tx('alpha',s=>{s.datasets=[];throw Error('cancel')}))
    assert.equal((await a.list()).datasets.length,1)
    await client.query('set role conduit_runtime')
    assert.equal((await client.query('select * from conduit.workspaces')).rowCount,0)
    await client.query("select set_config('conduit.space','alpha',false)")
    assert.equal((await client.query('select * from conduit.workspaces')).rowCount,1)
    assert.equal((await client.query('select * from conduit.events')).rowCount,2)
    await assert.rejects(client.query("insert into conduit.workspaces(name,snapshot) values('gamma','{}')"),{code:'42501'})
    await assert.rejects(client.query("update conduit.events set details='{}'"),{code:'42501'})
    const reopened=await postgres(url)
    try{assert.equal((await service(reopened,'alpha',{}).inspect({id:run.id})).events.length,2)}
    finally{await reopened.close()}
  }finally{await client.end();await db.close()}
})
