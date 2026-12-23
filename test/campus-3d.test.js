import test from 'node:test';
import assert from 'node:assert/strict';
import { campusWalks } from '../src/campus.js';
import { site, seasonAt, sceneKey, wallJoint } from '../src/campus-space.js';
import {
  createGame,
  buildingLinks,
  buildingGroups,
  gameDate,
  readSave,
  changeExterior,
  groupExteriorQuote,
  changeGroupExterior,
} from '../src/game.js';

const hall = { id: 2, type: 'hall', x: 0, y: 1, exterior: 'stone', completeDay: 0 };
const annex = { ...hall, id: 3, x: 3, exterior: 'glass' };
const grid = { width: 12, height: 8 };

test('wall joins use completed levels per edge without splitting management groups', () => {
  const third = { ...annex, x: 6, id: 4, level: 2 };
  const row = [hall, { ...annex, level: 1, upgrade: { completeDay: 5 } }, third];
  const joint = wallJoint(buildingLinks(row, 0)[0]);
  assert.ok(Math.abs(joint.end - joint.start - 4 / 3) < 1e-6);
  assert.equal(buildingGroups(row, 0).length, 1);
  assert.deepEqual(buildingGroups(row, 0, true).map(g => g.length), [2, 1]);
  row[1].level = 2;
  assert.deepEqual(buildingGroups(row, 5, true).map(g => g.length), [1, 2]);
});

test('staggered hospitals join across a single tile without extending past it', () => {
  const a = { ...hall, type: 'hospital' };
  const b = { ...a, id: 3, x: 3, y: 3 };
  const joint = wallJoint(buildingLinks([a, b], 0)[0]);
  assert.ok(joint.start >= 3 && joint.end <= 4 && joint.end - joint.start > .65);
});

test('3D seasons follow calendar months across the year boundary', () => {
  for (let day = 0; day < 730; day++) {
    const m = gameDate(day).month;
    assert.equal(seasonAt(day), m < 3 || m === 12 ? 3 : m < 6 ? 0 : m < 9 ? 1 : 2);
  }
});

test('3D plots preserve legacy hospital dimensions and reflect construction and upgrades', () => {
  const building = { ...hall, type: 'hospital', completeDay: 10 };
  assert.equal(site(building, 10).height, 3);
  assert.equal(site({ ...building, footprintHeight: 2 }, 10).height, 2);
  assert.ok(site(building, 9).rise < site(building, 10).rise);
  assert.ok(site({ ...building, level: 2 }, 10).rise > site(building, 10).rise);
});

test('3D shared entrance matches a real wing, including an obstructed front', () => {
  const first = campusWalks(grid, () => true, [hall, annex], 0, [], true);
  assert.equal(first[0].startDoor.x, 1.5);
  const blocked = campusWalks(grid, () => true, [hall, annex], 0, [{ x: 1, y: 3, road: true }], true);
  assert.equal(blocked[0].startDoor.x, 4.5);
});

test('static 3D layout changes only at visual transitions', () => {
  const options = { grid, landRevision: 'a', paving: [{ x: 0, y: 0 }] };
  const key = (day, changes = {}) => sceneKey([{ ...hall, completeDay: 3, ...changes }], day, options);
  assert.equal(key(3), key(4));
  assert.notEqual(key(2), key(3));
  assert.notEqual(key(4), key(4, { exterior: 'glass' }));
  assert.notEqual(key(4), key(4, { upgrade: {} }));
  assert.notEqual(key(4), key(120));
  const old = key(4);
  options.paving[0].streetlight = true;
  assert.notEqual(key(4), old);
});

test('individual and group facade changes preserve per-wing costs and saved materials', () => {
  const state = createGame(['humanities', 'social', 'law'], 42, { x: 8, y: 4 });
  state.buildings.push({ ...hall }, { ...annex });
  state.nextBuilding = 4;
  const before = state.cash;
  assert.equal(changeExterior(state, 3, 'brick').ok, true);
  const restored = readSave(JSON.stringify(state));
  assert.deepEqual(
    restored.buildings.slice(1).map((b) => b.exterior),
    ['stone', 'brick'],
  );
  assert.equal(restored.cash, before - 120);
  const quote = groupExteriorQuote(restored, 2, 'stone');
  assert.equal(quote.cost, 180);
  restored.cash = 0;
  const snapshot = structuredClone(restored);
  assert.equal(changeGroupExterior(restored, 2, quote).ok, false);
  assert.deepEqual(restored, snapshot);
  restored.cash = 180;
  assert.equal(changeGroupExterior(restored, 2, quote).ok, true);
  assert.equal(restored.cash, 0);
  assert.equal(restored.buildings[2].exterior, 'stone');
});

test('legacy roof gardens convert to brick without applying a second charge', () => {
  const state = createGame(['humanities', 'social', 'law'], 1);
  state.buildings[0].exterior = 'green';
  const restored = readSave(JSON.stringify(state));
  assert.equal(restored.buildings[0].exterior, 'brick');
  assert.equal(restored.cash, state.cash);
  assert.equal(restored.current.capital, state.current.capital);
  assert.equal(changeExterior(restored, restored.buildings[0].id, 'green').ok, false);
});
