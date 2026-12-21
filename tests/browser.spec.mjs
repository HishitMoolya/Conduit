import { test,expect } from '@playwright/test'
import {app} from '../src/http.mjs'
import {sender} from '../src/delivery.mjs'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test.use({channel:'chrome'})
for(const width of [1366,390])test('Operator workflow '+width,async({page},info)=>{
  const dir=await mkdtemp(join(tmpdir(),'browser-inbox-'))
  const server=app({demo:width===390,send:sender({CONDUIT_INBOX:dir})})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url())})
  try{
    await page.setViewportSize({width,height:940})
    await page.goto('http://127.0.0.1:'+server.address().port)
    const click=name=>page.getByRole('button',{name,exact:true}).click()
    await expect(page.locator('#rows tr')).toHaveCount(8)
    await page.evaluate(()=>document.fonts.ready)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.screenshot({path:info.outputPath('preview.jpg'),fullPage:true,quality:83})
    await click('Hold 1')
    await expect(page.locator('#rows tr')).toHaveCount(1)
    await click('Review transfer')
    await click('Cancel')
    await expect(page.locator('#phase')).toHaveText('Preview')
    await click('Review transfer')
    await click('Send exceptions')
    await expect(page.locator('#receipt')).toContainText('3 records verified')
    if(width===390){
      await page.locator('#packet summary').click()
      await expect(page.locator('#packet pre')).toContainText('NOVA-08')
      await expect(page.locator('#packet pre')).not.toContainText('BOLT-60')
    }
    await page.locator('#type').selectOption('issues')
    await click('Load sample data')
    await expect(page.locator('#rows tr')).toHaveCount(4)
    await click('Run history')
    await expect(page.locator('#runs tr')).toHaveCount(2)
    await page.locator('#runs button').last().click()
    await expect(page.locator('#phase')).toHaveText('Sent')
    await page.locator('#type').selectOption('custom')
    await page.locator('#file').setInputFiles({name:'metrics.csv',mimeType:'text/csv',buffer:Buffer.from('id,value\nABC,8\nDEF,30')})
    await expect(page.locator('#origin')).toContainText('2 rows')
    if(!await page.locator('#limit').isVisible())await page.locator('#fields summary').click()
    await page.locator('#limit').fill('12')
    await click('Run preview')
    await expect(page.locator('#summary')).toContainText('1 to route')
    expect(errors).toEqual([])
  }finally{server.close();await rm(dir,{recursive:true,force:true})}
})
