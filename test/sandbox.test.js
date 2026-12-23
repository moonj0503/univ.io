import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import * as normal from '../src/game.js';

test('로컬 무제한 모드만 잔액 검사를 생략하고 견적과 지출 내역은 유지한다', async () => {
  const bundle = await build({
    entryPoints: ['src/game.js'], bundle: true, write: false, format: 'esm',
    define: { 'import.meta.unlimitedFunds': 'true' },
  });
  const game = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  const state = game.createGame(['engineering', 'science', 'medicine'], 1234, { x: 10, y: 6 });
  state.cash = 0;
  const sites = [{ x: 0, y: 0 }, { x: 3, y: 0 }];
  assert.equal(normal.startBatchConstruction(state, 'hospital', sites).ok, false);
  assert.equal(game.startBuilding(state, 'hospital', 0, 0, 2).ok, false);
  const result = game.startBatchConstruction(state, 'hospital', sites);
  assert.equal(result.cost, 20000);
  assert.equal(state.current.capital, 20000);
  assert.equal(game.startBuilding(state, 'hall', 0, 0).ok, false);
  assert.ok(game.startUpgrade(state, game.mainBuilding(state).id).ok);
  assert.ok(game.editPaving(state, [{ x: 6, y: 4 }], 'walk').ok);
  assert.ok(game.expandCampus(state, [game.availableParcels(state)[0]]).ok);
  game.advanceDays(state, 366);
  assert.ok(game.editCollege(state, 'medicine', { support: 50000 }).ok);
  game.advanceDays(state, 60);
  assert.equal(state.cash, 0);
  assert.equal(state.news.some(n => n.kind === 'finance'), false);
  const restored = game.readSave(JSON.stringify(state));
  assert.equal(game.availableCash(restored), Infinity);
  assert.equal(normal.availableCash(restored), 0);
  assert.ok(game.startBuilding(restored, 'hall', 0, 4).ok);
});
