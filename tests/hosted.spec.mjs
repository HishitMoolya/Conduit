import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'
test.use({channel:'chrome'})
test('Hosted workbench: public sample to temporary MCP receiver',async({page})=>{
  test.setTimeout(210000)
  const base='https://conduit-hm.onrender.com'
  const readme=readFileSync(new URL('../README.md',import.meta.url),'utf8')
  expect(readme).toContain(']('+base+'/)')
  const fixtures=JSON.parse(readFileSync(new URL('../examples/exports.json',import.meta.url)))
  // A cold free instance may serve a loading page before the app is ready.
  // Wait for the actual health response, then run the full browser check.
  await expect.poll(async()=>{
    const r=await page.request.get(base+'/healthz',{timeout:18000}).catch(()=>null)
    if(!r)return 'connection pending'
    const ok=r.ok() && (await r.json().catch(()=>null))?.ok===true
    console.log('Demo readiness',r.status(),ok?'ready':'pending')
    return ok?'ready':'HTTP '+r.status()
  },{timeout:115000,intervals:[3000,6000,9000]}).toBe('ready')
  const response=await page.goto(base,{timeout:35000})
  expect(response.status(),'Public workbench document').toBe(200)
  await expect(page.locator('#status')).toHaveText('Public demo · MCP',{timeout:30000})
  await expect(page.locator('#rows tr')).toHaveCount(8)
  await expect(page.locator('#summary')).toContainText('3 to route')
  await page.locator('#send').click()
  await page.locator('#accept').click()
  await expect(page.locator('#phase')).toHaveText('Sent',{timeout:15000})
  await page.locator('#packet summary').click()
  await expect(page.locator('#packet pre')).toBeVisible()
  const packet=JSON.parse(await page.locator('#packet pre').textContent())
  expect(packet.id).toMatch(/^[a-f0-9]{64}$/)
  expect(packet.team).toBe('Inventory')
  expect(packet.records).toEqual(fixtures.stock.flatMap((r,i)=>{
    const qty=r.Sellable,min=r['Reorder point']
    return Number.isInteger(qty)&&qty<min?[{row:i+1,key:r['Item code'],reason:qty+' available / '+min+' minimum'}]:[]
  }))
  console.log('Verified stock packet',JSON.stringify({id:packet.id,team:packet.team,type:'stock',records:packet.records}))
  await page.reload()
  await expect(page.locator('#phase')).toHaveText('Preview',{timeout:20000})
  await page.locator('#type').selectOption('issues')
  await page.locator('#example').click()
  await expect(page.locator('#rows tr')).toHaveCount(4)
})
