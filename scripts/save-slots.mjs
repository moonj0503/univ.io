import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { context } from 'esbuild';
import '../build.js';

const server = await context({});
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  const { port } = await server.serve({ servedir: 'dist', host: '127.0.0.1', port: 0 });
  const page = await browser.newPage();
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error); });
  await page.goto('http://127.0.0.1:' + port + '/');
  const click = (action, id) => page.locator('[data-action="' + action + '"]' +
    (id ? '[data-id="' + id + '"]' : '')).click();
  const read = () => page.evaluate(() => ['univ-io-v1', 'univ-io-v1-2', 'univ-io-v1-3']
    .map(key => localStorage.getItem(key)));
  async function start(difficulty) {
    await click('difficulty', difficulty);
    for (let i = 0; i < 3; i++) await page.locator('[data-action="choose"]').nth(i).click();
    await click('place-main');
    await page.locator('#campus-map').press('Enter');
    await click('begin');
  }
  await start('easy');
  await page.evaluate(() => localStorage.removeItem('univ-io-v1-last'));
  await page.reload();
  await click('new-game');
  assert.equal(await page.locator('.save-slot').count(), 3);
  await click('start-slot', 2);
  await start('hard');
  await click('new-game');
  await click('start-slot', 3);
  await start('impossible');
  const originals = await read();
  assert.deepEqual(originals.map(s => JSON.parse(s).difficulty), ['easy', 'hard', 'impossible']);
  await page.setViewportSize({ width: 390, height: 844 });
  await click('new-game');
  assert.ok(await page.locator('#dialog').evaluate(el => el.scrollWidth <= el.clientWidth));
  await click('load-slot', 1);
  await page.reload();
  assert.match(await page.locator('#save-status').innerText(), /1번/);
  await click('new-game');
  await click('start-slot', 2);
  await page.locator('#dialog button[type=submit]').click();
  await click('restore-game');
  assert.deepEqual(await read(), originals);
  await click('new-game');
  await click('start-slot', 2);
  await page.locator('#dialog button[type=submit]').click();
  await start('easy');
  const updated = await read();
  assert.equal(updated[0], originals[0]);
  assert.equal(updated[2], originals[2]);
  assert.equal(JSON.parse(updated[1]).difficulty, 'easy');
  await page.locator('[data-speed="20"]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('univ-io-v1-2')).day > 0);
  await page.locator('[data-speed="0"]').click();
  const advanced = await read();
  assert.equal(advanced[0], originals[0]);
  assert.equal(advanced[2], originals[2]);
  await page.reload();
  assert.match(await page.locator('#save-status').innerText(), /2번/);
  assert.equal(await page.locator('[data-speed="0"]').getAttribute('aria-pressed'), 'true');
  assert.equal(JSON.parse((await read())[1]).day, JSON.parse(advanced[1]).day);
  assert.deepEqual(errors, []);
  console.log('Three saves, legacy restore, mobile switching, cancellation and replacement passed.');
} finally {
  await browser.close();
  await server.dispose();
}
