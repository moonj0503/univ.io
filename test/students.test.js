import test from 'node:test';
import assert from 'node:assert/strict';
import * as campus from '../src/campus.js';
const { campusWalks, studentDistribution, studentPositions } = campus;

const grid = { width: 8, height: 5 };
const owns = (x, y) => !(x === 3 && y < 4);
const main = { id: 1, type: 'main', x: 0, y: 0, completeDay: 0 };
const hall = { id: 2, type: 'hall', x: 5, y: 0, completeDay: 10 };
const lake = { id: 3, type: 'lake', x: 4, y: 2, completeDay: 0 };

test('an intercampus shuttle stops on both maps and is off-map between them', () => {
  const stop = { id: 9, type: 'shuttleStop', x: 0, y: 0 };
  const first = campus.shuttleLeg?.([{ x: 0, y: 1, road: true }, { x: 1, y: 1, road: true }], stop);
  const second = campus.shuttleLeg?.([{ x: 0, y: 1, road: true }, { x: 0, y: 2, road: true }], stop);
  assert.equal(first?.points?.length, 2);
  assert.deepEqual(first.points[0], { x: .5, y: 1.26 });
  const route = { first, second };
  assert.equal(campus.intercampusShuttlePosition(route, 1, 900).parked, true);
  assert.equal(campus.intercampusShuttlePosition(route, 2, 900), null);
  assert.equal(campus.intercampusShuttlePosition(route, 1, 3300), null);
  assert.equal(campus.intercampusShuttlePosition(route, 2, 3300), null);
  assert.equal(campus.intercampusShuttlePosition(route, 2, 6350).parked, true);
  assert.equal(campus.intercampusShuttlePosition(route, 1, 6350), null);
  assert.equal(campus.shuttleLeg([{ x: 0, y: 1, walk: true }], stop), null);
});

test('students take a paved detour and cross a road only at an intersection with a footpath', () => {
  const buildings = [main, { ...hall, y: 0 }];
  const paved = [{ x: 1, y: 2 }, { x: 1, y: 3 }, { x: 2, y: 3 }, { x: 3, y: 3 },
    { x: 4, y: 3 }, { x: 5, y: 3 }, { x: 6, y: 3 }, { x: 6, y: 2 }].map((p) => ({ ...p, walk: true }));
  const barrier = [0, 1, 2, 4].map((y) => ({ x: 3, y, road: true }));
  paved[3].road = true;
  const walks = campusWalks(grid, () => true, buildings, 10, [...paved, ...barrier]);
  assert.ok(walks.every((route) => route.some(({ x, y }) => x === 3 && y === 3)));
  paved[3].walk = false;
  const separated = campusWalks(grid, () => true, buildings, 10, [...paved, ...barrier]);
  assert.ok(separated.every((route) => route.every(({ x }) => x !== 3)));
});

test('vehicle routes stay on connected streets and enter only finished lots with a connected driveway', () => {
  const lot = { id: 4, type: 'parking', x: 0, y: 0, completeDay: 20 };
  const road = [1, 2, 3].map((x) => ({ x, y: 2, road: true }));
  assert.equal(campus.vehicleRoutes?.(road, [lot], 19)?.[0]?.parking, null);
  assert.equal(campus.vehicleRoutes(road.slice(1), [lot], 20)[0].parking, null);
  const routes = campus.vehicleRoutes(road, [lot], 20);
  assert.equal(routes[0].parking.id, lot.id);
  assert.ok(routes[0].points.every((point) => road.some((cell) => cell.x === point.x && cell.y === point.y)));
  const parked = campus.vehiclePositions(routes, 0)[0];
  assert.equal(parked.parked, true);
  assert.deepEqual(campus.vehiclePositions(routes, 1000)[0], parked);
  assert.equal(campus.vehiclePositions(routes, 2500)[0].parked, false);
  assert.deepEqual(campus.vehicleRoutes(road.slice(0, 1), [], 20), []);
});

test('walks connect completed facilities by owned open cells without crossing water or construction', () => {
  const buildings = [main, hall, lake];
  const walks = campusWalks(grid, owns, buildings, 10);
  assert.equal(walks.length, 2);
  for (const walk of walks) {
    assert.deepEqual([walk[0], walk.at(-1)], walk[0].x < 3
      ? [{ x: 1, y: 2 }, { x: 7, y: 2 }] : [{ x: 7, y: 2 }, { x: 1, y: 2 }]);
    assert.ok(walk.some(({ x, y }) => x === 3 && y === 4));
    for (const [index, cell] of walk.entries()) {
      assert.ok(owns(cell.x, cell.y));
      assert.equal(cell.x >= 4 && cell.x < 7 && cell.y >= 2 && cell.y < 4, false);
      if (index) assert.equal(Math.abs(cell.x - walk[index - 1].x) + Math.abs(cell.y - walk[index - 1].y), 1);
    }
  }
  const beforeOpening = campusWalks(grid, owns, buildings, 0);
  assert.equal(beforeOpening.length, 1);
  assert.ok(beforeOpening[0].every(({ x, y }) => x < 5 || y >= 2));
});

test('one isolated destination gets a short walk, and a fully blocked entrance has no students', () => {
  const open = campusWalks(grid, (x, y) => x < 3 && y < 4, [main], 0);
  assert.equal(open.length, 1);
  assert.ok(open[0].length > 1 && open[0].length <= 5);
  assert.deepEqual(campusWalks(grid, (x, y) => x < 2 && y < 2, [main], 0), []);
});

test('enrollment determines the total crowd and empty campuses receive no students', () => {
  assert.deepEqual(studentDistribution(0, [4, 4]), [0, 0]);
  assert.deepEqual(studentDistribution(26, [4, 0]), [2, 0]);
  assert.deepEqual(studentDistribution(100, [1, 3]), [1, 3]);
  assert.deepEqual(studentDistribution(5000, [2, 1]), [16, 8]);
  assert.deepEqual(studentDistribution(100, [0, 0]), [0, 0]);
});

test('a student advances continuously and reverses at the destination using elapsed animation time', () => {
  const route = [[{ x: 1, y: 2 }, { x: 2, y: 2 }]];
  const start = studentPositions(route, 1, 0)[0];
  const later = studentPositions(route, 1, 500)[0];
  const back = studentPositions(route, 1, 1600)[0];
  assert.equal(start.y, 2.5);
  assert.ok(later.x > start.x && later.x < 2.5);
  assert.ok(back.x < 2.5 && back.direction < 0);
  assert.deepEqual(studentPositions(route, 1, 500)[0], later);
});
