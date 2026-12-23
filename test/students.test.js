import test from 'node:test';
import assert from 'node:assert/strict';
import * as campus from '../src/campus.js';
import { landscapePlan } from '../src/landscape.js';
const { campusWalks, studentDistribution, studentPositions } = campus;

const grid = { width: 8, height: 5 };
const owns = (x, y) => !(x === 3 && y < 4);
const main = { id: 1, type: 'main', x: 0, y: 0, completeDay: 0 };
const hall = { id: 2, type: 'hall', x: 5, y: 0, completeDay: 10 };
const lake = { id: 3, type: 'lake', x: 4, y: 2, completeDay: 0 };

test('준공된 조경에서만 산책하며 연결된 호수의 수면을 가로지르지 않는다', () => {
  for (const type of ['lake', 'garden', 'plaza', 'forest']) {
    const first = { ...lake, type, completeDay: 5 };
    const group = [first, { ...first, id: 4, x: first.x + (['lake', 'plaza'].includes(type) ? 3 : 2), y: 3 }];
    assert.deepEqual(campus.landscapeWalks(group, 4), []);
    const paths = campus.landscapeWalks(group, 5);
    assert.equal(paths.length, 1);
    const { surfaces } = landscapePlan(group);
    const water = surfaces.filter(p => p.kind === 'water');
    const ground = surfaces.filter(p => ['grass', 'stone'].includes(p.kind));
    const positions = new Set();
    for (let t = 0; t < 44000; t += 100) {
      const [p] = campus.studentPositions(paths, 1, t);
      const contains = s => Math.abs(s.x - p.x) <= s.w / 2 && Math.abs(s.y - p.y) <= s.h / 2;
      assert.ok(ground.some(contains));
      assert.ok(!water.some(contains));
      positions.add(Math.floor(p.x));
    }
    assert.ok(positions.size >= 4);
  }
});

test('정원 중앙을 지나고 분수가 생기면 안쪽 산책로를 따라 돌아간다', () => {
  for (const type of ['garden', 'plaza']) for (const rotation of [0, 1, 2, 3]) {
    for (const level of [1, 3, 5]) {
      const b = { ...lake, type, rotation, level };
      const paths = campus.landscapeWalks([b], 5);
      const cx = b.x + (type === 'plaza' && !(rotation % 2) ? 1.5 : 1);
      const cy = b.y + (type === 'plaza' && rotation % 2 ? 1.5 : 1);
      let nearest = Infinity;
      for (let t = 0; t < 20000; t += 30) {
        const [p] = campus.studentPositions(paths, 1, t);
        nearest = Math.min(nearest, Math.hypot(p.x - cx, p.y - cy));
      }
      if (type === 'garden' && level === 1) assert.ok(nearest < .02);
      else assert.ok(nearest > .44 && nearest < .55);
    }
  }
});

test('엇갈린 정원과 광장의 좁은 연결부를 통과한다', () => {
  for (const type of ['garden', 'plaza']) for (const level of [1, 3, 5]) {
    const width = type === 'garden' ? 2 : 3;
    const first = { ...lake, type, level };
    const second = { ...first, id: 4, x: first.x + width, y: first.y + 1 };
    const [path] = campus.landscapeWalks([first, second], 5);
    assert.ok(path.segments.some(s => s.a.x < second.x));
    assert.ok(path.segments.some(s => s.a.x > second.x));
    assert.ok(path.segments.some(s => s.a.x === second.x && s.a.y === second.y + .5));
  }
});

test('캠퍼스 경계에서 퇴장하고 빈 시간 후 다른 차종이 반대 차선으로 진입한다', () => {
  const paving = [-2,-1,0,1].map(x => ({ x, y: 0, road: true }));
  const routes = campus.vehicleRoutes(paving, [], 0, (x,y) => x >= -2 && x < 2 && y >= 0 && y < 5);
  const at = ms => campus.vehiclePositions(routes, ms)[0];
  assert.equal(at(0).dx, -1);
  assert.ok(at(3399).x < -1.99);
  assert.equal(at(3500), undefined);
  assert.equal(at(4601).dx, 1);
  assert.notEqual(at(0).y, at(4601).y);
  assert.notEqual(at(0).color, at(4601).color);
  assert.equal(new Set(Array.from({ length: 6 }, (_, i) => at(4600 * i + 100).kind)).size, 6);
  const expanded = campus.vehicleRoutes(paving, [], 0, () => true);
  assert.ok(campus.vehiclePositions(expanded, 3500).length);
});

test('한쪽만 외곽인 길은 내부에서 돌아와 출구에서 사라진다', () => {
  const paving = [0,1,2,3].map(y => ({ x: 1, y, road: true }));
  const routes = campus.vehicleRoutes(paving, [], 0, (x,y) => y >= 0);
  const at = ms => campus.vehiclePositions(routes, ms)[0];
  assert.ok(at(500).dy > 0 && at(5000).dy < 0);
  assert.equal(at(6800), undefined);
  assert.notEqual(at(0).kind, at(7900).kind);
});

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
  assert.ok(walks.every(({ cells }) => cells.some(({ x, y }) => x === 3 && y === 3)));
  paved[3].walk = false;
  const separated = campusWalks(grid, () => true, buildings, 10, [...paved, ...barrier]);
  assert.ok(separated.every(({ cells }) => cells.every(({ x }) => x !== 3)));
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
  for (const { cells: walk } of walks) {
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
  assert.ok(beforeOpening[0].cells.every(({ x, y }) => x < 5 || y >= 2));
});

test('one isolated destination gets a short walk, and a fully blocked entrance has no students', () => {
  const open = campusWalks(grid, (x, y) => x < 3 && y < 4, [main], 0);
  assert.equal(open.length, 1);
  assert.ok(open[0].cells.length > 1 && open[0].cells.length <= 5);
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
  const route = [{ length: 1, segments: [{ a: { x: 1.5, y: 2.5 }, b: { x: 2.5, y: 2.5 }, size: 1, start: 0 }] }];
  const start = studentPositions(route, 1, 0)[0];
  const later = studentPositions(route, 1, 500)[0];
  const back = studentPositions(route, 1, 1600)[0];
  assert.equal(start.y, 2.5);
  assert.ok(later.x > start.x && later.x < 2.5);
  assert.ok(back.x < 2.5 && back.direction < 0);
  assert.deepEqual(studentPositions(route, 1, 500)[0], later);
});

test('students fade before the facade, stay hidden inside and leave through the same door', () => {
  const [route] = campusWalks(grid, () => true, [main, hall], 10);
  const at = ms => studentPositions([route], 1, ms)[0];
  const last = route.segments.at(-1);
  const arrival = (last.start - route.segments[2].start) / .0008;
  const inside = arrival + last.size / .0008;
  const facade = arrival - route.endDoor.recess / .0008;
  const entering = at(facade - 100);
  assert.equal(entering.x, 6.5);
  assert.ok(entering.y > route.endDoor.y);
  assert.ok(entering.opacity > 0 && entering.opacity < 1);
  assert.equal(at(facade - 200).opacity, 1);
  assert.equal(at(facade), undefined);
  assert.equal(at(arrival), undefined);
  assert.equal(at(inside + 800), undefined);
  const leaving = at(inside + 1600 + (inside - facade) + 100);
  assert.equal(leaving.x, entering.x);
  assert.ok(Math.abs(leaving.y - entering.y) < 1e-6);
  assert.equal(leaving.direction, -entering.direction);
});

test('linked halls share a door and a blocked front can be reached from the side', () => {
  const halls = [hall, { ...hall, id: 4, x: 2 }];
  const [route] = campusWalks(grid, () => true, halls, 10);
  assert.equal(route.startDoor.x, 5);
  assert.equal(route.endDoor, undefined);
  const [edge] = campusWalks(grid, () => true, [{ ...main, y: 3 }], 0);
  assert.ok(edge.startDoor.y < 5);
  assert.ok(edge.segments.every(({ a, b }) => a.y <= 5 && b.y <= 5));
  assert.ok(edge.cells.every(({ x, y }) => x >= 2 || y < 3));
  const [brick] = campusWalks(grid, () => true, [{ ...main, exterior: 'brick' }], 0);
  assert.equal(brick.startDoor.recess, 0);
  assert.notEqual(brick.startDoor.x, 1);
});

test('cars use opposite lanes and follow the tangent around bends and both ends', () => {
  const points = [[0,0],[1,0],[2,0],[2,1],[2,2]].map(([x,y]) => ({x,y,road:true}));
  const routes = campus.vehicleRoutes(points, [], 0);
  const directions = new Set();
  const lanes = new Map();
  let previous;
  for (let ms = 0; ms < 18000; ms += 10) {
    const car = campus.vehiclePositions(routes, ms)[0];
    assert.ok(points.some(({x,y}) => x === Math.floor(car.x) && y === Math.floor(car.y)));
    assert.ok(Math.abs(Math.hypot(car.dx, car.dy) - 1) < 1e-6);
    if (previous) {
      const step = Math.hypot(car.x-previous.x, car.y-previous.y);
      assert.ok(step > .011 && step < .012);
      assert.ok(previous.dx * car.dx + previous.dy * car.dy > .93);
    }
    if (car.x > 1 && car.x < 1.9) {
      assert.equal(car.dy, 0);
      lanes.set(Math.sign(car.dx),car.y);
    }
    if (car.y > 1 && car.y < 1.9) {
      assert.equal(car.dx, 0);
      directions.add(Math.sign(car.dy));
    }
    previous = car;
  }
  assert.equal(directions.size,2);
  assert.ok(lanes.get(1) - lanes.get(-1) > .3);
});

test('student paths preserve world coordinates across the west and north edges', () => {
  const moved = [main, hall].map(b => ({ ...b, x: b.x - 4, y: b.y - 3 }));
  const paths = campusWalks({ ...grid, left: -4, top: -3 }, () => true, moved, 10);
  const original = campusWalks(grid, () => true, [main, hall], 10);
  assert.ok(paths.length);
  assert.deepEqual(paths.map(p => p.cells), original.map(p =>
    p.cells.map(({ x, y }) => ({ x: x - 4, y: y - 3 }))));
});
