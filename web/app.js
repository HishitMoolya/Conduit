const $=id=>document.getElementById(id)
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n}
const session=crypto.randomUUID()
const samples=await fetch('/examples.json').then(r=>r.json())
const sampleIds={}
for(const [key,rows] of Object.entries(samples)){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(rows)))
  sampleIds[key]=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
}
let workspace,run,mapping={},filter='all',secret='',seq=0,working=false
const sampleNames={stock:'Warehouse inventory',contacts:'Contact ownership',tickets:'Response targets',issues:'TypeScript SDK issues',custom:'Threshold sample'}
const decisions={route:'Route',hold:'Hold',clear:'Clear'}
const pretty=s=>s==='sku'?'SKU':s==='id'?'ID':s.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())
const date=t=>new Date(t).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})
const hideReview=()=>{run=null;$('review').hidden=true;$('empty').hidden=false}
function select(box,values,value){
  box.replaceChildren(...values.map(([id,title])=>new Option(title,id)))
  if(value!==undefined)box.value=value
}
async function post(path,body){
  const headers={'X-Conduit-Session':session,'Content-Type':'application/json',Accept:'application/json, text/event-stream'}
  if(secret)headers.Authorization='Bearer '+secret
  if(path==='/mcp'&&body.method!=='initialize')headers['MCP-Protocol-Version']='2025-11-25'
  const r=await fetch(path,{method:'POST',headers,body:JSON.stringify(body)})
  if(r.status===401){
    $('access').hidden=false;$('workspace').hidden=$('past').hidden=true
    $('status').textContent='Locked';$('status').className='connection'
    throw Error('Enter a valid workspace key to continue.')
  }
  if(r.status===202)return
  const data=await r.json()
  if(!r.ok||data.error)throw Error(data.error?.message||data.error||'Server error')
  return data
}
function rpc(method,params,notify=false){
  return post('/mcp',{jsonrpc:'2.0',method,params,...notify?{}:{id:++seq}})
}
async function tool(name,args={}){
  const {result}=await rpc('tools/call',{name,arguments:args})
  if(result.isError)throw Error(result.content[0].text)
  return result.structuredContent
}
async function busy(fn){
  if(working)return
  working=true;$('error').hidden=true
  const main=document.querySelector('main')
  main.inert=true
  $('status').textContent='Working…'
  try{await fn()}catch(e){
    $('error').textContent=e.message;$('error').hidden=false
    $('error').scrollIntoView({block:'nearest'})
  }finally{
    working=false;main.inert=false
    if($('access').hidden)$('status').textContent=workspace?(workspace.demo?'Public demo · MCP':workspace.sandbox?'Local demo · MCP':'MCP connected'):'Disconnected'
  }
}
function page(history){
  $('past').hidden=!history;$('workspace').hidden=history
  $(history?'work':'history').removeAttribute('aria-current')
  $(history?'history':'work').setAttribute('aria-current','page')
}
async function refresh(){
  workspace=await tool('workspace')
}
async function boot(){
  await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'conduit-web',version:'0.1.0'}})
  await rpc('notifications/initialized',{},true)
  await refresh()
  if(workspace.demo){
    $('intro').textContent='Use fictional data only. This tab has a temporary inbox. Imports are limited to 100 rows and 32 KiB.'
    $('empty').querySelector('p').textContent='Choose an example or import a fictional CSV or JSON array of up to 100 rows.'
  }
  $('access').hidden=true;$('status').className='connection ready';page(false)
  select($('type'),Object.entries(workspace.recipes).map(([id,r])=>[id,r.title]))
  if(workspace.runs.length)await openRun(workspace.runs[0].id)
  else if(workspace.datasets.length)await prepare(workspace.datasets[0].id)
  else if(workspace.sandbox)await sample()
  else await prepare()
}
async function ingest(data){
  hideReview()
  const d=await post('/v1/datasets',data)
  await refresh()
  await prepare(d.id)
}
async function sample(){
  const type=$('type').value
  await ingest({name:sampleNames[type],rows:samples[type]})
  if(type==='custom'){$('limit').value=100;$('direction').value='above';$('team').value='Operations'}
  await plan()
}
async function prepare(id,stored){
  hideReview()
  const type=$('type').value
  const d=workspace.datasets.find(d=>d.id===id)
  select($('dataset'),[['','Select a dataset'],...workspace.datasets.map(d=>[d.id,d.name+' · '+d.count])],id||'')
  $('origin').textContent=d?('Dataset '+d.id.slice(0,8)+' · '+d.count+' rows'):''
  $('fields').open=innerWidth>=760||!!d&&!stored
  $('custom').hidden=type!=='custom'
  $('mapping').replaceChildren();mapping={}
  $('plan').disabled=!d
  $('hint').textContent=d?'Check each suggested field.':'Select a dataset or load the sample.'
  if(!d)return
  const {headers,suggested}=await tool('mapping',{dataset:id,type})
  for(const [k,v] of Object.entries(suggested)){
    const label=node('label',pretty(k)),box=document.createElement('select')
    select(box,[['','Choose column'],...headers.map(h=>[h,h])],stored?.map[k]??v)
    box.onchange=hideReview;mapping[k]=box;label.append(box);$('mapping').append(label)
  }
  if(stored&&type==='custom')for(const key of ['team','limit','direction'])$(key).value=stored.options[key]
}
async function plan(){
  const type=$('type').value
  const map=Object.fromEntries(Object.entries(mapping).map(([k,n])=>[k,n.value]))
  if(type==='custom'&&!$('limit').value)throw Error('Enter a threshold.')
  const options=type==='custom'?{team:$('team').value,direction:$('direction').value,limit:Number($('limit').value)}:undefined
  const {id}=await tool('preview',{type,dataset:$('dataset').value,map,options})
  await inspect(id)
}
async function openRun(id){
  const r=await tool('inspect',{id})
  $('type').value=r.type;await prepare(r.dataset,r);page(false);show(r)
}
async function inspect(id){show(await tool('inspect',{id}))}
function show(r){
  if(innerWidth<760)$('fields').open=false
  run=r;filter='all';$('search').value=''
  $('empty').hidden=true;$('review').hidden=false
  $('name').textContent=r.name
  const isSample=sampleIds[r.type]===r.dataset
  $('caption').textContent=(isSample?(r.type==='issues'?'Public GitHub snapshot · 21 Dec 2026':'Fictional sample'):'Imported dataset')+' · Run '+r.id.slice(0,8)
  $('phase').textContent=pretty(r.status);$('phase').className=r.status
  $('source').textContent=r.items.length+' rows'
  $('rule').textContent=workspace.recipes[r.type].title
  $('destination').textContent=r.team+' / '+r.destination
  const n=r.summary.route
  $('send').disabled=!n||['sent','blocked'].includes(r.status)
  $('send').textContent=({sent:'Delivered',blocked:'Blocked',sending:'Check delivery',failed:'Retry transfer'})[r.status]||'Review transfer'
  $('summary').textContent=r.status==='sent'?n+' sent to '+r.team+'.':n+' to route · '+r.summary.hold+' held for correction. Clear rows stay here.'
  $('receipt').textContent=r.receipt?'Receipt '+r.receipt.id.slice(0,14)+' · '+r.receipt.count+' records verified':
    r.status==='failed'?'Delivery unconfirmed. Check the destination and retry after '+date(r.next)+'.':
    r.status==='blocked'?'Five unsuccessful attempts. Contact the workspace owner.':''
  $('packet').hidden=!r.receipt?.packet
  $('packet').open=false
  $('packet').querySelector('pre').textContent=r.receipt?.packet?JSON.stringify(r.receipt.packet,null,2):''
  $('events').replaceChildren(...r.events.map(e=>node('li',date(e.time)+' · '+pretty(e.action)+(e.attempt?' · Attempt '+e.attempt:''))))
  $('filters').replaceChildren()
  for(const [id,name] of Object.entries({all:'All',...decisions})){
    const button=node('button',name+' '+(id==='all'?r.items.length:r.summary[id]))
    button.dataset.state=id;button.onclick=()=>{filter=id;table()};$('filters').append(button)
  }
  table()
}
function table(){
  for(const b of $('filters').children)b.setAttribute('aria-pressed',String(b.dataset.state===filter))
  const q=$('search').value.toLowerCase()
  const result=run.items.filter(i=>(filter==='all'||i.state===filter)&&[i.key,i.reason].join(' ').toLowerCase().includes(q))
  const body=$('rows');body.replaceChildren()
  for(const i of result){
    const tr=document.createElement('tr'),flag=node('span',decisions[i.state])
    flag.className='flag '+i.state
    tr.append(node('td',i.row),node('td',i.key||'—'))
    tr.insertCell().append(flag);tr.append(node('td',i.reason));body.append(tr)
  }
  if(!result.length){const cell=body.insertRow().insertCell();cell.colSpan=4;cell.textContent='No matching rows.'}
}
async function history(){
  await refresh();page(true)
  const body=$('runs');body.replaceChildren()
  for(const r of workspace.runs){
    const tr=body.insertRow()
    for(const v of [r.name,workspace.recipes[r.type].title,date(r.time),pretty(r.status)])tr.insertCell().textContent=v
    const button=node('button','Inspect')
    button.onclick=()=>busy(()=>openRun(r.id));tr.insertCell().append(button)
  }
  if(!workspace.runs.length){const cell=body.insertRow().insertCell();cell.colSpan=5;cell.textContent='Run a preview to see it here.'}
}
$('access').onsubmit=e=>{e.preventDefault();secret=$('key').value;$('key').value='';busy(boot)}
$('work').onclick=()=>page(false)
$('history').onclick=$('refresh').onclick=()=>busy(history)
$('example').onclick=()=>busy(sample)
$('type').onchange=()=>busy(()=>prepare($('dataset').value))
$('dataset').onchange=()=>busy(()=>prepare($('dataset').value))
$('custom').oninput=hideReview
$('search').oninput=table
$('plan').onclick=()=>busy(async()=>{await plan();if(innerWidth<760)$('review').scrollIntoView()})
$('upload').onclick=()=>$('file').click()
$('file').onchange=()=>busy(async()=>{
  const [file]=$('file').files;$('file').value=''
  if(!file)return
  if(file.size>262144)throw Error('Use a file under 256 KiB.')
  const s=await file.text()
  if(/\.csv$/i.test(file.name))await ingest({name:file.name,csv:s})
  else if(/\.json$/i.test(file.name))await ingest({name:file.name,rows:JSON.parse(s)})
  else throw Error('Choose CSV or JSON.')
})
$('send').onclick=()=>{
  if(run.status==='sending'&&run.lease>Date.now())return busy(()=>inspect(run.id))
  $('details').textContent='Send '+run.summary.route+' flagged records to '+run.team+' via '+run.destination+'? Your current filters do not change this set.'
  $('confirm').showModal()
}
$('cancel').onclick=()=>$('confirm').close()
$('accept').onclick=()=>{
  $('confirm').close()
  busy(async()=>{const id=run.id;await tool('deliver',{id,confirm:true});await inspect(id)})
}
await busy(boot)
