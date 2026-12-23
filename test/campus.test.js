import test from 'node:test';
import assert from 'node:assert/strict';
import { landscapePlan } from '../src/landscape.js';
import { crossingStripes, walkwayPlan } from '../src/walkway.js';

test('보행로는 연결부에 경계석을 두지 않고 모퉁이와 넓은 길을 구분한다', () => {
  const paths = [[-1, 0], [0, 0], [0, 1]].map(([x, y]) => ({ x, y, walk: true }));
  const covered = (pieces, x, y) => pieces.some(p => p.height === .023 &&
    x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h);
  const corner = walkwayPlan(paths);
  for (const d of [-.001, .001]) {
    assert.ok(covered(corner, d, .5));
    assert.ok(covered(corner, .5, 1 + d));
  }
  assert.ok(!covered(corner, .05, .95));
  const wide = walkwayPlan([...paths, { x: -1, y: 1, walk: true }]);
  assert.ok(covered(wide, .05, .95));
  assert.deepEqual(walkwayPlan(paths), corner);
});

test('차도와 겹친 보행로는 석재 대신 보행 방향에 맞는 횡단보도를 표시한다', () => {
  assert.deepEqual(walkwayPlan([{ x: 0, y: 0, road: true, walk: true }]), []);
  const stripes = crossingStripes(0, 0, new Map([['0,1', { road: true }]]));
  assert.equal(stripes.length, 5);
  assert.deepEqual(crossingStripes(0, 0, new Map([['1,0', { road: true }]])), stripes.map(([x, y, w, h]) => [y, x, h, w]));
  const crossing = { road: true, walk: true };
  const tiles = new Map([['0,0', crossing], ['1,0', crossing]]);
  const [x, y, w, h] = crossingStripes(0, 0, tiles)[0];
  assert.ok(w > h);
  assert.equal(x + w, 1);
  assert.deepEqual(crossingStripes(1, 0, tiles)[0], [1, y, w, h]);
});
import * as campus from '../src/campus.js';
const { makeCampus, zoomPan } = campus;
import { EXTERIORS } from '../src/catalog.js';
import { advanceDays, changeExterior, createGame, mainBuilding, readSave, startBuilding, startUpgrade } from '../src/game.js';

test('campus lighting visits daylight and night within one game day', () => {
  const lighting = campus.campusNightLevel;
  assert.equal(lighting?.(0, true), 0);
  assert.equal(lighting(.4, true), 0);
  assert.equal(lighting(.5, true), .5);
  assert.equal(lighting(.6, true), 1);
  assert.equal(lighting(.7, false), 0);
  assert.equal(lighting(.8, true), 1);
  assert.equal(lighting(.9, true), .5);
  assert.equal(lighting(1, true), 0);
});

test('sunset builds before nightfall and fades without tinting sunrise', () => {
  const sunset = campus.campusSunsetLevel;
  assert.equal(sunset?.(.43, true), 1);
  assert.equal(sunset(.27, true), 0);
  assert.ok(sunset(.35, true) > 0 && sunset(.35, true) < 1);
  assert.ok(sunset(.56, true) > 0 && sunset(.56, true) < 1);
  assert.equal(sunset(.66, true), 0);
  assert.equal(sunset(.9, true), 0);
  assert.equal(sunset(.43, false), 0);
});

test('pointer-centered zoom and middle-drag offsets preserve map hit testing', () => {
  const noop = () => {};
  const context = new Proxy({}, { get: (_, key) => key === 'createLinearGradient' ? () => ({ addColorStop: noop }) : noop });
  const canvas = { getContext: () => context, getBoundingClientRect: () => ({ width: 1000, height: 600, left: 11, top: 10 }) };
  globalThis.window = { devicePixelRatio: 1 };
  const map = makeCampus(canvas);
  map.draw(null);
  const point = { x: 535, y: 322 };
  const tile = map.cell(point.x, point.y);
  const pan = zoomPan({ x: 0, y: 0 }, { x: point.x - 511, y: point.y - 310 }, 1.8);
  map.draw(null, { zoom: 1.8, pan });
  assert.deepEqual(map.cell(point.x, point.y), tile);
  map.draw(null, { zoom: 1.8, pan: { x: pan.x + 80, y: pan.y - 30 } });
  assert.deepEqual(map.cell(point.x + 80, point.y - 30), tile);
});

function recordCampus() {
  const rect = { width: 1000, height: 600, left: 11, top: 10 };
  const faces = [];
  let path = [], offsetX, offsetY, scale;
  const noop = () => {};
  const context = new Proxy({
    createLinearGradient: () => ({ addColorStop: noop }),
    translate: (x, y) => { offsetX = x; offsetY = y; },
    scale: (x) => { scale = x; },
    beginPath: () => { path = []; },
    moveTo: (x, y) => { path.push({ x: offsetX + x * scale, y: offsetY + y * scale }); },
    lineTo: (x, y) => { path.push({ x: offsetX + x * scale, y: offsetY + y * scale }); },
    ellipse: (x, y) => { path.push({ x: offsetX + x * scale, y: offsetY + y * scale }); },
    fill() { if (path.length) faces.push({ color: this.fillStyle, points: path }); },
  }, { get: (target, key) => target[key] ?? noop });
  const map = makeCampus({ getContext: () => context, getBoundingClientRect: () => rect });
  globalThis.window = { devicePixelRatio: 1 };
  return { map, rect, faces };
}

function centroid(points) {
  return points.reduce((center, point) => ({
    x: center.x + point.x / points.length, y: center.y + point.y / points.length,
  }), { x: 0, y: 0 });
}

test('exteriors have distinct geometry on both footprints and rendered roofs and walls select the building', () => {
  const { map, rect, faces } = recordCampus();
  for (const type of ['administration', 'hall']) {
    const silhouettes = new Set();
    const building = { id: 1, type, x: 4, y: 2, completeDay: 0 };
    const state = { day: 0, buildings: [building] };
    for (const [exterior, spec] of Object.entries(EXTERIORS)) {
      building.exterior = exterior;
      faces.length = 0;
      map.draw(state, { zoom: 1.6, pan: { x: 43, y: -28 } });
      const roofs = faces.filter(({ color }) => spec.roof.includes(color));
      const walls = faces.filter(({ color }) => spec.walls.slice(0, 2).includes(color));
      assert.ok(roofs.length && walls.length, exterior);
      silhouettes.add(JSON.stringify([...roofs, ...walls].map(({ points }) => points)));
      for (const surface of [roofs.at(-1), walls[0]]) {
        const point = centroid(surface.points);
        assert.equal(map.structureAt(state, rect.left + point.x, rect.top + point.y), building, exterior);
      }
      const topOfRoof = Math.min(...roofs.flatMap(({ points }) => points.map(({ y }) => y)));
      const marker = map.marker(building, state.day);
      assert.ok(marker.y < topOfRoof, exterior);
      assert.equal(map.structureAt(state, rect.left + marker.x, rect.top + marker.y), undefined, exterior);
    }
    assert.equal(silhouettes.size, 4);
  }
});

test('upgrading raises the roof and saved exteriors redraw the same building shape', () => {
  const { map, faces } = recordCampus();
  const state = createGame(['engineering', 'science', 'business'], 42);
  const { building } = startBuilding(state, 'hall', 4, 2);
  advanceDays(state, building.completeDay);
  assert.equal(changeExterior(state, building.id, 'stone').ok, true);
  map.draw(state);
  const originalMarker = map.marker(building, state.day);
  faces.length = 0;
  building.level = 3;
  map.draw(state);
  assert.ok(map.marker(building, state.day).y < originalMarker.y);
  const original = faces.splice(0);
  map.draw(readSave(JSON.stringify(state)));
  assert.deepEqual(faces, original);
});

test('matching facilities get stable individual facades without using the game RNG', () => {
  const { map, faces } = recordCampus();
  const state = createGame(['engineering', 'science', 'business'], 42);
  const { building } = startBuilding(state, 'library', 4, 2);
  advanceDays(state, building.completeDay);
  const originalRng = state.rng;
  const rendered = (record, options) => {
    faces.length = 0;
    map.draw(record, options);
    return faces.slice();
  };
  const original = rendered(state);
  assert.ok(!original.some(({ color }) => color === '#c1c4bb8a'));
  assert.ok(rendered(state, { zoom: 1.6 }).some(({ color }) => color === '#c1c4bb8a'));
  const sameSite = { ...state, buildings: state.buildings.map((item) => item === building ? { ...item, id: item.id + 1 } : item) };
  assert.notDeepEqual(rendered(sameSite), original);
  assert.notDeepEqual(rendered(state, { night: 1 }), original);
  assert.equal(state.rng, originalRng);
  assert.deepEqual(rendered(readSave(JSON.stringify(state))), original);
  assert.equal(changeExterior(state, building.id, 'glass').ok, true);
  assert.equal(changeExterior(state, building.id, 'concrete').ok, true);
  assert.deepEqual(rendered(state), original);
});

test('glass keeps a single full-height footprint and grows only after a level completes', () => {
  const { map, faces } = recordCampus();
  const building = { id: 1, type: 'administration', exterior: 'glass', x: 4, y: 3, level: 1, completeDay: 0 };
  const state = { day: 0, buildings: [building] };
  const glassRoofs = () => faces.filter(({ color }) => EXTERIORS.glass.roof.includes(color));
  map.draw(state);
  assert.equal(glassRoofs().length, 1);
  const original = glassRoofs()[0].points;
  building.upgrade = { level: 2, completeDay: 1 };
  faces.length = 0;
  map.draw(state);
  assert.deepEqual(glassRoofs()[0].points, original);
  delete building.upgrade;
  building.level = 2;
  state.day = 1;
  faces.length = 0;
  map.draw(state);
  const raised = glassRoofs()[0].points;
  const shift = raised[0].y - original[0].y;
  assert.ok(shift < 0);
  for (const [index, point] of raised.entries()) {
    assert.equal(point.x, original[index].x);
    assert.ok(Math.abs(point.y - original[index].y - shift) < 1e-6);
  }
});

test('화단은 한 칸 안에 피고 연결된 변의 테두리만 사라진다', () => {
  const plots = [[0, 0], [1, 0], [1, 1]].map(([x, y], id) => ({ x, y, id, type: 'flowerbed', level: id + 1 }));
  const { surfaces, features } = landscapePlan(plots);
  assert.equal(surfaces.filter(p => p.kind === 'rim').length, 8);
  for (const plot of plots) {
    const plants = features.filter(f => f.owner === plot);
    const trees = plants.filter(f => f.kind === 'tree');
    const flowers = plants.filter(f => f.kind === 'bloom');
    assert.equal(trees.length, 1);
    assert.equal(flowers.length, 4 + plot.level);
    assert.ok(flowers.every(f => f.scale <= .5 && f.y > trees[0].y));
  }
  for (const { x, y, owner } of features) {
    assert.equal(Math.floor(x), owner.x);
    assert.equal(Math.floor(y), owner.y);
  }
});

test('every landscape level changes its geometry only when the upgrade completes', () => {
  const { map, faces } = recordCampus();
  const draw = (state) => {
    faces.length = 0;
    map.draw(state);
    // Tree crowns and shadows are recorded as single ellipse centers.
    const hasPlants = state.buildings.some(b => ['forest', 'flowerbed'].includes(b.type));
    return faces.filter(({ points }) => points.length >= 3 || hasPlants);
  };
  for (const type of ['lake', 'garden', 'forest', 'flowerbed', 'plaza']) {
    const state = createGame(['engineering', 'science', 'business'], 42);
    mainBuilding(state).level = 5;
    const { building } = startBuilding(state, type, 4, 2);
    assert.ok(building, type);
    advanceDays(state, building.completeDay);
    let previous = draw(state);
    for (let level = 2; level <= 5; level++) {
      assert.equal(startUpgrade(state, building.id).ok, true);
      advanceDays(state, building.upgrade.completeDay - state.day - 1);
      assert.deepEqual(draw(state), previous, `${type} under construction at level ${level}`);
      advanceDays(state, 1);
      const improved = draw(state);
      assert.notDeepEqual(improved, previous, `${type} at level ${level}`);
      assert.deepEqual(draw(readSave(JSON.stringify(state))), improved);
      previous = improved;
    }
  }
});

test('different levels keep a footbridge until both roofs match', () => {
  const { map, faces } = recordCampus();
  const first = { id: 1, type: 'administration', x: 3, y: 2, exterior: 'glass', completeDay: 0 };
  const second = { ...first, id: 2, x: 5, level: 2 };
  const state = { day: 0, buildings: [first, second] };
  const roofs = () => faces.filter(f => f.color === EXTERIORS.glass.roof[0]).length;
  const bridge = () => faces.some(f => f.color === '#405a6a');
  map.draw(state);
  assert.equal(roofs(), 2);
  assert.ok(bridge());
  faces.length = 0;
  first.level = 2;
  map.draw(state);
  assert.equal(roofs(), 1);
  assert.ok(!bridge());
});

test('a staggered mixed group has one material, leaves its empty corner open, and shares hit testing', () => {
  const { map, rect, faces } = recordCampus();
  const first = { id: 1, type: 'administration', x: 3, y: 2, exterior: 'glass', completeDay: 0 };
  const second = { ...first, id: 2, x: 5 };
  const third = { ...first, id: 3, y: 4, exterior: 'stone', completeDay: 1 };
  const state = { day: 0, buildings: [first, second, third] };
  map.draw(state);
  const glassRoofs = () => faces.filter(({ color }) => color === EXTERIORS.glass.roof[0]);
  assert.equal(glassRoofs().length, 1);
  faces.length = 0;
  state.day = 1;
  map.draw(state);
  assert.equal(faces.filter(({ color }) => EXTERIORS.stone.roof.includes(color)).length, 0);
  const roofs = glassRoofs();
  assert.ok(roofs.length >= 2);
  const scale = (map.parcelCenter({ x: 1, y: 0 }, 0).x - map.parcelCenter({ x: 0, y: 0 }, 0).x) / 36;
  const area = roofs.reduce((total, { points }) => total + Math.abs(points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.x * next.y - point.y * next.x;
  }, 0)) / (2 * 36 * 37 * scale ** 2), 0);
  assert.ok(area > 9 && area <= 12);
  for (const roof of roofs) {
    const { x, y } = centroid(roof.points);
    assert.equal(map.structureAt(state, rect.left + x, rect.top + y), first);
  }
});


test('students behind a building are painted before its walls and students in front after them', () => {
  const { map, faces } = recordCampus();
  const building = { id: 1, type: 'administration', x: 4, y: 3, completeDay: 0 };
  map.draw({ day: 0, buildings: [building] }, { walkers: [
    { id: 0, x: 3.5, y: 2.5, direction: 1, stride: 0 },
    { id: 1, x: 5.5, y: 5.5, direction: -1, stride: 0 },
  ] });
  const wall = faces.findIndex(({ color }) => color === EXTERIORS.concrete.walls[0]);
  const blue = faces.findIndex(({ color }) => color === '#275774');
  const red = faces.findIndex(({ color }) => color === '#9b423e');
  assert.ok(blue >= 0 && blue < wall);
  assert.ok(red > wall);
});

test('joined landscapes share a continuous surface, perimeter and selection on both plots', () => {
  const { map, rect } = recordCampus();
  for (const type of ['lake', 'garden', 'forest', 'plaza']) {
    const width = ['garden', 'forest'].includes(type) ? 2 : 3;
    const first = { id: 1, type, x: 1, y: 2, completeDay: 0 };
    const second = { ...first, id: 2, x: 1 + width };
    const state = { day: 1, buildings: [first, second] };
    const { edges, surfaces, features } = landscapePlan(state.buildings);
    assert.equal(edges.length, 4 * width + 4);
    assert.ok(!edges.some(edge => edge.dx && edge.x === second.x));
    const material = { garden: 'path', forest: 'grass', lake: 'water', plaza: 'stone' }[type];
    if (type === 'forest') assert.equal(features.filter(f => f.kind === 'tree').length, 24);
    for (const offset of [-.01, .01]) {
      assert.ok(surfaces.some(s => s.kind === material && Math.abs(s.x - second.x - offset) < s.w / 2 &&
        Math.abs(s.y - 2.5) < s.h / 2));
    }
    if (type === 'plaza') assert.equal(features.filter(f => f.kind === 'fountain').length, 1);
    map.draw(state);
    for (const member of state.buildings) {
      const point = map.parcelCenter(member, 2);
      assert.equal(map.structureAt(state, point.x + rect.left, point.y + rect.top)?.type, type);
    }
  }
});
