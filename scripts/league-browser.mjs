import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const errors=[];
const click=(page,id)=>page.locator('[data-mp="'+id+'"]').click();
async function open(name,width) {
  const page=await browser.newPage({viewport:{width,height:840}});
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>{errors.push(e.message); console.log(e.stack);});
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,150));});
  await page.goto(process.env.SITE||'http://127.0.0.1:4173/');
  await page.locator('#multiplayer').click();
  await page.locator('#mp-name').fill(name);
  return page;
}
async function ready(page) {
  await click(page,'place');
  await page.locator('#campus-map').press('Enter');
  await page.locator('[data-action=begin]').click();
  await click(page,'ready');
}
try {
  const a=await open('테스트A',1280);
  await click(a,'create');
  await a.locator('[name=speed]').selectOption('60');
  await a.locator('[name=years]').fill('10');
  await a.locator('#mp-create button.primary').click();
  await a.locator('[data-mp=copy]').waitFor();
  const code=await a.locator('#league strong').innerText();
  console.log('created',code);
  const b=await open('테스트B',390);
  await click(b,'join:'+code);
  await ready(a);
  await ready(b);
  await click(a,'start');
  await a.locator('body.online').waitFor();
  console.log('started');
  await a.locator('[data-tab=finance]').click();
  await a.locator('[data-action=loan]').click();
  await a.locator('#dialog input').first().fill('100');
  await a.locator('#dialog [type=submit]').click();
  await b.locator('#multiplayer').click();
  await click(b,'watch:p1');
  await b.locator('body.visiting').waitFor();
  await b.locator('#multiplayer').click();
  await b.locator('body.visiting').waitFor({state:'detached'});
  await b.reload();
  await b.locator('#multiplayer').click();
  await click(b,'resume');
  await b.locator('body.online').waitFor();
  await a.locator('[data-tab=rankings]').click();
  await a.locator('#league').getByText('최종 순위').waitFor({timeout:85000});
  assert.equal(await b.locator('#league').getByText('최종 순위').count(),1);
  assert.deepEqual(errors,[]);
  console.log('finished',await a.locator('#league').innerText());
} catch(e) {
  for (const ctx of browser.contexts()) for (const page of ctx.pages()) console.log((await page.locator('body').innerText()).slice(-460));
  throw e;
} finally {await browser.close();}
