import pg from 'pg'
import {readFile} from 'node:fs/promises'
import {empty} from './service.mjs'

// The server resolves space from the caller's key. Never accept it from a dataset.
export async function postgres(url){
  const u=new URL(url)
  const local=['localhost','127.0.0.1','[::1]'].includes(u.hostname)
  if([...u.searchParams.keys()].some(k=>/^(ssl|options|host)/i.test(k)))throw Error('Remove driver overrides from DATABASE_URL.')
  const ssl=local?false:{rejectUnauthorized:true,...(process.env.PG_CA_FILE?{ca:await readFile(process.env.PG_CA_FILE,'utf8')}:{})}
  const pool=new pg.Pool({connectionString:url,ssl,max:4,connectionTimeoutMillis:5000})
  return {
    close:()=>pool.end(),
    async tx(space,fn){
      const c=await pool.connect()
      try{
        await c.query('begin')
        await c.query('set local role conduit_runtime')
        await c.query("select set_config('conduit.space',$1,true)",[space])
        await c.query('insert into conduit.workspaces(name,snapshot) values($1,$2) on conflict do nothing',[space,empty()])
        const {rows:[{snapshot,revision}]}=await c.query('select snapshot,revision from conduit.workspaces where name=$1 for update',[space])
        const count=snapshot.events.length
        const result=fn(snapshot)
        if(snapshot.events.length!==count){
          const q=await c.query('update conduit.workspaces set snapshot=$2,revision=revision+1,updated_at=now() where name=$1 and revision=$3',[space,snapshot,revision])
          if(q.rowCount!==1)throw Error('Stale workspace')
          for(let i=count;i<snapshot.events.length;i++)
            await c.query('insert into conduit.events(workspace,seq,details) values($1,$2,$3)',[space,i+1,snapshot.events[i]])
        }
        await c.query('commit')
        return result
      }catch(e){await c.query('rollback').catch(()=>{});throw e}
      finally{c.release()}
    }
  }
}
