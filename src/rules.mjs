// Mapping and classification are pure. Every exported field is allowlisted.
export const recipes = {
  stock: {title:'Retail inventory', team:'Inventory', fields:{
    sku:['item code','product id'], available:['sellable','available units','in stock'],
    minimum:['reorder point','safety stock','min qty']}},
  contacts: {title:'CRM ownership', team:'Sales ops', fields:{
    email:['work email','email address'], owner:['sales rep','assignee','contact owner']}},
  tickets: {title:'Support response', team:'Support', fields:{
    ticket:['case id','ticket id'], elapsed:['elapsed minutes','first reply minutes'], target:['sla minutes','target minutes']}},
  issues: {title:'Engineering triage', team:'Engineering', fields:{
    number:['issue number'], closed_at:['closed at'], comments:['replies']}},
  custom: {title:'Custom threshold', team:'Operations', fields:{id:['key','reference'], value:['amount','metric']}}
}
export class InputError extends Error {}
export function check(ok, msg){ if(!ok) throw new InputError(msg) }
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g,'')
const record = obj => obj && typeof obj==='object' && !Array.isArray(obj)
const safeHeader = h => h && h.length<=80 && h.trim()===h &&
  !['__proto__','prototype','constructor'].includes(h) && !/[\x00-\x1F]/.test(h)
export function columns(rows){
  check(Array.isArray(rows) && rows.length && rows.length<=500, 'Supply 1–500 rows.')
  const seen = new Set()
  for (const row of rows) {
    check(record(row), 'Use flat JSON objects.')
    for (const [h,v] of Object.entries(row)){
      check(safeHeader(h), 'Invalid column name.')
      check(v===null || (['string','number','boolean'].includes(typeof v) && String(v).length<=500),'Use scalar fields up to 500 characters.')
      seen.add(h)
    }
  }
  check(seen.size && seen.size<=40, 'Supply 1–40 columns.')
  return [...seen]
}
export function suggest(headers, recipe){
  check(Object.hasOwn(recipes,recipe),'Unknown recipe.')
  return Object.fromEntries(Object.entries(recipes[recipe].fields).map(([field,aliases])=>{
    const names=[field,...aliases].map(norm)
    const matches=headers.filter(h=>names.includes(norm(h)))
    return [field,matches.length===1?matches[0]:'']
  }))
}
function numeric(v,signed=false){
  const n=Number(v)
  check((typeof v==='number'||typeof v==='string') && (signed?/^-?\d+(\.\d+)?$/:/^\d+$/).test(String(v).trim()) &&
    Number.isFinite(n) && Math.abs(n)<=1e12,'Invalid numeric value')
  return n
}
function identity(v){
  check(['string','number'].includes(typeof v) && String(v).trim().length>0 && String(v).length<=100 && !/[\x00-\x1F]/.test(String(v)), 'Invalid identifier')
  return String(v).trim()
}
function classify(type,r,o){
  switch(type){
    case 'stock': {
      const a=numeric(r.available,true), min=numeric(r.minimum)
      check(Number.isInteger(a),'Use whole units')
      return [a<min,a+' available / '+min+' minimum']
    }
    case 'contacts': {
      check(typeof r.email==='string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email.trim()),'Invalid email')
      check(r.owner===null || typeof r.owner==='string','Invalid owner')
      return [!r.owner?.trim(),r.owner?.trim()?'Owner assigned':'Owner missing']
    }
    case 'tickets': {
      const age=numeric(r.elapsed), limit=numeric(r.target)
      return [age>limit,age+' min / '+limit+' min target']
    }
    case 'issues': {
      const open=r.closed_at===null || r.closed_at===''
      check(open || (typeof r.closed_at==='string' && Number.isFinite(Date.parse(r.closed_at))),'Invalid close time')
      const n=numeric(r.comments)
      return [open && n===0,(open?'Open':'Closed')+' / '+n+' comments']
    }
    case 'custom': {
      const value=numeric(r.value,true)
      return [o.direction==='above'?value>o.limit:value<o.limit, value+' / threshold '+o.limit]
    }
  }
}
export function preview(rows,type,map,o={}){
  const headers=columns(rows)
  check(Object.hasOwn(recipes,type) && record(map),'Choose a recipe and mapping.')
  const fields=Object.keys(recipes[type].fields)
  check(fields.every(k=>Object.hasOwn(map,k) && headers.includes(map[k])) &&
    new Set(fields.map(k=>map[k])).size===fields.length,'Choose a distinct source for each field.')
  let team=recipes[type].team
  if(type==='custom'){
    check(record(o) && typeof o.limit==='number' && ['above','below'].includes(o.direction) &&
      typeof o.team==='string' && /^[A-Za-z][A-Za-z0-9 -]{0,39}$/.test(o.team),'Set direction, numeric threshold and team.')
    numeric(o.limit,true)
    team=o.team
  }
  const counts=new Map()
  const items=rows.map((row,i)=>{
    const item={row:i+1,key:'',state:'hold',reason:''}
    try {
      const fieldsIn=Object.fromEntries(fields.map(k=>[k,row[map[k]]]))
      item.key=identity(fieldsIn[fields[0]])
      if(type==='contacts') item.key=item.key.toLowerCase()
      counts.set(item.key,(counts.get(item.key)||0)+1)
      check(fields.every(k=>Object.hasOwn(row,map[k])),'Missing mapped field')
      const [route,reason]=classify(type,fieldsIn,o)
      item.state=route?'route':'clear'
      item.reason=reason
    }catch(e){ if(!(e instanceof InputError))throw e;item.reason=e.message }
    return item
  })
  const summary={hold:0,route:0,clear:0}
  for(const item of items){
    if(counts.get(item.key)>1){item.state='hold';item.reason='Duplicate identity'}
    summary[item.state]++
  }
  return {type,team,map:Object.fromEntries(fields.map(f=>[f,map[f]])),options:type==='custom'?o:{},items,summary}
}
