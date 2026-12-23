import test from 'node:test';
import assert from 'node:assert/strict';
import { COLLEGES, FACILITIES } from '../src/catalog.js';
import * as game from '../src/game.js';

const colleges = ['engineering', 'science', 'business'];
const newGame = () => game.createGame(colleges, 9876);
const toOpening = (state) => game.advanceDays(state, 366);

test('a new university starts with a completed main building at the chosen site', () => {
  const state = game.createGame(colleges, 9876, { x: 0, y: 0 });
  const main = game.mainBuilding(state);
  assert.equal(game.buildingAt(state, 1, 1), main);
  assert.equal(main.completeDay, state.day);
  assert.equal(state.cash, newGame().cash);

  const restored = game.readSave(JSON.stringify(state));
  assert.equal(game.mainBuilding(restored).x, 0);
  assert.equal(game.mainBuilding(restored).y, 0);
  assert.equal(game.startBuilding(restored, 'main', 4, 4).ok, false);
});

test('the selected main building site must fit entirely within the starting campus', () => {
  for (const position of [{ x: 11, y: 6 }, { x: 10, y: 7 }, { x: -1, y: 0 }, { x: 1.5, y: 0 }, null]) {
    assert.throws(() => game.createGame(colleges, 9876, position), /부지/);
  }
  const main = game.mainBuilding(game.createGame(colleges, 9876, { x: 10, y: 6 }));
  assert.deepEqual([main.x, main.y], [10, 6]);
});

test('building groups follow completed shared edges across turns and stay within one campus', () => {
  const state = newGame();
  const office = (id, x, y, extra) => ({ id, type: 'administration', x, y, completeDay: 0, ...extra });
  state.buildings.push(office(2, 0, 0), office(3, 2, 0), office(4, 3, 2, { completeDay: 1 }),
    office(5, 5, 4), office(6, 0, 0, { campus: 2 }), office(7, 0, 2, { type: 'dorm' }));
  assert.deepEqual(game.buildingGroup?.(state, 3).map(({ id }) => id), [2, 3]);
  state.day = 1;
  assert.deepEqual(game.buildingGroup(state, 4).map(({ id }) => id), [2, 3, 4]);
  for (const id of [5, 6, 7]) assert.deepEqual(game.buildingGroup(state, id).map((member) => member.id), [id]);
});

test('upgrading just one mixed-level wing leaves its connected neighbor unchanged', () => {
  const state = newGame();
  game.mainBuilding(state).level = 3;
  const [first, second] = game.startBatchConstruction(state, 'administration', [{ x: 0, y: 0 }, { x: 2, y: 0 }]).buildings;
  game.advanceDays(state, first.completeDay);
  first.level = 2;
  const neighbor = structuredClone(first);
  const { cost, duration } = game.nextUpgrade(state, second);
  const { cash, current: { capital } } = state;
  assert.ok(game.startUpgrade(state, second.id).ok);
  assert.equal(state.cash, cash - cost);
  assert.equal(state.current.capital, capital + cost);
  assert.deepEqual(first, neighbor);
  assert.equal(game.groupUpgradeQuote(state, first.id).cost, game.nextUpgrade(state, first).cost);
  const loaded = game.readSave(JSON.stringify(state));
  game.advanceDays(loaded, duration);
  const group = game.buildingGroup(loaded, second.id);
  assert.deepEqual(group[0], neighbor);
  assert.deepEqual(group.map(b => b.level), [2, 2]);
});

test('group upgrades quote mixed levels, skip blocked members and start the affordable batch atomically', () => {
  const state = newGame();
  game.mainBuilding(state).level = 3;
  const buildings = [0, 2, 4, 6].map((x) => game.startBuilding(state, 'administration', x, 0).building);
  game.advanceDays(state, buildings[0].completeDay);
  buildings[1].level = 2;
  buildings[2].level = 3;
  buildings[3].maintenance = { startDay: state.day, completeDay: state.day + 1 };
  const id = buildings[0].id;
  const quote = game.groupUpgradeQuote?.(state, id);
  assert.deepEqual(quote?.entries.map(({ level }) => level ?? null), [2, 3, null, null]);
  assert.equal(quote.cost, buildings.slice(0, 2).reduce((total, building) => total + game.nextUpgrade(state, building).cost, 0));
  const cash = state.cash, capital = state.current.capital;
  state.cash = quote.cost - 1;
  const before = structuredClone(state);
  assert.equal(game.startGroupUpgrade(state, id, quote).ok, false);
  assert.deepEqual(state, before);
  state.cash = cash;
  delete buildings[3].maintenance;
  const changed = structuredClone(state);
  assert.equal(game.startGroupUpgrade(state, id, quote).ok, false);
  assert.deepEqual(state, changed);
  buildings[3].maintenance = { startDay: state.day, completeDay: state.day + 1 };
  assert.equal(game.startGroupUpgrade(state, id, quote).ok, true);
  assert.equal(state.cash, cash - quote.cost);
  assert.equal(state.current.capital, capital + quote.cost);
  assert.equal(game.startGroupUpgrade(state, id, quote).ok, false);
  const saved = game.readSave(JSON.stringify(state));
  assert.deepEqual(game.buildingGroup(saved, id).map(({ upgrade }) => upgrade?.level), [2, 3, undefined, undefined]);
  game.advanceDays(saved, quote.duration);
  assert.deepEqual(game.buildingGroup(saved, id).map(({ level }) => level), [2, 3, 3, 1]);
});

test('a mixed group displays its majority material and changes only the quoted members atomically', () => {
  const state = newGame();
  const buildings = [0, 2, 4].map((x) => game.startBuilding(state, 'administration', x, 0).building);
  game.advanceDays(state, buildings[0].completeDay);
  const [first, second, third] = buildings;
  game.changeExterior(state, first.id, 'stone');
  game.changeExterior(state, second.id, 'glass');
  assert.deepEqual(game.buildingExteriorSummary?.(buildings), { exterior: 'stone', mixed: true });
  game.changeExterior(state, third.id, 'glass');
  const restored = game.readSave(JSON.stringify(state));
  assert.deepEqual(game.buildingExteriorSummary(game.buildingGroup(restored, first.id)), { exterior: 'glass', mixed: true });
  const quote = game.groupExteriorQuote(state, first.id, 'glass');
  assert.equal(quote.cost, game.exteriorChangeCost(first, 'glass'));
  assert.equal(quote.members.filter(({ cost }) => cost > 0).length, 1);
  const cash = state.cash;
  state.cash = quote.cost - 1;
  const unaffordable = structuredClone(state);
  assert.equal(game.changeGroupExterior(state, first.id, quote).ok, false);
  assert.deepEqual(state, unaffordable);
  state.cash = cash;
  const fourth = game.startBuilding(state, 'administration', 6, 0).building;
  game.advanceDays(state, fourth.completeDay - state.day);
  const joined = structuredClone(state);
  assert.equal(game.changeGroupExterior(state, first.id, quote).ok, false);
  assert.deepEqual(state, joined);
  const updated = game.groupExteriorQuote(state, first.id, 'glass');
  const capital = state.current.capital;
  assert.equal(game.changeGroupExterior(state, first.id, updated).ok, true);
  assert.equal(state.cash, joined.cash - updated.cost);
  assert.equal(state.current.capital, capital + updated.cost);
  assert.deepEqual(game.buildingExteriorSummary(game.buildingGroup(state, first.id)), { exterior: 'glass', mixed: false });
});

test('campus shuttle routes require one finished, road-connected stop at each campus and resume after reconnecting', () => {
  const state = newGame();
  assert.equal(game.startBuilding(state, 'shuttleStop', 0, 0, 2).ok, false);
  game.mainBuilding(state).level = 4;
  const first = game.startBuilding(state, 'shuttleStop', 0, 0).building;
  const anotherFirst = game.startBuilding(state, 'shuttleStop', 2, 0).building;
  const second = game.startBuilding(state, 'shuttleStop', 0, 0, 2).building;
  const driveway = [{ x: 0, y: 1 }];
  assert.equal(game.editPaving(state, driveway, 'road').ok, true);
  assert.equal(game.editPaving(state, [{ x: 2, y: 1 }], 'road').ok, true);
  assert.equal(game.editPaving(state, driveway, 'road', false, 2).ok, true);
  assert.equal(game.addShuttleRoute(state, first.id, second.id).ok, false);
  game.advanceDays(state, second.completeDay);
  assert.equal(game.addShuttleRoute(state, first.id, anotherFirst.id).ok, false);
  assert.equal(game.editPaving(state, driveway, 'road', true, 2).ok, true);
  assert.equal(game.addShuttleRoute(state, first.id, second.id).ok, false);
  assert.equal(game.editPaving(state, driveway, 'road', false, 2).ok, true);
  assert.equal(game.addShuttleRoute(state, second.id, first.id).ok, true);
  assert.deepEqual(state.shuttleRoutes, [{ first: first.id, second: second.id }]);
  assert.equal(game.addShuttleRoute(state, first.id, second.id).ok, false);
  const saved = game.readSave(JSON.stringify(state));
  assert.deepEqual(saved.shuttleRoutes, state.shuttleRoutes);
  assert.equal(game.shuttleStopStatus(saved, saved.buildings.find((item) => item.id === second.id)), 'ready');
  assert.equal(game.editPaving(saved, driveway, 'road', true, 2).ok, true);
  assert.equal(game.shuttleStopStatus(saved, second), 'unconnected');
  assert.equal(saved.shuttleRoutes.length, 1);
  assert.equal(game.editPaving(saved, driveway, 'road', false, 2).ok, true);
  assert.equal(game.shuttleStopStatus(saved, second), 'ready');
  assert.equal(game.removeShuttleRoute(saved, first.id).ok, true);
  assert.deepEqual(saved.shuttleRoutes, []);
});

test('paving is charged by layer, saved separately by campus, and removed one layer at a time', () => {
  const state = newGame();
  const cells = [{ x: 0, y: 1 }, { x: 2, y: 2 }];
  assert.deepEqual(game.pavingLine(...cells), [{ x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 2 }]);
  assert.equal(game.editPaving(state, cells, 'walk').ok, true);
  assert.equal(game.editPaving(state, [{ x: 0, y: 1 }], 'road').ok, true);
  assert.equal(game.editPaving(state, [{ x: 0, y: 1 }], 'road').ok, true);
  assert.equal(state.cash, 9495);
  assert.equal(state.current.capital, 5);
  assert.equal(game.editPaving(state, cells, 'road', true, 2).ok, false);
  game.mainBuilding(state).level = 4;
  assert.equal(game.editPaving(state, cells, 'road', false, 2).ok, true);
  const restored = game.readSave(JSON.stringify(state));
  assert.deepEqual(game.pavingForCampus(restored)[0], { x: 0, y: 1, campus: 1, walk: true, road: true });
  assert.equal(game.editPaving(restored, [{ x: 0, y: 1 }], 'walk', true).ok, true);
  assert.equal(game.pavingForCampus(restored)[0].road, true);
  assert.equal(game.pavingForCampus(restored)[0].walk, false);
  assert.equal(game.pavingForCampus(restored, 2).length, 2);
  assert.equal(restored.cash, state.cash);
});

test('paving decorations require a paved tile, coexist, and survive saving until the last surface is removed', () => {
  const state = newGame();
  const point = { x: 0, y: 1 };
  assert.equal(game.editPaving(state, [point], 'streetlight').ok, false);
  assert.equal(game.editPaving(state, [point], 'road').ok, true);
  assert.equal(game.editPaving(state, [point], 'walk').ok, true);
  const before = structuredClone(state);
  assert.equal(game.editPaving(state, [point, { x: 1, y: 1 }], 'streetlight').ok, false);
  assert.deepEqual(state, before);
  assert.equal(game.editPaving(state, [point, point], 'streetlight').ok, true);
  assert.equal(game.editPaving(state, [point], 'banner').ok, true);
  assert.equal(state.cash, before.cash);
  assert.equal(state.current.capital, before.current.capital);

  const saved = game.readSave(JSON.stringify(state));
  assert.deepEqual(game.pavingForCampus(saved), game.pavingForCampus(state));
  assert.equal(game.pavingForCampus(saved)[0].streetlight, true);
  assert.equal(game.pavingForCampus(saved)[0].banner, true);
  assert.equal(game.editPaving(saved, [point], 'banner', true).ok, true);
  assert.equal(game.pavingForCampus(saved)[0].banner, undefined);
  game.editPaving(saved, [point], 'road', true);
  assert.equal(game.pavingForCampus(saved)[0].streetlight, true);
  game.editPaving(saved, [point], 'walk', true);
  game.editPaving(saved, [point], 'road');
  assert.equal(game.pavingForCampus(saved)[0].streetlight, undefined);
});

test('building collisions and insufficient funds reject a paving batch before it is charged', () => {
  const state = newGame();
  const main = game.mainBuilding(state);
  const free = { x: 0, y: 0 };
  const before = structuredClone(state);
  assert.equal(game.editPaving?.(state, [free, { x: main.x, y: main.y }], 'road')?.ok, false);
  assert.equal(game.editPaving(state, [free, { x: 12, y: 0 }], 'road').ok, false);
  assert.deepEqual(state, before);
  state.cash = 2;
  assert.equal(game.editPaving(state, [free], 'road').ok, false);
  assert.equal(state.cash, 2);
  state.cash = 9500;
  assert.equal(game.editPaving(state, [free], 'walk').ok, true);
  assert.equal(game.startBuilding(state, 'parking', 0, 0).ok, false);
  assert.equal(game.startBuilding(state, 'parking', 2, 0).ok, true);
  assert.equal(state.current.capital, 301);
});

const build = (state, facility, x, y) => {
  const result = game.startBuilding(state, facility, x, y);
  assert.equal(result.ok, true, result.message);
  return state.buildings.at(-1);
};

test('the starting main building is free and its completed level limits campus upgrades', () => {
  const state = newGame();
  const main = state.buildings.find((building) => building.type === 'main');
  assert.equal(main?.level, 1);
  assert.equal(state.cash, 9500);
  assert.equal(state.current.capital, 0);
  assert.equal(game.campusCapacity(state), 120);
  assert.equal(game.administrationCapacity(state), 120);
  assert.equal(game.startBuilding(state, 'main', 0, 0).ok, false);
  const hall = build(state, 'hall', 3, 0);
  game.advanceDays(state, hall.completeDay - state.day);
  assert.equal(game.startUpgrade(state, hall.id).ok, false);
  for (let level = 2; level <= 5; level++) {
    assert.equal(game.startUpgrade(state, main.id).ok, true);
    assert.equal(game.campusUnlocked(state, 2), level === 5);
    game.advanceDays(state, main.upgrade.completeDay - state.day);
    assert.equal(main.level, level);
    assert.equal(game.campusUnlocked(state, 2), level >= 4);
    assert.equal(game.nextUpgrade(state, hall)?.level, 2);
  }
  assert.equal(game.nextUpgrade(state, main), null);
  assert.equal(game.campusCapacity(state), 840);
  assert.equal(game.administrationCapacity(state), 360);
  assert.equal(state.news.filter((entry) => entry.kind === 'campus').length, 1);
});

test('the second campus has separate parcels and construction, with shared capacity and saved progress', () => {
  let state = newGame();
  const main = state.buildings.find((building) => building.type === 'main');
  assert.equal(game.startBuilding(state, 'hall', 0, 0, 2).ok, false);
  assert.equal(game.expandCampus(state, [{ x: 12, y: 0 }], 2).ok, false);
  assert.equal(game.expandCampus(state, [{ x: 12, y: 0 }], 1).ok, true);
  main.level = 4;
  const first = build(state, 'hall', 0, 0);
  const second = game.startBuilding(state, 'hall', 0, 0, 2).building;
  assert.equal(game.buildingAt(state, 0, 0), first);
  assert.equal(game.buildingAt(state, 0, 0, 2), second);
  assert.deepEqual(game.campusGrid(state, [], 2), { width: 12, height: 8 });
  assert.equal(game.expandCampus(state, [{ x: 0, y: 8 }], 2).ok, true);
  assert.equal(game.campusGrid(state).height, 8);
  state = game.readSave(JSON.stringify(state));
  assert.deepEqual(game.campusGrid(state, [], 2), { width: 12, height: 10 });
  assert.equal(game.buildingAt(state, 0, 0, 2).id, second.id);
  game.advanceDays(state, second.completeDay);
  assert.equal(game.campusCapacity(state), 1260);
});

test('legacy saves get a main building without moving facilities or invalidating an upgrade', () => {
  const state = newGame();
  const main = state.buildings.shift();
  const existing = build(state, 'administration', main.x, main.y);
  game.advanceDays(state, existing.completeDay);
  existing.level = 2;
  existing.upgrade = { level: 3, startDay: state.day, completeDay: state.day + 80 };
  const restored = game.readSave(JSON.stringify(state));
  const replacement = restored.buildings.find((building) => building.type === 'main');
  assert.equal(replacement?.level, 3);
  assert.notEqual(replacement.id, existing.id);
  assert.deepEqual(game.buildingAt(restored, existing.x, existing.y), existing);
  assert.equal(restored.cash, state.cash);
  assert.deepEqual(game.readSave(JSON.stringify(restored)), restored);
});

test('paid exteriors charge by footprint and survive saving, with a free concrete reset', () => {
  const state = newGame();
  const hall = build(state, 'hall', 0, 0);
  const office = build(state, 'administration', 3, 0);
  const garden = build(state, 'garden', 5, 0);
  assert.equal(game.changeExterior?.(state, hall.id, 'stone')?.ok, false);
  game.advanceDays(state, hall.completeDay);
  const before = structuredClone(state);
  assert.equal(game.changeExterior(state, garden.id, 'stone').ok, false);
  assert.equal(game.changeExterior(state, hall.id, 'unknown').ok, false);
  assert.deepEqual(state, before);
  assert.equal(game.changeExterior(state, hall.id, 'stone').ok, true);
  assert.equal(game.changeExterior(state, office.id, 'green').ok, false);
  assert.equal(game.changeExterior(state, office.id, 'brick').ok, true);
  assert.equal(state.cash, before.cash - 260);
  assert.equal(state.current.capital, before.current.capital + 260);
  const restored = game.readSave(JSON.stringify(state));
  assert.equal(game.buildingAt(restored, hall.x, hall.y).exterior, 'stone');
  restored.cash = 0;
  const snapshot = structuredClone(restored);
  assert.equal(game.changeExterior(restored, hall.id, 'brick').ok, false);
  assert.deepEqual(restored, snapshot);
  assert.equal(game.changeExterior(restored, hall.id, 'stone').ok, true);
  assert.equal(game.changeExterior(restored, hall.id, 'concrete').ok, true);
  assert.equal(restored.cash, 0);
  assert.equal(restored.current.capital, snapshot.current.capital);
  delete game.buildingAt(restored, hall.x, hall.y).exterior;
  assert.equal(game.buildingAt(game.readSave(JSON.stringify(restored)), hall.x, hall.y).exterior, 'concrete');
});

test('finished premium exteriors add small preference gains and matching styles earn a combo', () => {
  const state = newGame();
  const hall = build(state, 'hall', 0, 0);
  const office = build(state, 'administration', 3, 0);
  game.advanceDays(state, hall.completeDay);
  const baseline = structuredClone(state);
  assert.equal(game.studentPreference(state).exteriorCombo, 0);
  for (const [style, points] of [['glass', .1], ['brick', .2], ['stone', .3]]) {
    assert.equal(game.changeExterior(state, hall.id, style).ok, true);
    assert.equal(game.studentPreference(state).exterior, points);
  }
  assert.equal(game.changeExterior(state, office.id, 'brick').ok, true);
  assert.equal(game.studentPreference(state).exteriorCombo, 0);
  assert.equal(game.changeExterior(state, office.id, 'stone').ok, true);
  assert.equal(game.studentPreference(state).exterior, .6);
  assert.equal(game.studentPreference(state).exteriorCombo, .1);
  assert.equal(game.studentPreference(state, state.colleges[0]).exteriorCombo, .1);
  toOpening(state);
  toOpening(baseline);
  for (const [index, row] of state.admissions[0].rows.entries()) {
    assert.ok(row.registrationChance > baseline.admissions[0].rows[index].registrationChance);
  }
});

test('founding choices and construction include the medical college and its teaching building', () => {
  assert.deepEqual(Object.entries(COLLEGES).map(([id, college]) => [college.name, FACILITIES[id].name]), [
    ['인문대', '인문관'], ['정경대', '정경관'], ['법대', '법학관'], ['경영대', '경영관'],
    ['이과대', '이학관'], ['공과대', '공학관'], ['정보대', '정보관'], ['생명과학대', '생명과학관'],
    ['예술대', '예술관'], ['사범대', '교육관'], ['의과대', '의학관'],
  ]);
  assert.equal(FACILITIES.hall.name, '교양관');
  const state = game.createGame(['law', 'information', 'medicine'], 9876);
  const building = build(state, 'information', 2, 2);
  game.advanceDays(state, building.completeDay);
  assert.equal(state.news[0].title, '정보관 준공');
});

test('inbox keeps simultaneous notices, persists read status and retains the latest 30', () => {
  const state = newGame();
  const first = build(state, 'hall', 0, 0);
  build(state, 'hall', 3, 0);
  game.advanceDays(state, first.completeDay);
  assert.equal(state.news.length, 2);
  assert.ok(state.news.every(message => message.unread));
  const restored = game.readSave(JSON.stringify(state));
  assert.deepEqual(restored.news, state.news);
  game.markNewsRead(restored);
  const read = game.readSave(JSON.stringify(restored));
  assert.equal(read.news.length, 2);
  assert.ok(read.news.every(message => !message.unread));
  game.advanceDays(read, 366 - read.day);
  assert.equal(read.news.filter(message => message.unread).length, 1);
  assert.equal(read.news[0].kind, 'admission');
  game.advanceDays(read, 365 * 20);
  assert.equal(read.news.length, 30);
  assert.ok(read.news.every((message, i) => !i || message.day <= read.news[i - 1].day));
});

test('existing campus saves keep their construction data under the new names', () => {
  const state = game.createGame(['social', 'science', 'health'], 9876);
  build(state, 'hall', 2, 2);
  build(state, 'science', 6, 2);
  game.advanceDays(state, 30);
  const saved = game.readSave(JSON.stringify(state));
  assert.deepEqual(saved, state);
  assert.equal(FACILITIES[game.buildingAt(saved, 2, 2).type].name, '교양관');
  assert.equal(FACILITIES[game.buildingAt(saved, 6, 2).type].name, '이학관');
});

test('exactly three distinct colleges start with only the main building', () => {
  assert.throws(() => game.createGame(['engineering', 'engineering', 'science']));
  const state = newGame();
  assert.equal(state.colleges.length, 3);
  assert.deepEqual(state.buildings.map(({ type }) => type), ['main']);
  assert.equal(state.campaignYear, 0);
});

test('rankings begin at 50 and show only places one to nine and our university', () => {
  const state = newGame();
  assert.equal(game.currentRank(state), 50);
  const rows = game.rankingRows(state);
  assert.deepEqual(rows.map((entry) => entry.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9, 50]);
  assert.equal(rows.at(-1).id, 'player');

  state.reports.push({ rank: 3, rankings: rows.slice(0, 9).map((entry) => ({
    ...entry, id: entry.rank === 3 ? 'player' : entry.id,
  })) });
  assert.equal(game.rankingRows(state).length, 9);
  assert.equal(game.rankingRows(state).filter((entry) => entry.id === 'player').length, 1);
});

test('annual evaluation and older ranking records use the full fifty-university field', () => {
  const state = newGame();
  build(state, 'hall', 2, 2);
  game.advanceDays(state, 750);
  const report = state.reports[0];
  assert.equal(report.rankings.length, 50);
  assert.equal(report.rank, report.rankings.find((entry) => entry.id === 'player').rank);
  report.rankings = report.rankings.slice(0, 12);
  report.rank = 12;
  const restored = game.readSave(JSON.stringify(state));
  assert.equal(restored.reports[0].rankings.length, 50);
  assert.equal(restored.reports[0].score, report.score);
});

test('construction charges once and adds capacity only on its completion date', () => {
  let state = newGame();
  const balance = state.cash;
  const building = build(state, 'hall', 2, 2);
  assert.ok(state.cash < balance);
  assert.equal(game.campusCapacity(state), 120);
  game.advanceDays(state, building.completeDay - state.day - 1);
  state = game.readSave(JSON.stringify(state));
  const before = state.cash;
  game.advanceDays(state, 1);
  assert.equal(game.campusCapacity(state), 600);
  assert.equal(state.cash, before);
  assert.equal(state.news.filter((entry) => entry.kind === 'construction').length, 1);
});

test('a new university has 95억 capital and pays five times the original new construction cost', () => {
  const state = newGame();
  assert.equal(state.cash, 9500);
  const capital = state.current.capital;
  build(state, 'hall', 2, 2);
  assert.equal(state.cash, 6900);
  assert.equal(state.current.capital - capital, 2600);
  state.cash = 2149;
  assert.equal(game.startBuilding(state, 'dorm', 6, 2).ok, false);
  assert.equal(state.cash, 2149);
});

test('rejected placement leaves the entire saved state intact', () => {
  const state = newGame();
  build(state, 'hall', 2, 2);
  const before = JSON.stringify(state);
  assert.equal(game.startBuilding(state, 'dorm', 2, 2).ok, false);
  assert.equal(game.startBuilding(state, 'hall', 11, 7).ok, false);
  assert.equal(JSON.stringify(state), before);
  state.cash = 0;
  assert.equal(game.startBuilding(state, 'dorm', 6, 1).ok, false);
});

test('expansion only purchases the selected parcels and preserves existing buildings', () => {
  const state = newGame();
  const hall = build(state, 'hall', 2, 2);
  assert.equal(game.assessPlacement(state, 'dorm', 12, 2).ok, false);
  const cash = state.cash;
  const capital = state.current.capital;
  assert.equal(game.expandCampus(state, [{ x: 12, y: 2 }, { x: 4, y: 8 }]).ok, true);
  assert.deepEqual(game.campusGrid(state), { width: 14, height: 10 });
  assert.equal(state.cash, cash - 120);
  assert.equal(state.current.capital, capital + 120);
  assert.equal(state.current.spending, 0);
  assert.deepEqual(game.buildingAt(state, 2, 2), hall);
  assert.equal(game.assessPlacement(state, 'dorm', 12, 2).ok, true);
  assert.equal(game.assessPlacement(state, 'dorm', 12, 4).ok, false);
  assert.equal(game.assessPlacement(state, 'dorm', 11, 3).ok, false);
  const saved = game.readSave(JSON.stringify(state));
  assert.deepEqual(game.campusGrid(saved), { width: 14, height: 10 });
  build(saved, 'dorm', 12, 2);
  assert.ok(game.availableParcels(saved).some(({ x, y }) => x === 14 && y === 2));
});

test('legacy land remains owned and rejected purchases leave the state intact', () => {
  const state = newGame();
  delete state.parcels;
  state.expansionLevel = 1;
  const legacy = game.readSave(JSON.stringify(state));
  assert.deepEqual(game.campusGrid(legacy), { width: 14, height: 10 });
  assert.equal(game.assessPlacement(legacy, 'dorm', 12, 8).ok, true);
  legacy.cash = 59;
  const before = JSON.stringify(legacy);
  assert.equal(game.expandCampus(legacy, [{ x: 14, y: 8 }]).ok, false);
  assert.equal(JSON.stringify(legacy), before);
  legacy.cash = 10000;
  const available = { x: 14, y: 8 };
  const funded = JSON.stringify(legacy);
  assert.equal(game.expandCampus(legacy, [{ x: 20, y: 16 }]).ok, false);
  assert.equal(game.expandCampus(legacy, [available, available]).ok, false);
  assert.equal(JSON.stringify(legacy), funded);
  assert.equal(game.expandCampus(legacy, [available]).ok, true);
  assert.equal(game.expandCampus(legacy, [available]).ok, false);
  legacy.expansionLevel = 6;
  assert.ok(game.ownsCampusCell(legacy, 23, 19));
  assert.ok(game.availableParcels(legacy).some(p => p.x < 0));
  assert.ok(game.availableParcels(legacy).every(p => p.x < 0 || p.y < 0));
});

test('upgrading a finished building preserves its original benefits until work is complete', () => {
  let state = newGame();
  const hall = build(state, 'hall', 2, 2);
  assert.equal(game.startUpgrade(state, game.mainBuilding(state).id).ok, true);
  assert.equal(game.startUpgrade(state, hall.id).ok, false);
  game.advanceDays(state, hall.completeDay);
  const previous = state.cash;
  assert.equal(game.startUpgrade(state, hall.id).ok, true);
  assert.ok(state.cash < previous);
  assert.equal(game.campusCapacity(state), 660);
  assert.equal(game.startUpgrade(state, hall.id).ok, false);
  state = game.readSave(JSON.stringify(state));
  game.advanceDays(state, hall.upgrade.completeDay - state.day);
  assert.equal(game.campusCapacity(state), 900);
  assert.equal(game.buildingAt(state, hall.x, hall.y).level, 2);
  assert.equal(game.buildingAt(state, hall.x, hall.y).upgrade, undefined);
  assert.equal(state.news.filter((item) => item.title === '교양관 Lv.2 업그레이드 완료').length, 1);
});

test('student amenities improve the score after completion and increase modeled registration', () => {
  const state = newGame();
  build(state, 'hall', 2, 2);
  assert.deepEqual(['welfare', 'lake', 'garden', 'union'].map((id) => FACILITIES[id]?.name),
    ['복지관', '호수', '정원', '학생회관']);
  const baseline = game.readSave(JSON.stringify(state));
  build(state, 'garden', 7, 2);
  assert.equal(game.studentPreference(state).score, game.studentPreference(baseline).score);
  toOpening(state);
  toOpening(baseline);
  assert.equal(game.studentPreference(state).amenities, 4);
  assert.ok(game.studentPreference(state).score > game.studentPreference(baseline).score);
  for (const admission of state.admissions[0].rows) {
    assert.ok(admission.preference > baseline.admissions[0].rows.find((row) => row.id === admission.id).preference);
    assert.ok(admission.registrationChance >
      baseline.admissions[0].rows.find((row) => row.id === admission.id).registrationChance);
  }
});

test('a plaza occupies 3×2 and contributes to student preference after construction and upgrading', () => {
  const state = newGame();
  const plaza = build(state, 'plaza', 0, 0);
  assert.equal(state.current.capital, 700);
  assert.equal(game.buildingAt(state, 2, 1), plaza);
  assert.equal(game.buildingAt(state, 2, 2), undefined);
  const points = () => game.studentPreference(state).facilities.find(({ type }) => type === 'plaza')?.points;
  assert.equal(points(), 0);
  game.advanceDays(state, plaza.completeDay);
  assert.equal(points(), 6);
  const main = game.mainBuilding(state);
  assert.equal(game.startUpgrade(state, main.id).ok, true);
  game.advanceDays(state, main.upgrade.completeDay - state.day);
  assert.equal(game.startUpgrade(state, plaza.id).ok, true);
  game.advanceDays(state, plaza.upgrade.completeDay - state.day - 1);
  assert.equal(points(), 6);
  game.advanceDays(state, 1);
  assert.equal(points(), 9);
});

test('a completed library improves both semester research and measured student achievement', () => {
  const baseline = newGame();
  build(baseline, 'hall', 2, 2);
  const withLibrary = game.readSave(JSON.stringify(baseline));
  const library = build(withLibrary, 'library', 6, 2);
  assert.equal(game.libraryEffects(withLibrary).research, 0);
  game.advanceDays(withLibrary, library.completeDay);
  assert.equal(game.libraryEffects(withLibrary).research, 20);
  assert.ok(game.libraryEffects(withLibrary).learning > 0);
  game.advanceDays(withLibrary, 580 - library.completeDay);
  game.advanceDays(baseline, 580);
  const research = (state) => state.researchTerms.at(-1).rows.reduce((total, row) => total + row.publications, 0);
  assert.ok(research(withLibrary) > research(baseline));
  assert.ok(game.studentAchievement(withLibrary) > game.studentAchievement(baseline));
  const restored = game.readSave(JSON.stringify(withLibrary));
  assert.equal(restored.researchTerms.length, 1);
  game.advanceDays(restored, 4);
  assert.equal(restored.researchTerms.length, 1);
});

test('maintenance forecast matches the first available repair and resets after service', () => {
  const state = newGame();
  const main = game.mainBuilding(state);
  const forecast = game.maintenanceInfo(state, main);
  assert.equal(forecast.daysUntilWear, 8 * 365 + 92);
  state.day = forecast.daysUntilWear - 1;
  assert.equal(game.nextMaintenance(state, main), null);
  state.day++;
  assert.deepEqual(game.nextMaintenance(state, main), forecast.quote);
  assert.ok(game.startMaintenance(state, main.id).ok);
  assert.equal(main.maintenance.cost, forecast.quote.cost);
  game.advanceDays(state, forecast.quote.duration);
  const repaired = game.maintenanceInfo(state, main);
  assert.equal(repaired.condition, 100);
  assert.equal(repaired.daysUntilWear, forecast.daysUntilWear);
  assert.equal(repaired.ageDays, state.day);
});

test('capacity declines with age and paid maintenance restores it once after completion', () => {
  let state = newGame();
  const hall = build(state, 'hall', 0, 0);
  game.advanceDays(state, 15 * 365);
  assert.ok(game.facilityCondition(hall, state.day) < 100);
  const agedCapacity = game.campusCapacity(state);
  assert.ok(agedCapacity < 480);
  state.cash = 2000;
  assert.equal(game.startMaintenance(state, hall.id).ok, true);
  const paid = state.cash;
  assert.equal(game.startMaintenance(state, hall.id).ok, false);
  assert.equal(state.cash, paid);
  assert.equal(game.campusCapacity(state), agedCapacity);
  state = game.readSave(JSON.stringify(state));
  game.advanceDays(state, hall.maintenance.completeDay - state.day);
  assert.equal(game.campusCapacity(state), 480 + game.facilityBenefits(game.mainBuilding(state), state.day).capacity);
  assert.equal(game.buildingAt(state, hall.x, hall.y).maintenance, undefined);
});

test('administrative throughput limits campus growth until a completed office adds capacity', () => {
  const standard = newGame();
  build(standard, 'hall', 0, 0);
  const expanded = game.readSave(JSON.stringify(standard));
  const office = build(expanded, 'administration', 4, 0);
  assert.equal(game.administrationCapacity(expanded), 120);
  game.advanceDays(expanded, office.completeDay);
  assert.equal(game.administrationCapacity(expanded), 360);
  game.advanceDays(expanded, 1500 - office.completeDay);
  game.advanceDays(standard, 1500);
  assert.ok(game.enrollment(standard) <= 120);
  assert.ok(game.enrollment(expanded) > game.enrollment(standard));
  assert.ok(expanded.current.staff > standard.current.staff);
});

test('college buildings add university-wide administration as they complete, improve, and age', () => {
  const state = newGame();
  const building = build(state, 'engineering', 0, 0);
  const hall = build(state, 'hall', 4, 0);
  assert.equal(game.administrationCapacity(state), 120);
  game.advanceDays(state, hall.completeDay);
  assert.equal(game.administrationCapacity(state), 120);
  game.advanceDays(state, building.completeDay - state.day);
  assert.equal(game.admissionOutlook(state).available, 180);
  const main = game.mainBuilding(state);
  assert.equal(game.startUpgrade(state, main.id).ok, true);
  game.advanceDays(state, main.upgrade.completeDay - state.day);
  assert.equal(game.startUpgrade(state, building.id).ok, true);
  assert.equal(game.administrationCapacity(state), 240);
  game.advanceDays(state, building.upgrade.completeDay - state.day);
  assert.equal(game.administrationCapacity(state), 270);
  game.advanceDays(state, building.conditionDay + 10 * 365 - state.day);
  assert.equal(game.administrationCapacity(state), 83 + game.facilityBenefits(main, state.day).administration);
});

test('research evaluation uses a five-year window and discards older results', () => {
  const reports = [100, 100, 60, 60, 60, 60].map((publications) => ({ publications }));
  assert.equal(game.researchAssessment(reports, 60), 60);
  assert.equal(game.researchAssessment(reports, 100), 68);
});

test('repeating an amenity earns less preference than the first facility of its type', () => {
  const state = newGame();
  build(state, 'garden', 0, 0);
  game.advanceDays(state, 55);
  const first = game.studentPreference(state);
  build(state, 'garden', 3, 0);
  game.advanceDays(state, 55);
  const second = game.studentPreference(state);
  assert.ok(second.amenities > first.amenities);
  assert.ok(second.amenities - first.amenities < first.amenities);
});

test('finance ventures account for income and expense and grow with sustained operation', () => {
  const state = newGame();
  build(state, 'extensionCenter', 0, 0);
  toOpening(state);
  assert.equal(game.editVenture(state, 'extension', 40).ok, true);
  const early = game.ventureProjection(state, 'extension');
  game.advanceDays(state, 12 * 31);
  const mature = game.ventureProjection(state, 'extension');
  assert.ok(mature.revenue > early.revenue);
  assert.ok(mature.revenue > mature.cost);
  assert.ok(state.current.ventureRevenue > 0);
  assert.equal(state.reports.at(-1).accounts.ventureCosts + state.current.ventureCosts, 480);
  assert.ok(state.ventureResults.extension.revenue > 0);
  const restored = game.readSave(JSON.stringify(state));
  assert.deepEqual(game.ventureProjection(restored, 'extension'), mature);
});

test('mature ventures can make a loss and reloading preserves future business results', () => {
  const state = newGame();
  game.advanceDays(state, build(state, 'extensionCenter', 0, 0).completeDay);
  assert.equal(game.editVenture(state, 'extension', 40).ok, true);
  game.advanceDays(state, 365);
  const projection = game.ventureProjection(state, 'extension');
  assert.equal(projection.lossChance, .15);
  const replay = game.readSave(JSON.stringify(state));
  const outcomes = new Set();
  for (let i = 0; i < 36; i++) {
    game.advanceDays(state, 31);
    game.advanceDays(replay, 31);
    const latest = state.ventureResults.extension;
    outcomes.add(Math.sign(latest.revenue - latest.cost));
    assert.deepEqual(latest, replay.ventureResults.extension);
  }
  assert.ok(outcomes.has(-1) && outcomes.has(1));
});

test('better employment and academic outcomes increase giving for the same graduating class', () => {
  const state = newGame();
  assert.equal(game.ventureProjection(state, 'alumni').revenue, 0);
  state.reports = [{ year: 4, graduates: 260, employed: 130, achievement: 65 }];
  assert.equal(game.ventureProjection(state, 'alumni').revenue, 0);
  game.advanceDays(state, build(state, 'alumniCenter', 0, 0).completeDay);
  const lower = game.ventureProjection(state, 'alumni').revenue;
  state.reports[0].achievement = 90;
  const withStrongerAcademics = game.ventureProjection(state, 'alumni').revenue;
  assert.ok(withStrongerAcademics > lower);
  state.reports[0].employed = 240;
  assert.ok(game.ventureProjection(state, 'alumni').revenue > withStrongerAcademics);
});

test('every venture waits for its own finished facility and resumes a stored budget on the next monthly settlement', () => {
  for (const [id, type, price] of [
    ['alumni', 'alumniCenter', 800], ['extension', 'extensionCenter', 1000],
    ['partnership', 'partnershipCenter', 1200],
  ]) {
    let state = newGame();
    assert.equal(game.editVenture(state, id, 40).ok, false, id);
    state.ventures[id] = { budget: 40, months: 5 };
    state = game.readSave(JSON.stringify(state));
    const building = build(state, type, 0, 0);
    assert.equal(state.current.capital, price);
    assert.equal(game.ventureProjection(state, id).status, 'building');
    assert.equal(game.editVenture(state, id, 50).ok, false);
    game.advanceDays(state, building.completeDay - 1);
    assert.deepEqual(state.ventures[id], { budget: 40, months: 5 });
    assert.equal(state.current.ventureCosts, 0);
    assert.equal(state.current.ventureRevenue, 0);
    assert.equal(state.financeRng, undefined);
    game.advanceDays(state, 1);
    assert.equal(game.ventureProjection(state, id).status, 'ready');
    assert.equal(game.ventureProjection(state, id).cost, 40);
    do {
      game.advanceDays(state, 1);
    } while (game.gameDate(state.day).day !== 1);
    assert.equal(state.current.ventureCosts, 40);
    assert.equal(state.ventures[id].months, 6);
  }
});

test('대학병원 신축 기본가는 모든 난이도에서 100억이며 부족하면 착공하지 않는다', () => {
  for (const difficulty of ['easy', 'hard', 'impossible']) {
    const state = game.createGame(['engineering', 'science', 'medicine'], 9876, undefined, difficulty);
    assert.equal(game.constructionCost('hospital', state), 10000);
    state.cash = 9999;
    const before = structuredClone(state);
    assert.match(game.startBuilding(state, 'hospital', 0, 0).message, /공사비/);
    assert.deepEqual(state, before);
    state.cash = 10000;
    assert.ok(game.startBuilding(state, 'hospital', 0, 0).ok);
    assert.equal(state.cash, 0);
  }
});

test('양 캠퍼스 건물 10동마다 신축비가 오르고 일괄 착공과 철거에도 동수를 반영한다', () => {
  const state = game.createGame(colleges, 9876, { x: 10, y: 6 });
  game.mainBuilding(state).level = 4;
  state.cash = 100000;
  const sites = Array.from({ length: 12 }, (_, i) => ({ x: i % 6 * 2, y: Math.floor(i / 6) * 2 }));
  assert.ok(game.startBatchConstruction(state, 'administration', sites.slice(0, 8), 2).ok);
  assert.ok(game.startBuilding(state, 'forest', 0, 5).ok);
  assert.ok(game.startBuilding(state, 'shuttleStop', 3, 5).ok);
  assert.deepEqual(game.constructionTier(state), { count: 9, percent: 0 });
  assert.equal(game.constructionCost('forest', state, 3), 600);
  const quote = game.assessBatchConstruction(state, 'administration', sites);
  assert.equal(quote.cost, 1450 + 10 * 1595 + 1740);
  state.cash = quote.cost - 1;
  const before = structuredClone(state);
  assert.equal(game.startBatchConstruction(state, 'administration', sites).ok, false);
  assert.deepEqual(state, before);
  state.cash = quote.cost;
  const result = game.startBatchConstruction(state, 'administration', sites);
  assert.equal(result.cost, quote.cost);
  assert.equal(state.cash, 0);
  assert.equal(state.current.capital - before.current.capital, quote.cost);
  assert.equal(game.constructionCost('hospital', state), 12000);
  assert.equal(game.constructionCost('forest', state), 720);
  assert.equal(game.constructionCost('shuttleStop', state), 180);
  for (const b of result.buildings.slice(-2)) game.demolishBuilding(state, b.id);
  assert.equal(game.constructionCost('hospital', game.readSave(JSON.stringify(state))), 11000);
});

test('new hospitals occupy 3×3 and additional wings must share an edge on the same campus', () => {
  const state = newGame();
  const before = structuredClone(state);
  assert.match(game.startBuilding(state, 'hospital', 0, 0).message, /의과대/);
  assert.deepEqual(state, before);

  build(state, 'hall', 0, 4);
  toOpening(state);
  assert.equal(game.openCollege(state, 'medicine').ok, true);
  state.cash = 20000;
  const first = build(state, 'hospital', 0, 0);
  assert.equal(game.buildingAt(state, 2, 2), first);
  assert.equal(game.buildingAt(state, 2, 3), undefined);
  const construction = structuredClone(state);
  assert.match(game.startBuilding(state, 'hospital', 8, 0).message, /변/);
  assert.match(game.startBuilding(state, 'hospital', 3, 3).message, /변/);
  assert.deepEqual(state, construction);
  const wing = build(state, 'hospital', 3, 1);
  assert.match(game.startBuilding(state, 'hospital', 0, 0, 2).message, /본관/);

  game.advanceDays(state, first.completeDay - state.day);
  assert.equal(game.ventureProjection(state, 'hospital').revenue, 90);
  assert.deepEqual(game.buildingGroup(state, first.id).map(({ id }) => id), [first.id, wing.id]);
});

test('each campus starts an independent hospital and connects only its own wings', () => {
  for (const firstCampus of [1, 2]) {
    const state = game.createGame(['engineering', 'science', 'medicine'], 9876);
    state.cash = 30000;
    game.mainBuilding(state).level = 4;
    const other = 3 - firstCampus;
    const first = game.startBuilding(state, 'hospital', 0, 0, firstCampus).building;
    const second = game.startBuilding(state, 'hospital', 8, 0, other).building;
    assert.ok(first && second);
    const before = structuredClone(state);
    assert.match(game.startBuilding(state, 'hospital', 3, 0, other).message, /변/);
    assert.deepEqual(state, before);
    const wing = game.startBuilding(state, 'hospital', 5, 1, other).building;
    assert.ok(wing);
    const restored = game.readSave(JSON.stringify(state));
    game.advanceDays(restored, wing.completeDay);
    assert.equal(game.buildingGroup(restored, first.id).length, 1);
    assert.deepEqual(game.buildingGroup(restored, second.id).map(b => b.id), [second.id, wing.id]);
    assert.equal(game.ventureProjection(restored, 'hospital').revenue, 135);
  }
});

test('a saved 3×2 hospital keeps its footprint and can connect to new 3×3 wings', () => {
  const state = game.createGame(['engineering', 'science', 'medicine'], 9876);
  state.cash = 30000;
  const first = build(state, 'hospital', 2, 3);
  delete first.footprintHeight;
  const restored = game.readSave(JSON.stringify(state));
  const legacy = restored.buildings.find(({ id }) => id === first.id);
  assert.equal(game.buildingAt(restored, 4, 4), legacy);
  assert.equal(game.buildingAt(restored, 4, 5), undefined);
  assert.equal(game.exteriorChangeCost(legacy, 'glass'), 60);
  const below = build(restored, 'hospital', 2, 5);
  const side = build(restored, 'hospital', 5, 1);
  game.advanceDays(restored, first.completeDay);
  assert.deepEqual(game.buildingGroup(restored, first.id).map(({ id }) => id), [first.id, below.id, side.id]);
  assert.equal(game.buildingAt(restored, 4, 7), below);
  assert.equal(game.exteriorChangeCost(below, 'glass'), 90);
  assert.deepEqual(game.readSave(JSON.stringify(restored)), restored);
});

test('a completed hospital earns and spends once per monthly settlement after reload', () => {
  const state = game.createGame(['engineering', 'science', 'medicine'], 9876);
  state.cash = 15000;
  const hospital = build(state, 'hospital', 0, 0);
  assert.equal(game.ventureProjection(state, 'hospital').status, 'building');
  game.advanceDays(state, hospital.completeDay - 1);
  assert.equal(state.current.ventures.hospital, undefined);
  game.advanceDays(state, 1);
  const restored = game.readSave(JSON.stringify(state));
  const medicine = restored.colleges.find(({ id }) => id === 'medicine');
  assert.equal(game.ventureProjection(restored, 'hospital').revenue, 45);
  medicine.cohorts.push({ count: 50, years: 0, months: 0, career: 0 });
  const forecast = game.ventureProjection(restored, 'hospital');
  assert.equal(forecast.status, 'ready');
  assert.equal(forecast.revenue, 55);
  assert.equal(forecast.cost, 32.5);
  assert.deepEqual([forecast.minCost, forecast.maxCost], [25, 40]);
  assert.equal(restored.hospitalRng, undefined);
  assert.equal(game.editVenture(restored, 'hospital', 50).ok, false);
  const withoutHospital = structuredClone(restored);
  withoutHospital.buildings = withoutHospital.buildings.filter(({ type }) => type !== 'hospital');
  do {
    game.advanceDays(restored, 1);
    game.advanceDays(withoutHospital, 1);
  } while (game.gameDate(restored.day).day !== 1);
  const receipt = restored.current.ventures.hospital;
  assert.equal(receipt.revenue, 55);
  assert.ok(receipt.cost >= 25 && receipt.cost <= 40);
  assert.equal(restored.current.ventureRevenue, 55);
  assert.equal(restored.current.ventureCosts, receipt.cost);
  assert.equal(Math.round((restored.cash - withoutHospital.cash) * 100), Math.round((55 - receipt.cost) * 100));
  assert.equal(restored.financeRng, undefined);

  const afterSettlement = game.readSave(JSON.stringify(restored));
  game.advanceDays(afterSettlement, 1);
  assert.deepEqual(afterSettlement.current.ventures.hospital, receipt);
  game.advanceDays(afterSettlement, 29);
  game.advanceDays(restored, 30);
  assert.deepEqual(afterSettlement, restored);
  assert.notEqual(restored.ventureResults.hospital.cost, receipt.cost);
});

test('a hospital upgrade scales revenue and the actual cost range only after completion', () => {
  let state = game.createGame(['engineering', 'science', 'medicine'], 9876);
  state.cash = 15000;
  for (const college of state.colleges) college.quota = 0;
  let hospital = build(state, 'hospital', 0, 0);
  game.advanceDays(state, hospital.completeDay);
  assert.equal(game.nextUpgrade(state, hospital), null);

  const main = game.mainBuilding(state);
  assert.equal(game.startUpgrade(state, main.id).ok, true);
  game.advanceDays(state, main.upgrade.completeDay - state.day);
  assert.equal(game.startUpgrade(state, hospital.id).ok, true);
  const completionDay = hospital.upgrade.completeDay;
  const base = game.ventureProjection(state, 'hospital');
  assert.equal(base.revenue, 45);
  game.advanceDays(state, completionDay - state.day - 1);
  assert.deepEqual(game.ventureProjection(state, 'hospital'), base);

  state = game.readSave(JSON.stringify(state));
  hospital = state.buildings.find(({ type }) => type === 'hospital');
  game.advanceDays(state, 1);
  assert.equal(hospital.level, 2);
  const larger = game.ventureProjection(state, 'hospital');
  assert.deepEqual([larger.revenue, larger.minCost, larger.maxCost], [67.5, 37.5, 60]);
  assert.deepEqual(game.hospitalFinances(state, 5), { revenue: 135, minCost: 75, maxCost: 120 });
  do {
    game.advanceDays(state, 1);
  } while (game.gameDate(state.day).day !== 1);
  const latest = state.ventureResults.hospital;
  assert.equal(latest.revenue, larger.revenue);
  assert.ok(latest.cost >= larger.minCost && latest.cost <= larger.maxCost);
});

test('student satisfaction is unavailable without students and responds to capacity and student support', () => {
  const state = newGame();
  assert.equal(game.studentSatisfaction?.(state)?.score, null);
  build(state, 'hall', 0, 0);
  build(state, 'engineering', 4, 0);
  toOpening(state);
  const college = state.colleges[0];
  const before = game.studentSatisfaction(state, college);
  assert.equal(before.score, 75);
  assert.equal(game.editCollege(state, college.id, { support: 12 }).ok, true);
  const supported = game.studentSatisfaction(state, college);
  assert.equal(supported.support, 10.59);
  assert.equal(supported.score, 85.59);
  assert.equal(game.studentSatisfaction(state, state.colleges[1]).score, 75);
  const dorm = build(state, 'dorm', 7, 0);
  game.advanceDays(state, dorm.completeDay - state.day);
  assert.equal(game.studentSatisfaction(state, college).score, 95.59);
});

test('year-end withdrawals use the stored average, exclude graduates, and survive a save without repetition', () => {
  for (const [score, expected] of [[null, 0], [59.99, 5], [60, 3], [69.99, 3], [70, 0]]) {
    let state = newGame();
    for (const college of state.colleges) college.quota = 0;
    toOpening(state);
    // February 28 is day 730 of this calendar, the last day of year one.
    state.day = 729;
    const college = state.colleges[0];
    const cohort = (count, years) => ({ count, years, months: 12, career: 0 });
    college.cohorts = [cohort(20, 0), cohort(30, 1), cohort(40, 3)];
    if (score !== null) college.satisfaction = { total: score, months: 1 };
    state = game.readSave(JSON.stringify(state));
    assert.equal(game.studentRetention?.(state.colleges[0])?.expectedWithdrawals, expected);
    game.advanceDays(state, 1);
    assert.equal(state.reports[0].graduates, 40);
    assert.equal(state.reports[0].withdrawals, expected);
    assert.equal(state.reports[0].colleges[0].satisfaction, score);
    assert.equal(game.enrollment(state), 50 - expected);
    state = game.readSave(JSON.stringify(state));
    game.advanceDays(state, 1);
    assert.equal(state.reports.length, 1);
    assert.equal(game.enrollment(state), 50 - expected);
    assert.equal(state.current.tuition, Math.round((50 - expected) * 57) / 100);
  }
});

test('tuition defaults to 57, validates edits and survives saving in whole units of ten thousand won', () => {
  const state = newGame();
  assert.equal(state.tuition, 57);
  delete state.tuition;
  assert.equal(game.readSave(JSON.stringify(state)).tuition, 57);

  for (const amount of [0, 100, 175]) {
    assert.equal(game.editTuition(state, amount).ok, true);
    assert.equal(game.readSave(JSON.stringify(state)).tuition, amount);
  }
  const before = structuredClone(state);
  for (const amount of [-1, 57.5, '57', null, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(game.editTuition(state, amount).ok, false);
    assert.deepEqual(state, before);
  }
  assert.equal(game.readSave(JSON.stringify({ ...state, tuition: -1 })), null);
});

test('changing tuition only affects receipts from the next monthly settlement onward', () => {
  const state = toOpening(newGame());
  const students = game.enrollment(state);
  assert.ok(students > 0);
  assert.equal(state.current.tuition, students * 57 / 100);

  const baseline = structuredClone(state);
  assert.equal(game.editTuition(state, 180).ok, true);
  assert.deepEqual(state.current, baseline.current);
  assert.equal(state.cash, baseline.cash);
  game.advanceDays(state, 30);
  assert.deepEqual(state.current, baseline.current);
  game.advanceDays(state, 1);
  game.advanceDays(baseline, 31);
  assert.equal(state.current.tuition, students * 237 / 100);
  for (const [actual, original] of [[state.cash, baseline.cash], [state.current.revenue, baseline.current.revenue]]) {
    assert.equal(Math.round((actual - original) * 100), students * 123);
  }

  assert.equal(game.editTuition(state, 0).ok, true);
  game.advanceDays(state, 30);
  assert.equal(state.current.tuition, students * 237 / 100);
});

test('college and business budgets above 100 survive reload and charge the full amount', () => {
  const state = newGame();
  const center = build(state, 'extensionCenter', 0, 0);
  game.advanceDays(state, center.completeDay);
  assert.equal(game.editCollege(state, 'science', { research: 130, support: 160, program: 190 }).ok, true);
  assert.equal(game.editVenture(state, 'extension', 250).ok, true);

  const restored = game.readSave(JSON.stringify(state));
  const college = restored.colleges.find(({ id }) => id === 'science');
  assert.deepEqual([college.research, college.support, college.program], [130, 160, 190]);
  assert.equal(game.ventureProjection(restored, 'extension').cost, 250);
  do {
    game.advanceDays(restored, 1);
  } while (game.gameDate(restored.day).day !== 1);
  assert.equal(restored.current.programs, 0);
  assert.equal(restored.current.ventureCosts, 250);

  while (!restored.campaignYear) game.advanceDays(restored, 1);
  assert.ok(game.enrollment(restored, college) > 0);
  assert.equal(restored.current.programs, game.enrollment(restored, college) * 480 / 100);
  restored.cash = 0;
  assert.equal(game.editCollege(restored, 'science', { research: 131 }).ok, false);
  assert.equal(game.editVenture(restored, 'extension', 251).ok, false);
  for (const amount of [-1, 100.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(game.editCollege(restored, 'science', { support: amount }).ok, false);
    assert.equal(game.editVenture(restored, 'extension', amount).ok, false);
  }
  assert.equal(game.editCollege(restored, 'science', { research: 125 }).ok, true);
  assert.equal(game.editVenture(restored, 'extension', 200).ok, true);
});

test('very large student support can run through admissions', () => {
  const state = newGame();
  state.cash = 10 ** 12;
  assert.equal(game.editCollege(state, 'science', { support: 10 ** 10 }).ok, true);
  toOpening(state);
  const science = state.admissions[0].rows.find(({ id }) => id === 'science');
  const baseline = toOpening(newGame()).admissions[0].rows.find(row => row.id === 'science');
  assert.ok(science.applicants > baseline.applicants);
  assert.ok(science.applicants <= Math.ceil(baseline.applicants * 1.3) + 1);
  assert.ok(science.enrolled <= science.quota);
});

test('전년도 합격 평균과 충원율은 단과대별로 적용하고 모집 이력이 없으면 보정하지 않는다', () => {
  const state = newGame();
  const impact = () => state.colleges.map(c => game.studentPreference(state, c).admission);
  assert.deepEqual(impact(), [0, 0, 0]);
  toOpening(state);
  const [first, second, third] = state.admissions[0].rows;
  Object.assign(first, { quota: 100, enrolled: 100, avgScore: 100 });
  Object.assign(second, { quota: 100, enrolled: 10, avgScore: 40 });
  Object.assign(third, { quota: 100, enrolled: 80, avgScore: 85 });
  assert.deepEqual(impact(), [8, -8, 3]);
  assert.equal(game.studentPreference(state).admission, 1);
  first.quota = 0;
  Object.assign(second, { avgScore: null, enrolled: 0 });
  state.admissions[0].rows.pop();
  assert.deepEqual(impact(), [0, -3, 0]);
});

test('저장 복귀 후 직전 모집 결과만 다음 등록 확률에 영향을 준다', () => {
  const high = toOpening(newGame());
  const low = structuredClone(high);
  for (const [s, avgScore] of [[high, 90], [low, 60]]) {
    Object.assign(s.admissions[0].rows[0], { quota: 50, enrolled: 35, avgScore });
  }
  const restored = game.readSave(JSON.stringify(high));
  assert.equal(game.studentPreference(restored, restored.colleges[0]).admission, 3);
  for (const s of [restored, low]) game.advanceDays(s, 365);
  const result = s => s.admissions[1].rows[0];
  assert.ok(result(restored).registrationChance > result(low).registrationChance);
  const before = game.studentPreference(restored);
  restored.admissions[0].rows[0].avgScore = 0;
  assert.deepEqual(game.studentPreference(restored), before);
});

test('tuition changes student preference and next admission registration chances', () => {
  const standard = newGame();
  const cheaper = structuredClone(standard);
  const costlier = structuredClone(standard);
  assert.equal(game.editTuition(cheaper, 37).ok, true);
  assert.equal(game.editTuition(costlier, 77).ok, true);

  for (const [state, effect] of [[cheaper, 10], [standard, 0], [costlier, -10]]) {
    assert.equal(game.studentPreference(state).tuition, effect);
    assert.equal(game.studentPreference(state, state.colleges[0]).tuition, effect);
    toOpening(state);
  }
  for (const [index, row] of standard.admissions[0].rows.entries()) {
    assert.ok(cheaper.admissions[0].rows[index].registrationChance > row.registrationChance);
    assert.ok(costlier.admissions[0].rows[index].registrationChance < row.registrationChance);
  }
});

test('repeated small advances reproduce the same admission and finance outcomes', () => {
  const first = newGame();
  build(first, 'hall', 2, 2);
  const second = game.readSave(JSON.stringify(first));
  game.advanceDays(first, 430);
  for (let i = 0; i < 430; i += 5) game.advanceDays(second, 5);
  assert.deepEqual(first, second);
});

test('admissions never use unfinished facilities or exceed quotas', () => {
  const state = newGame();
  build(state, 'hall', 2, 2);
  game.advanceDays(state, 340);
  build(state, 'engineering', 5, 2);
  assert.equal(game.quotaLimit(state, 'engineering'), 60);
  game.advanceDays(state, 26);
  assert.equal(state.campaignYear, 1);
  assert.equal(state.admissions.length, 1);
  for (const record of state.admissions[0].rows) {
    assert.ok(record.enrolled <= record.quota);
    assert.ok(record.avgScore >= record.minScore);
  }
  game.advanceDays(state, 20);
  assert.equal(state.admissions.length, 1);
});

test('when returning students fill available space, no applicants are offered an unusable seat', () => {
  const state = newGame();
  state.colleges[0].cohorts.push({ count: 120, years: 0, months: 12, career: 0 });
  toOpening(state);
  assert.ok(state.admissions[0].rows.every((row) => row.enrolled === 0 && row.avgScore === null));
});

test('loans provide liquidity without becoming operating revenue', () => {
  const state = newGame();
  const initial = state.cash;
  assert.equal(game.changeLoan(state, 200).ok, true);
  assert.equal(state.cash, initial + 200);
  assert.equal(state.current.revenue, 0);
  assert.equal(game.changeLoan(state, 5000).ok, false);
  game.advanceDays(state, 31);
  assert.ok(state.current.interest > 0);
  assert.equal(game.changeLoan(state, -200).ok, true);
  assert.equal(state.debt, 0);
});

test('treasury strain allows budget cuts and a bounded recovery loan', () => {
  const state = newGame();
  assert.equal(game.editCollege(state, 'science', { research: 5 }).ok, true);
  state.cash = -20;
  assert.equal(game.editCollege(state, 'science', { research: 6 }).ok, false);
  assert.equal(game.editCollege(state, 'science', { research: 1 }).ok, true);
  assert.equal(game.changeLoan(state, 100).ok, true);
  assert.ok(state.cash > 0);
});

test('only supported saves are accepted', () => {
  assert.equal(game.readSave('{'), null);
  assert.equal(game.readSave(JSON.stringify({ version: 99 })), null);
});

function campaign(strategy) {
  const state = newGame();
  build(state, 'hall', 2, 2);
  build(state, 'administration', 9, 2);
  if (strategy === 'research') build(state, 'science', 5, 2);
  if (strategy === 'student') build(state, 'dorm', 5, 2);
  toOpening(state);
  for (const id of colleges) {
    if (strategy === 'research') assert.equal(game.editCollege(state, id, { research: 16, support: 1 }).ok, true);
    if (strategy === 'student') assert.equal(game.editCollege(state, id, { research: 2, support: 12, program: 5 }).ok, true);
  }
  if (strategy !== 'none') build(state, 'hall', 2, 5);
  game.advanceDays(state, 366 * 10);
  return state;
}

test('research and student investment improve different performance measures', () => {
  const research = campaign('research');
  const student = campaign('student');
  const none = campaign('none');
  const last = (state) => state.reports.at(-1);
  assert.ok(last(research).scores.research > last(student).scores.research);
  assert.ok(last(student).scores.employment > last(research).scores.employment);
  assert.ok(game.studentPreference(student).score > game.studentPreference(none).score);
  assert.ok(last(research).score > last(none).score);
  assert.ok(last(student).score > last(none).score);
});

test('the campaign reaches year 100 and can continue, including from legacy year-ten saves', () => {
  const state = newGame();
  build(state, 'hall', 2, 2);
  while (state.reports.length < 10) game.advanceDays(state, 1);
  assert.equal(state.reports.length, 10);
  assert.equal(state.reports[0].scores.employment, 0);
  assert.equal(state.reviewPending, false);
  state.reviewPending = true;
  delete state.campaignReviewed;
  const saved = game.readSave(JSON.stringify(state));
  assert.equal(saved.reviewPending, false);
  game.advanceDays(saved, 366 * 91);
  assert.equal(saved.campaignYear, 100);
  assert.equal(saved.reports.length, 100);
  assert.equal(saved.reviewPending, true);
  const day = saved.day;
  game.advanceDays(saved, 2);
  assert.equal(saved.day, day);
  game.continueCampaign(saved);
  game.advanceDays(saved, 2);
  assert.equal(saved.campaignYear, 101);
  assert.equal(saved.reports.length, 100);
});

test('a strong rank alone does not meet the new campaign criteria', () => {
  const reports = [
    ...Array.from({ length: 7 }, (_, i) => ({ year: 91 + i, rank: i < 6 ? 3 : 5 })),
    { year: 98, rank: 4, balance: 12 }, { year: 99, rank: 4, balance: 9 },
    { year: 100, rank: 2, scores: { education: 92, research: 96, employment: 81 }, balance: 20 },
  ];
  assert.equal(game.campaignAssessment(reports).passed, false);
  reports.at(-1).scores.employment = 91;
  assert.equal(game.campaignAssessment(reports).passed, true);
  reports[0].rank = 4;
  assert.equal(game.campaignAssessment(reports).passed, false);
  reports[0].rank = 3;
  reports.at(-2).balance = 0;
  assert.equal(game.campaignAssessment(reports).passed, false);
});

test('rotation affects placement, occupancy, links and saved orientation', () => {
  const state = game.createGame(colleges, 1, { x: 0, y: 0, rotation: 2 });
  const before = structuredClone(state);
  assert.equal(game.startBuilding(state, 'hall', 10, 3).ok, false);
  assert.equal(game.startBuilding(state, 'hall', 3, 3, 1, 4).ok, false);
  assert.deepEqual(state, before);
  const { building } = game.startBuilding(state, 'hall', 10, 3, 1, 1);
  assert.equal(game.buildingAt(state, 11, 5), building);
  assert.equal(game.assessPlacement(state, 'dorm', 9, 5).ok, false);
  const other = game.startBuilding(state, 'hall', 7, 5).building;
  const restored = game.readSave(JSON.stringify(state));
  assert.equal(game.mainBuilding(restored).rotation, 2);
  assert.equal(game.buildingAt(restored, 11, 5).rotation, 1);
  state.day = other.completeDay;
  assert.equal(game.buildingGroup(state, other.id).length, 2);
  const capacity = game.campusCapacity(state);
  assert.ok(game.demolishBuilding(state, building.id).ok);
  assert.ok(game.campusCapacity(state) < capacity);
  assert.equal(game.buildingGroup(state, other.id).length, 1);
});

test('demolition protects main, releases construction land and removes only matching routes', () => {
  const state = newGame();
  const before = structuredClone(state);
  assert.equal(game.demolishBuilding(state, game.mainBuilding(state).id).ok, false);
  assert.equal(game.demolishBuilding(state, 999).ok, false);
  assert.deepEqual(state, before);
  const { building } = game.startBuilding(state, 'shuttleStop', 3, 3, 1, 3);
  const cash = state.cash;
  state.shuttleRoutes = [{ first: 50, second: building.id }, { first: 51, second: 52 }];
  assert.ok(game.demolishBuilding(state, building.id).ok);
  assert.deepEqual(state.shuttleRoutes, [{ first: 51, second: 52 }]);
  assert.equal(state.cash, cash);
  assert.ok(game.startBuilding(state, 'hall', 3, 3).ok);
});

test('four edges expand without moving buildings, roads or the original plot', () => {
  const state = newGame();
  const main = structuredClone(game.mainBuilding(state));
  const edges = [{ x: -2, y: 0 }, { x: 0, y: -2 }, { x: 12, y: 0 }, { x: 0, y: 8 }];
  assert.equal(game.availableParcels(state).length, 20);
  assert.equal(game.expandCampus(state, [{ x: -2, y: -2 }]).ok, false);
  assert.ok(game.expandCampus(state, edges).ok);
  assert.deepEqual(game.campusGrid(state), { left: -2, top: -2, width: 16, height: 12 });
  assert.ok(game.startBuilding(state, 'dorm', -2, 0).ok);
  assert.ok(game.editPaving(state, game.pavingLine({ x: 0, y: -2 }, { x: 0, y: 0 }), 'walk').ok);
  const loaded = game.readSave(JSON.stringify(state));
  assert.deepEqual(game.mainBuilding(loaded), main);
  assert.equal(game.buildingAt(loaded, -1, 1).type, 'dorm');
  assert.equal(game.pavingForCampus(loaded, 1).length, 3);
  assert.equal(game.ownsCampusCell(loaded, -2, -2), false);
  assert.ok(game.expandCampus(loaded, [{ x: -2, y: -2 }]).ok);
});

test('only completed main levels extend the purchasing boundary, independently on each campus', () => {
  const state = newGame();
  const main = game.mainBuilding(state);
  for (const level of [1, 2, 3, 4, 5]) {
    const reach = 2 + 2 * level;
    assert.equal(game.expansionLimit(state).reach, reach);
    for (const distance of level === 1 ? [2, 4] : [reach]) {
      assert.ok(game.expandCampus(state, [{ x: -distance, y: 0 }, { x: 0, y: -distance },
        { x: 10 + distance, y: 0 }, { x: 0, y: 6 + distance }]).ok);
    }
    if (level < 5) assert.ok(game.startUpgrade(state, main.id).ok);
    const before = structuredClone(state);
    for (const parcel of [{ x: -reach - 2, y: 0 }, { x: 0, y: -reach - 2 },
      { x: 12 + reach, y: 0 }, { x: 0, y: 8 + reach }]) {
      assert.equal(game.expandCampus(state, [parcel]).ok, false);
    }
    assert.deepEqual(state, before);
    if (level < 5) game.advanceDays(state, main.upgrade.completeDay - state.day);
  }
  assert.deepEqual(game.campusGrid(state), { left: -12, top: -12, width: 36, height: 32 });
  assert.ok(game.expandCampus(state, [{ x: -2, y: 0 }], 2).ok);
  assert.equal(game.ownsCampusCell(state, -4, 0, 2), false);
});

test('한 칸 화단의 일괄 건설, 준공 효과, 저장 복귀와 부분 철거', () => {
  const state = newGame();
  const sites = [0, 1, 2].map(x => ({ x, y: 0 }));
  const batch = game.startBatchConstruction(state, 'flowerbed', sites);
  assert.equal(batch.cost, 300);
  assert.equal(game.constructionTier(state).count, 1);
  assert.equal(game.buildingAt(state, 1, 1), undefined);
  const impact = () => game.studentPreference(state).facilities.find(f => f.type === 'flowerbed').points;
  assert.equal(impact(), 0);
  game.advanceDays(state, 15);
  assert.equal(impact(), 1.85);
  const saved = game.readSave(JSON.stringify(state));
  const [first, middle] = batch.buildings;
  assert.equal(game.buildingGroup(saved, first.id).length, 3);
  assert.ok(game.demolishBuilding(saved, middle.id).ok);
  assert.equal(game.buildingGroup(saved, first.id).length, 1);
});

test('숲은 2×2를 차지하고 준공 후 학생 선호도에 반영된다', () => {
  const state = newGame();
  const points = () => game.studentPreference(state).facilities.find(f => f.type === 'forest').points;
  const { building } = game.startBuilding(state, 'forest', 0, 0);
  assert.equal(game.buildingAt(state, 1, 1), building);
  assert.ok(!game.buildingAt(state, 2, 1) && !game.buildingAt(state, 1, 2));
  game.advanceDays(state, building.completeDay - state.day - 1);
  assert.equal(points(), 0);
  game.advanceDays(state, 1);
  assert.equal(points(), 4);
});

test('landscapes merge only at completion and split after demolition of a connecting plot', () => {
  for (const type of ['garden', 'forest', 'lake', 'plaza']) {
    const state = newGame();
    const width = FACILITIES[type].width;
    const plots = [0, width, width + 2].map((x, i) =>
      game.startBuilding(state, type, x, i === 1 ? 1 : 0, 1, i === 1 ? 1 : 0).building);
    const [first, middle, last] = plots;
    middle.completeDay++;
    state.day = first.completeDay;
    assert.equal(game.buildingGroup(state, first.id).length, 1);
    state.day++;
    assert.deepEqual(game.buildingGroup(state, last.id), plots);
    assert.equal(game.groupExteriorQuote(state, last.id, 'glass'), null);
    const restored = game.readSave(JSON.stringify(state));
    assert.equal(game.buildingGroup(restored, first.id).length, 3);
    assert.ok(game.demolishBuilding(restored, middle.id).ok);
    assert.equal(game.buildingGroup(restored, first.id).length, 1);
    assert.equal(game.buildingGroup(restored, last.id).length, 1);
    const corner = { ...first, id: 100, x: width, y: 2 };
    const other = { ...corner, id: 101, y: 0, type: type === 'lake' ? 'garden' : 'lake' };
    assert.equal(game.buildingGroups([first, corner, other], state.day).length, 3);
  }
});

test('batch maintenance charges once and each campus recovers on its own schedule after reload', () => {
  let state = newGame();
  const main = game.mainBuilding(state);
  main.level = 4;
  const hall = game.startBuilding(state, 'hall', 0, 0, 2).building;
  const garden = game.startBuilding(state, 'garden', 4, 0).building;
  state.day = 15 * 365;
  hall.conditionDay = 5 * 365;
  const quote = game.batchMaintenanceQuote(state, [main.id, hall.id]);
  const first = game.nextMaintenance(state, hall);
  const last = game.nextMaintenance(state, main);
  assert.ok(first.duration < last.duration);
  assert.equal(quote.cost, first.cost + last.cost);
  assert.equal(quote.completeDay, state.day + last.duration);
  const cash = state.cash, capital = state.current.capital;
  assert.ok(game.startBatchMaintenance(state, quote).ok);
  assert.equal(game.startBatchMaintenance(state, quote).ok, false);
  assert.equal(state.cash, cash - quote.cost);
  assert.equal(state.current.capital, capital + quote.cost);
  assert.equal(garden.maintenance, undefined);
  assert.equal(hall.maintenance.cost, first.cost);
  state = game.readSave(JSON.stringify(state));
  game.advanceDays(state, first.duration);
  assert.equal(game.facilityCondition(game.buildingAt(state, 0, 0, 2), state.day), 100);
  assert.ok(game.mainBuilding(state).maintenance);
  game.advanceDays(state, quote.completeDay - state.day);
  assert.equal(game.mainBuilding(state).maintenance, undefined);
  assert.equal(game.facilityCondition(game.mainBuilding(state), state.day), 100);
});

test('batch maintenance rejects invalid or stale selections and insufficient cash atomically', () => {
  const state = newGame();
  const main = game.mainBuilding(state);
  const dorm = game.startBuilding(state, 'dorm', 0, 0).building;
  const ids = [main.id, dorm.id];
  assert.equal(game.batchMaintenanceQuote(state, ids), null);
  state.day = 13 * 365;
  assert.equal(game.batchMaintenanceQuote(state, []), null);
  assert.equal(game.batchMaintenanceQuote(state, [main.id, main.id]), null);
  assert.equal(game.batchMaintenanceQuote(state, [main.id, 9999]), null);
  const quote = game.batchMaintenanceQuote(state, ids);
  function reject(order) {
    const before = structuredClone(state);
    assert.equal(game.startBatchMaintenance(state, order).ok, false);
    assert.deepEqual(state, before);
  }
  reject({ ...quote, cost: 0 });
  state.cash = quote.cost - 1;
  reject(quote);
  state.cash = quote.cost;
  dorm.upgrade = { level: 2, startDay: state.day, completeDay: state.day + 1 };
  reject(quote);
  delete dorm.upgrade;
  game.demolishBuilding(state, dorm.id);
  reject(quote);
});

test('batch construction previews without spending, then starts rotated sites together exactly once', () => {
  const state = newGame();
  const sites = [{ x: 0, y: 0 }, { x: 3, y: 0, rotation: 1 }];
  const before = structuredClone(state);
  const quote = game.assessBatchConstruction(state, 'hall', sites);
  assert.deepEqual(state, before);
  assert.equal(quote.cost, 2 * game.constructionCost('hall', state));
  const result = game.startBatchConstruction(state, 'hall', sites);
  assert.deepEqual(result, quote);
  assert.equal(state.cash, before.cash - quote.cost);
  assert.equal(state.current.capital, before.current.capital + quote.cost);
  assert.equal(state.nextBuilding, before.nextBuilding + 2);
  assert.equal(game.buildingAt(state, 4, 2).rotation, 1);
  const restored = game.readSave(JSON.stringify(state));
  const charged = structuredClone(restored);
  assert.equal(game.startBatchConstruction(restored, 'hall', sites).ok, false);
  assert.deepEqual(restored, charged);
  game.advanceDays(restored, FACILITIES.hall.duration);
  assert.equal(game.buildingGroup(restored, result.buildings[0].id).length, 2);
  assert.equal(game.campusCapacity(restored), 1080);
});

test('batch construction never partially spends on overlaps, invalid land or insufficient funds', () => {
  const state = newGame();
  const first = { x: 0, y: 0, rotation: 1 };
  for (const sites of [[], [first, { x: 1, y: 2 }], [first, { x: 11, y: 0 }], [first, { x: 5, y: 0, rotation: 4 }]]) {
    const before = structuredClone(state);
    assert.equal(game.startBatchConstruction(state, 'hall', sites).ok, false);
    assert.deepEqual(state, before);
  }
  state.cash = 2 * game.constructionCost('hall', state) - 1;
  const before = structuredClone(state);
  assert.match(game.startBatchConstruction(state, 'hall', [first, { x: 5, y: 0 }]).message, /공사비/);
  assert.deepEqual(state, before);
});

test('batch hospital wings can attach to earlier sites on the second campus', () => {
  const state = game.createGame(['engineering', 'science', 'medicine'], 9876);
  state.cash = 30000;
  game.mainBuilding(state).level = 4;
  const sites = [{ x: 0, y: 0 }, { x: 3, y: 1 }, { x: 6, y: 0 }];
  const before = structuredClone(state);
  assert.equal(game.startBatchConstruction(state, 'hospital', [sites[0], sites[2]], 2).ok, false);
  assert.deepEqual(state, before);
  const result = game.startBatchConstruction(state, 'hospital', sites, 2);
  assert.ok(result.ok);
  assert.equal(game.campusBuildings(state, 2).length, 3);
  assert.equal(game.campusBuildings(state, 1).length, 1);
});

test('only consecutive first places unlock the world table and later losses keep it available', () => {
  const state = newGame();
  const progress = () => game.worldRankingProgress(state);
  assert.deepEqual(progress(), { streak: 0, unlockedYear: null });
  for (const [year, rank] of [[1, 1], [2, 1], [3, 2], [4, 1], [6, 1], [7, 1]]) {
    state.reports.push({ year, rank });
    assert.deepEqual(game.worldRankingRows(state), []);
  }
  assert.deepEqual(progress(), { streak: 2, unlockedYear: null });
  state.reports.push({ year: 8, rank: 1 }, { year: 9, rank: 2 });
  assert.deepEqual(progress(), { streak: 0, unlockedYear: 8 });
});

test('the third annual title unlocks world standings immediately and once across saves', () => {
  const state = game.createGame(['engineering', 'science', 'business'], 9876, { x: 10, y: 6 }, 'easy');
  state.cash = 100000;
  game.mainBuilding(state).level = 5;
  for (const x of [0, 2, 4, 6, 8]) game.startBuilding(state, 'engineering', x, 0).building.level = 5;
  state.campaignYear = 7;
  while (game.gameDate(state.day + 2).year !== 2035 || game.gameDate(state.day + 2).month !== 3) state.day++;
  state.reports = [5, 6].map(year => ({ year, score: 99, scores: { education: 99, research: 99, employment: 99 },
    publications: 150, graduates: 100, colleges: [] }));
  state.colleges[0].annualPublications = 180;
  state.colleges[0].cohorts.push({ count: 100, years: 3, months: 1, components: { study: 60 } });
  const live = game.readSave(JSON.stringify(state));
  assert.deepEqual(game.worldRankingProgress(live), { streak: 2, unlockedYear: null });
  game.advanceDays(live, 1);
  assert.equal(game.currentRank(live), 1);
  assert.equal(game.worldRankingProgress(live).unlockedYear, 7);
  assert.equal(live.news[0].title, '세계 대학평가 해금');
  const before = structuredClone(live);
  const rows = game.worldRankingRows(live);
  assert.equal(rows.length, 100);
  assert.equal(new Set(rows.map(row => row.id)).size, 100);
  assert.ok(rows.every((row, i) => row.change === null && row.rank === i + 1 && (!i || row.score <= rows[i - 1].score)));
  const debut = rows.find(row => row.id === 'player');
  assert.equal(debut.domesticScore, live.reports.at(-1).score);
  assert.ok(debut.rank >= 28 && debut.rank <= 33);
  assert.equal(debut.reputation, 8);
  assert.deepEqual(live, before);
  const restored = game.readSave(JSON.stringify(live));
  assert.deepEqual(game.worldRankingRows(restored), rows);
  game.advanceDays(restored, 366);
  assert.ok(game.currentRank(restored) > 1);
  const player = game.worldRankingRows(restored).find(row => row.id === 'player');
  assert.equal(player.change, rows.find(row => row.id === 'player').rank - player.rank);
  assert.equal(restored.news.filter(entry => entry.title === '세계 대학평가 해금').length, 1);
  assert.equal(game.worldRankingProgress(game.readSave(JSON.stringify(restored))).unlockedYear, 7);
});

test('annual research assessment requires more sustained output for a perfect score', () => {
  assert.equal(game.researchScore(0), 12);
  assert.equal(game.researchScore(107), 71);
  assert.equal(game.researchScore(159), 99);
  assert.equal(game.researchScore(160), 100);
});

test('world debut is near 30th across seasons and strong domestic results can reach first', () => {
  for (const score of [93, 96, 99.67]) {
    for (let year = 3; year <= 100; year++) {
      const state = newGame();
      state.reports = [year - 2, year - 1, year].map(year =>
        ({ year, rank: 1, rankings: [{ rank: 1, score, id: 'player' }] }));
      const player = game.worldRankingRows(state).find(r => r.id === 'player');
      assert.ok(player.rank >= 28 && player.rank <= 35, [year, score, player.rank].join('/'));
    }
  }
  const state = newGame();
  const addYear = (year, rank) => state.reports.push({ year, rank, rankings: [1, 2, 3, 4].map(place =>
    ({ rank: place, id: place === rank ? 'player' : 'rival-' + place, score: 99.67 - (place - 1) })) });
  const player = () => game.worldRankingRows(state).find(entry => entry.id === 'player');
  for (let year = 1; year <= 16; year++) addYear(year, 1);
  assert.equal(player().reputation, 20);
  assert.equal(player().rank, 1);
  addYear(17, 2);
  addYear(18, 3);
  addYear(19, 4);
  assert.equal(player().reputation, 19.25);
  for (let year = 20; year <= 31; year++) addYear(year, 4);
  assert.equal(player().reputation, 8);
});
