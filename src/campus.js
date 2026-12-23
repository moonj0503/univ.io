import { bloomColor, landscapePlan } from './landscape.js';
import { seasonAt } from './campus-space.js';
import { crossingStripes, roadGate, walkwayPlan, walkwayWidth } from './walkway.js';
import { buildingSpec, facing, plotPoint, EXTERIORS, FACILITIES, GRID, transportEntrance } from './catalog.js';
import { buildingExteriorSummary, buildingGroups, buildingLinks, isBuildingStructure, joinsWalls } from './game.js';

function lightIntensity(value) {
  const level = Math.max(0, Math.min(1, value));
  return level * level * (3 - 2 * level);
}

export function campusNightLevel(dayProgress, enabled) {
  if (!enabled) return 0;
  const phase = dayProgress * 100;
  return lightIntensity(Math.min((phase - 40) / 20, (100 - phase) / 20));
}

export function campusSunsetLevel(dayProgress, enabled) {
  if (!enabled) return 0;
  const phase = dayProgress * 100;
  return lightIntensity(Math.min((phase - 27) / 16, (66 - phase) / 23));
}

const destinations = new Set(['main', 'hall', 'administration', 'library', 'dorm', 'welfare', 'union', 'plaza', 'shuttleStop', 'hospital', 'partnershipCenter']);
const walkSpeed = .8 / 1000;
const studentScale = .75;
const cellKey = ({ x, y }) => x + ',' + y;
const adjacentCells = (x, y) => [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }];

function exploreCells(start, neighbors, costOf) {
  const previous = new Map([[start, null]]);
  const costSoFar = new Map([[start, 0]]);
  const queue = [[{ cell: start, steps: 0 }]];
  const visited = [];
  for (let cost = 0; cost < queue.length; cost++) {
    for (const visit of queue[cost] ?? []) {
      if (costSoFar.get(visit.cell) !== cost) continue;
      visited.push(visit);
      for (const next of neighbors(visit.cell)) {
        const nextCost = cost + costOf(next);
        if (nextCost >= (costSoFar.get(next) ?? Infinity)) continue;
        costSoFar.set(next, nextCost);
        previous.set(next, visit.cell);
        (queue[nextCost] ??= []).push({ cell: next, steps: visit.steps + 1 });
      }
    }
  }
  return { previous, visited };
}

function traceCells(previous, end) {
  const cells = [];
  for (let cell = end; cell !== null; cell = previous.get(cell)) cells.push(cell);
  return cells.reverse();
}

function entrance(building, spec, isOpen) {
  const { x, y } = building;
  const { width, height } = spec;
  const candidates = Array.from({ length: width }, (_, i) => x + i)
    .sort((a, b) => Math.abs(a - x - Math.floor(width / 2)) - Math.abs(b - x - Math.floor(width / 2)))
    .map((column) => ({ x: column, y: y + height }));
  for (let row = y; row < y + height; row++) {
    candidates.push({ x: x + width, y: row }, { x: x - 1, y: row });
  }
  for (let column = x; column < x + width; column++) candidates.push({ x: column, y: y - 1 });
  return candidates.find((cell) => isOpen(cell.x, cell.y));
}

// Follow the plot perimeter to an open tile, even if the front of the building
// faces the map edge or an obstruction. Never cut through a wing of a complex.
function doorAccess(form, isOpen) {
  const { entry, group } = form;
  const { dx = 0, dy = 1 } = entry;
  const edge = { x: dx ? Math.round(entry.x) : entry.x, y: dy ? Math.round(entry.y) : entry.y };
  const inside = distance => ({ x: entry.x - dx * distance, y: entry.y - dy * distance, door: entry });
  const approach = [inside(entry.recess + entry.width / 2 + .16), inside(entry.recess), edge];
  const front = { x: Math.floor(edge.x + dx / 2), y: Math.floor(edge.y + dy / 2) };
  if (isOpen(front.x, front.y)) return { cell: front, approach };

  const tiles = new Set();
  for (const { x, y, w, h } of plotRectangles(group)) {
    for (let i = x; i < x + w; i++) {
      for (let j = y; j < y + h; j++) tiles.add(cellKey({ x: i, y: j }));
    }
  }
  const edges = new Map();
  for (const tile of tiles) {
    const [x, y] = tile.split(',').map(Number);
    for (const outside of adjacentCells(x, y)) {
      if (tiles.has(cellKey(outside))) continue;
      const a = { x: Math.max(x, outside.x), y: Math.max(y, outside.y) };
      const b = { x: a.x + Number(y !== outside.y), y: a.y + Number(x !== outside.x) };
      for (const [from, to] of [[a, b], [b, a]]) {
        const key = cellKey(from);
        if (!edges.has(key)) edges.set(key, []);
        edges.get(key).push({ to, outside });
      }
    }
  }
  const queue = [1, 0].map(step => ({ x: Math.floor(edge.x) + step * Math.abs(dy),
    y: Math.floor(edge.y) + step * Math.abs(dx) }))
    .sort((a, b) => Math.hypot(a.x - edge.x, a.y - edge.y) - Math.hypot(b.x - edge.x, b.y - edge.y))
    .map(point => [point]);
  const seen = new Set();
  for (const path of queue) {
    const key = cellKey(path.at(-1));
    if (seen.has(key)) continue;
    seen.add(key);
    for (const { to, outside } of edges.get(key) ?? []) {
      if (isOpen(outside.x, outside.y)) return { cell: outside, approach: approach.concat(path) };
      if (!seen.has(cellKey(to))) queue.push([...path, to]);
    }
  }
  return null;
}

export function campusWalks({ left = 0, top = 0, width, height }, owns, buildings, day, paving = [], use3DDoors = false) {
  const blocked = new Set();
  const key = (x, y) => (y - top) * width + x - left;
  for (const building of buildings) {
    const { x, y } = building;
    const spec = buildingSpec(building);
    for (let row = y; row < y + spec.height; row++) {
      for (let column = x; column < x + spec.width; column++) blocked.add(key(column, row));
    }
  }
  const surface = new Map(paving.map((cell) => [key(cell.x, cell.y), cell]));
  const isOpen = (x, y) => {
    if (x < left || y < top || x >= left + width || y >= top + height || blocked.has(key(x, y)) || !owns(x, y)) return false;
    const tile = surface.get(key(x, y));
    return !tile?.road || tile.walk;
  };
  const coordinates = (cell) => ({ x: left + cell % width, y: top + Math.floor(cell / width) });
  const neighbors = (cell) => {
    const { x, y } = coordinates(cell);
    return adjacentCells(x, y).filter((next) => isOpen(next.x, next.y)).map((next) => key(next.x, next.y));
  };
  const entrances = buildingForms(buildings, day, use3DDoors).flatMap(form => {
    const { building } = form;
    const spec = buildingSpec(building);
    if (building.completeDay > day || (!destinations.has(building.type) && !spec.college)) return [];
    // A linked 3D complex keeps the front door of each wing. Use one exposed
    // entrance for the shared route, never the seam between the two wings.
    if (use3DDoors && form.entry) {
      const fronts = form.group.map(member => {
        const height = member.footprintHeight ?? FACILITIES[member.type].height;
        const outside = plotPoint(member, 0, height / 2 + .5);
        return { ...plotPoint(member, 0, height / 2), height, member,
          open: isOpen(Math.floor(outside.x), Math.floor(outside.y)) };
      }).sort((a, b) => b.y - a.y);
      const front = fronts.find(p => p.open) ?? fronts[0];
      const depth = front.member.exterior === 'stone' && front.member.type === 'main' ? 6.9 : 8.7;
      const inset = Math.min(.48, front.height * (.5 - depth / 24));
      form.entry = { id: front.member.id, width: .31, recess: 0, ...facing(front.member),
        ...plotPoint(front.member, 0, front.height / 2 - inset) };
    }
    const access = form.entry ? doorAccess(form, isOpen) : {
      cell: form.group.map(member => entrance(member, buildingSpec(member), isOpen)).find(Boolean), approach: [] };
    return access?.cell ? [{ cell: key(access.cell.x, access.cell.y), approach: access.approach }] : [];
  });
  const walks = [];
  for (const [index, origin] of entrances.entries()) {
    const start = origin.cell;
    const { previous, visited } = exploreCells(start, neighbors, (cell) => surface.get(cell)?.walk ? 1 : 2);
    const nearby = visited.findLast(({ steps }) => steps <= 4).cell;
    const otherEntrances = [...entrances.slice(index + 1), ...entrances.slice(0, index)];
    const destination = otherEntrances.find(({ cell }) => previous.has(cell));
    const end = destination?.cell ?? nearby;
    if (end === start && !origin.approach.length && !destination?.approach.length) continue;
    const cells = traceCells(previous, end).map(coordinates);
    const points = [...origin.approach, ...cells.map(({ x, y }) => ({ x: x + .5, y: y + .5 })),
      ...(destination?.approach ?? []).slice().reverse()];
    walks.push(studentRoute(cells, points));
  }
  return walks;
}

// Local coordinates keep the walking lanes aligned with a rotated plot.
function courtyardWalk(building) {
  const garden = building.type === 'garden';
  const fountain = !garden || building.level >= 3;
  const reach = garden ? .86 : .81;
  const points = fountain
    ? [[-reach, 0], [-.55, 0], [-.42, -.32], [-.21, -.5], [0, -.54],
      [.21, -.5], [.42, -.32], [.55, 0], [reach, 0], [reach, -.16], [.57, -.16],
      [.48, .12], [.26, .44], [0, .54], [-.26, .44], [-.48, .12], [-.57, -.16], [-reach, -.16]]
    : [[0, -.87], [0, .87], [-.87, .87], [-.87, 0], [.87, 0], [.87, -.87]];
  return points.map(([x, y]) => plotPoint(building, x, y));
}

// Route through the interior of connected plots. Restrict the search to the
// actual footprint so a staggered joint never cuts across an unowned corner.
function joinedCourtyardWalk({ surfaces, features, edges }) {
  const cells = new Map();
  for (const s of surfaces) {
    if (s.kind !== 'grass' && s.kind !== 'stone') continue;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const point = { x: s.x * 4 + i, y: s.y * 4 + j };
      cells.set(cellKey(point), point);
    }
  }
  for (const { x, y, kind } of features) {
    const radius = kind === 'fountain' ? .51 : kind === 'shelter' ? .42 : kind === 'bench' ? .32 : .2;
    for (let i = Math.ceil((x - radius) * 4); i <= (x + radius) * 4; i++)
      for (let j = Math.ceil((y - radius) * 4); j <= (y + radius) * 4; j++)
        if (kind === 'bench' ? Math.abs(j / 4 - y) < .16 :
            kind === 'shelter' ? Math.abs(j / 4 - y) < .25 :
            Math.hypot(i / 4 - x, j / 4 - y) <= radius) cells.delete(i + ',' + j);
  }
  const rim = new Set();
  for (const { x, y, dx, dy } of edges) {
    for (let i = -2; i <= 2; i++) {
      const u = x * 4 + dy * i, v = y * 4 + dx * i;
      cells.delete(u + ',' + v);
      rim.add((u - dx) + ',' + (v - dy));
    }
  }
  const neighbors = key => {
    const { x, y } = cells.get(key);
    return adjacentCells(x, y).map(cellKey).filter(k => cells.has(k));
  };
  const pending = new Set(cells.keys());
  let largest = [];
  for (const start of pending) {
    const { visited } = exploreCells(start, neighbors, () => 1);
    for (const { cell } of visited) pending.delete(cell);
    if (visited.length > largest.length) largest = visited;
  }
  if (!largest.length) return [];
  const far = largest.at(-1).cell;
  const { previous, visited } = exploreCells(far, neighbors, key => rim.has(key) ? 4 : 1);
  return traceCells(previous, visited.at(-1).cell)
    .map(key => ({ x: cells.get(key).x / 4, y: cells.get(key).y / 4 }));
}

export function landscapeWalks(buildings, day) {
  const routes = [];
  for (const group of buildingGroups(buildings, day)) {
    const first = group[0];
    if (first.completeDay > day || FACILITIES[first.type].group !== 'landscape') continue;
    if (first.type === 'flowerbed') continue;
    if (first.type === 'garden' || first.type === 'plaza') {
      const loop = group.length === 1;
      const points = loop ? courtyardWalk(first) : joinedCourtyardWalk(landscapePlan(group));
      if (loop) points.push(points[0]);
      if (points.length > 1) routes.push({ ...studentRoute([], points), loop, strolling: true });
      continue;
    }
    const inset = first.type === 'forest' ? .5 : .085;
    const { edges } = landscapePlan(group);
    const start = e => ({ x: e.x + e.dy / 2, y: e.y - e.dx / 2 });
    const end = e => ({ x: e.x - e.dy / 2, y: e.y + e.dx / 2 });
    const next = new Map();
    for (const edge of edges) {
      const key = cellKey(start(edge));
      if (!next.has(key)) next.set(key, []);
      next.get(key).push(edge);
    }
    const unused = new Set(edges);
    for (const edge of unused) {
      let current = edge;
      const points = [];
      do {
        unused.delete(current);
        const corner = end(current);
        const options = next.get(cellKey(corner));
        const following = options.find(e => e.dx === -current.dy && e.dy === current.dx) ?? options[0];
        if (current.dx !== following.dx || current.dy !== following.dy)
          points.push({ x: corner.x - inset * (current.dx + following.dx),
            y: corner.y - inset * (current.dy + following.dy) });
        current = following;
      } while (unused.has(current));
      routes.push({ ...studentRoute([], [...points, points[0]]), loop: true });
    }
  }
  return routes;
}

function streetNetwork(paving) {
  const streets = new Map(paving.filter((cell) => cell.road).map((cell) => [cellKey(cell), cell]));
  const neighbors = (key) => {
    const { x, y } = streets.get(key);
    return adjacentCells(x, y).map(cellKey).filter((cell) => streets.has(cell));
  };
  return { streets, neighbors };
}

export function vehicleRoutes(paving, buildings, day, owns = () => true) {
  const { streets, neighbors } = streetNetwork(paving);
  const entrances = new Map(buildings.filter((building) => building.type === 'parking' && building.completeDay <= day)
    .map((lot) => [cellKey(transportEntrance(lot)), lot]));
  const pending = new Set(streets.keys());
  const routes = [];
  for (const start of pending) {
    const region = exploreCells(start, neighbors, () => 1).visited;
    for (const { cell } of region) pending.delete(cell);
    const lots = region.map(({ cell }) => cell).filter((cell) => entrances.has(cell));
    if (region.length < 2 && !lots.length) continue;
    const gates = new Map();
    for (const { cell } of region) {
      const { x, y } = streets.get(cell);
      const gate = roadGate(x, y, streets, owns);
      if (gate) gates.set(cell, { x: x + .5 + gate.dx / 2, y: y + .5 + gate.dy / 2 });
    }
    const terminal = region.findLast(p => gates.has(p.cell))?.cell ?? region.at(-1).cell;
    const origins = lots.length ? lots.map(cell => ({ cell, parking: entrances.get(cell) })) : [{ cell: terminal }];
    if (region.length >= 6) origins.push({ cell: terminal, shuttle: true });
    for (const { cell: origin, parking = null, shuttle = false } of origins) {
      const { previous, visited } = exploreCells(origin, neighbors, () => 1);
      const end = visited.findLast(p => gates.has(p.cell) && (parking || p.cell !== origin))?.cell ?? visited.at(-1).cell;
      const points = traceCells(previous, end).map((cell) => streets.get(cell));
      routes.push({ points, parking, shuttle, entry: parking ? null : gates.get(origin), exit: gates.get(end) });
      if (routes.length >= 4) return routes;
    }
  }
  return routes;
}

const shuttleTileTime = 850;
const shuttleStopTime = 1400;
const shuttleTransferTime = 2000;

export function shuttleLeg(paving, stop) {
  const { streets, neighbors } = streetNetwork(paving);
  const origin = cellKey(transportEntrance(stop));
  if (!streets.has(origin)) return null;
  const { previous, visited } = exploreCells(origin, neighbors, () => 1);
  const points = traceCells(previous, visited.at(-1).cell).map((cell, index) => {
    const { x, y } = streets.get(cell);
    return { x: x + .5, y: y + (index ? .5 : .26) };
  });
  return { points, travel: (points.length - 1) * shuttleTileTime };
}

export function intercampusShuttlePosition({ first, second }, campus, elapsed) {
  const firstDuration = 2 * first.travel + shuttleStopTime;
  const secondStart = firstDuration + shuttleTransferTime;
  const secondDuration = 2 * second.travel + shuttleStopTime;
  const phase = elapsed % (secondStart + secondDuration + shuttleTransferTime);
  const leg = campus === 1 ? first : second;
  const local = phase - (campus === 1 ? 0 : secondStart);
  if (local < 0 || local >= 2 * leg.travel + shuttleStopTime) return null;
  const parked = local >= leg.travel && local < leg.travel + shuttleStopTime;
  const path = roadPath(leg, leg.points);
  const t = parked || !leg.travel ? 0 : local < leg.travel
    ? (local - leg.travel) / (2 * leg.travel)
    : (local - leg.travel - shuttleStopTime) / (2 * leg.travel);
  return { ...onPath(path, t), parked, shuttle: true, intercampus: true };
}

// Sample by distance so bends and the longer driveway don't change the speed.
const circuits = new WeakMap();
function roadPath(route, points) {
  if (circuits.has(route)) return circuits.get(route);
  const samples = [];
  let length = 0;
  function add(x, y) {
    const last = samples.at(-1);
    if (last) {
      const distance = Math.hypot(x - last.x, y - last.y);
      if (distance < 1e-8) return;
      length += distance;
    }
    samples.push({ x, y, length });
  }
  const lane = .16;
  function unit(a, b) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
  }
  function turn(p, v, start, end) {
    for (let i = start; i <= end; i++) {
      const a = i * Math.PI / 16;
      const f = lane * Math.sin(a), r = lane * Math.cos(a);
      add(p.x + v.x * f - v.y * r, p.y + v.y * f + v.x * r);
    }
  }
  function bend(p, incoming, outgoing) {
    const cross = incoming.x * outgoing.y - incoming.y * outgoing.x;
    if (Math.abs(cross) < .001) return;
    const offset = lane * cross / (1 + incoming.x * outgoing.x + incoming.y * outgoing.y);
    const x = p.x - incoming.y * lane - incoming.x * offset;
    const y = p.y + incoming.x * lane - incoming.y * offset;
    const radius = .37 - offset;
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      add(x + radius * (outgoing.x * t*t - incoming.x * (1-t)**2),
          y + radius * (outgoing.y * t*t - incoming.y * (1-t)**2));
    }
  }
  let outbound;
  function gate(p, v) {
    add(p.x - v.y * lane, p.y + v.x * lane);
  }
  if (points.length === 1) add(points[0].x, points[0].y);
  else {
    const back = unit(points[1], points[0]);
    if (route.entry) gate(points[0], unit(points[0], points[1]));
    else turn(points[0], back, 8, 16);
    for (const line of [points, [...points].reverse()]) {
      for (let i = 1; i < line.length - 1; i++) {
        bend(line[i], unit(line[i-1], line[i]), unit(line[i], line[i+1]));
      }
      const direction = unit(line.at(-2), line.at(-1));
      if (line === points && route.exit) {
        gate(line.at(-1), direction);
        outbound = length;
        gate(line.at(-1), unit(line.at(-1), line.at(-2)));
      } else if (line !== points && route.entry) gate(line.at(-1), direction);
      else turn(line.at(-1), direction, 0, line === points ? 16 : 8);
    }
  }
  const path = { samples, length, outbound, laneGap: lane * 2 };
  circuits.set(route, path);
  return path;
}

function onPath({ samples, length }, t) {
  if (!length) return { x: samples[0].x, y: samples[0].y, dx: 0, dy: 1 };
  const distance = ((t % 1 + 1) % 1) * length;
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1;
    if (samples[mid].length <= distance) lo = mid;
    else hi = mid;
  }
  const a = samples[lo], b = samples[hi];
  const dx = (b.x - a.x) / (b.length - a.length), dy = (b.y - a.y) / (b.length - a.length);
  return { x: a.x + dx * (distance - a.length), y: a.y + dy * (distance - a.length), dx, dy };
}

const fleet = [
  { kind: 'sedan', size: .4, roof: .56, rise: .075 },
  { kind: 'van', size: .48, roof: .84, rise: .133 },
  { kind: 'compact', size: .32, roof: .68, rise: .083 },
  { kind: 'pickup', size: .46, roof: .41, rise: .09 },
  { kind: 'suv', size: .44, roof: .72, rise: .104 },
  { kind: 'taxi', size: .4, roof: .56, rise: .075 },
];
const paint = ['#406f91', '#b54e42', '#efe8da', '#588173', '#775d86', '#8da9bb', '#d07944', '#39434e'];
function vehicleStyle(trip, id, busRoute) {
  if (busRoute && trip % 3 === 0)
    return { shuttle: true, kind: 'bus', color: ['#428582', '#5174a6', '#b35b49'][trip / 3 % 3] };
  const style = fleet[(trip + id * 2) % fleet.length];
  return { ...style, shuttle: false, color: style.kind === 'taxi' ? '#efb632' : paint[(trip * 3 + id) % paint.length] };
}

export function vehiclePositions(routes, elapsed) {
  return routes.flatMap((route, id) => {
    const { points, parking, shuttle, entry, exit } = route;
    let path = circuits.get(route);
    if (!path) {
      const centers = points.map(({x,y}) => ({x:x+.5, y:y+.5}));
      if (parking) centers.unshift(plotPoint(parking, .5, -.06));
      if (entry) centers.unshift(entry);
      if (exit) centers.push(exit);
      path = roadPath(route, centers);
    }
    const pause = parking ? 1800 : 0;
    const gap = 1200;
    const travel = path.length * shuttleTileTime;
    const skip = exit ? path.laneGap * shuttleTileTime : 0;
    const duration = travel + pause + (entry ? gap : 0) + (exit ? gap - skip : 0);
    const clock = elapsed + id * 1350;
    let phase = clock % duration;
    let trip = Math.floor(clock / duration) * (entry && exit ? 2 : 1);
    if (exit && phase >= pause + path.outbound * shuttleTileTime) {
      if (phase < pause + path.outbound * shuttleTileTime + gap) return [];
      phase += skip - gap;
      trip++;
    }
    if (phase >= pause + travel) return [];
    const vehicle = vehicleStyle(trip, id, shuttle);
    return { id, parked: phase < pause, ...vehicle, ...onPath(path, Math.max(0, phase - pause) / travel) };
  });
}

export function studentDistribution(enrollment, campusWeights) {
  const count = Math.min(24, Math.ceil(enrollment / 25));
  const total = campusWeights.reduce((sum, weight) => sum + weight, 0);
  if (!total || !count) return campusWeights.map(() => 0);
  const shares = campusWeights.map((weight, index) => ({
    index, count: Math.floor(weight * count / total), remainder: weight * count % total,
  }));
  const remaining = count - shares.reduce((sum, share) => sum + share.count, 0);
  const allocation = [];
  shares.sort((a, b) => b.remainder - a.remainder).forEach((share, index) => {
    allocation[share.index] = share.count + Number(index < remaining);
  });
  return allocation;
}

function studentRoute(cells, points) {
  let length = 0;
  const segments = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const size = Math.hypot(b.x - a.x, b.y - a.y);
    if (!size) continue;
    segments.push({ a, b, size, start: length });
    length += size;
  }
  // At time zero the first walker is outside, including on a paused campus.
  const initial = points[0].door ? Math.hypot(points[2].x - points[0].x, points[2].y - points[0].y) / walkSpeed : 0;
  return { cells, segments, length, initial, startDoor: points[0].door, endDoor: points.at(-1).door };
}

export function studentPositions(walks, count, elapsed) {
  if (!walks.length) return [];
  const visible = [];
  for (let id = 0; id < count; id++) {
    const { segments, length, initial = 0, startDoor, endDoor, loop, strolling = !!loop } = walks[id % walks.length];
    if (!length) continue;
    const pace = strolling ? walkSpeed * (.54 + .05 * (id % 4)) : walkSpeed;
    const travel = length / pace;
    const stay = 1600 + id % 5 * 300;
    const back = travel + (endDoor ? stay : 0);
    const cycle = loop ? travel : back + travel + (startDoor ? stay : 0);
    const phase = (elapsed + initial + id * .618 * cycle) % cycle;
    const forward = phase < travel;
    if (!forward && (phase < back || phase >= back + travel)) continue;
    const progress = forward ? phase * pace : length - (phase - back) * pace;
    const { a, b, size, start } = segments.findLast(s => s.start <= Math.max(0, progress));
    const fraction = (progress - start) / size;
    const dx = b.x - a.x, dy = b.y - a.y;
    const door = a.door ?? b.door;
    const x = a.x + dx * fraction, y = a.y + dy * fraction;
    // Hide at the facade, even when the actual doorway is recessed.
    const gap = door ? (x - door.x) * (door.dx ?? 0) + (y - door.y) * (door.dy ?? 1) : Infinity;
    if (gap <= .03) continue;
    const opacity = Math.min(1, (gap - .03) / .1);
    visible.push({ id, x, y, door, opacity, strolling,
      direction: Math.sign(dx - dy) * (forward ? 1 : -1), stride: (elapsed / 110 + id) % (Math.PI * 2) });
  }
  return visible;
}

const TILE_WIDTH = 72;
const TILE_HEIGHT = 37;
const halfWidth = TILE_WIDTH / 2;
const halfHeight = TILE_HEIGHT / 2;
const grass = ['#91a56c', '#9aab74', '#94a872', '#9eaf75', '#8fa26a', '#99ad77'];
const variation = (number) => (Math.sin(number * 12.9898 + 4.1414) * 43758.5453) % 1;
const random = (number) => Math.abs(variation(number));
const wallHeight = (building) => (['dorm', 'main'].includes(building.type) ? 49 : 38) + ((building.level ?? 1) - 1) * 10;
const buildingOrder = (a, b) => a.x + a.y - b.x - b.y;
const exteriorSeeds = { concrete: 11, glass: 23, brick: 37, stone: 71 };
const facadeMaterials = {
  concrete: { width: .21, panes: ['#58646a', '#49555a'], canopy: '#c9c4b5' },
  glass: { width: .30, panes: ['#b2d2de', '#94b6c6'], canopy: '#86aab8' },
  brick: { width: .21, panes: ['#53565c', '#484950'], canopy: '#ead5bb' },
  stone: { width: .20, panes: ['#626c72', '#4f575b'], canopy: '#d1be9d' },
};

function facadeVariant(building, style) {
  const seed = Math.imul(building.id ^ exteriorSeeds[style], 0x9e3779b1);
  return { windows: (seed >>> 8) % 3, entrance: (seed >>> 16) % 3, roof: (seed >>> 24) % 3 };
}

function insetRect({ x, y, w, h }, left, right, back, front) {
  return { x: x + left, y: y + back, w: w - left - right, h: h - back - front };
}

function plotRectangles(group) {
  return group.map((building) => {
    const { x, y } = building;
    const { width, height } = buildingSpec(building);
    return { x, y, w: width, h: height };
  });
}

function outlineRectangles(group) {
  const plots = plotRectangles(group);
  if (group.length === 1) return [insetRect(plots[0], .16, .16, .15, .26)];
  // Inset the outside edges of the occupied tiles and fill the seams between neighbors.
  const tiles = new Map();
  for (const { x, y, w, h } of plots) {
    for (let row = y; row < y + h; row++) {
      for (let column = x; column < x + w; column++) {
        const tile = { x: column, y: row };
        tiles.set(cellKey(tile), tile);
      }
    }
  }
  const inset = .13;
  const span = 1 - 2 * inset;
  const occupied = (x, y) => tiles.has(cellKey({ x, y }));
  const rectangles = [];
  for (const { x, y } of tiles.values()) {
    const right = occupied(x + 1, y), front = occupied(x, y + 1);
    rectangles.push({ x: x + inset, y: y + inset, w: span, h: span });
    if (right) rectangles.push({ x: x + 1 - inset, y: y + inset, w: 2 * inset, h: span });
    if (front) rectangles.push({ x: x + inset, y: y + 1 - inset, w: span, h: 2 * inset });
    if (right && front && occupied(x + 1, y + 1)) {
      rectangles.push({ x: x + 1 - inset, y: y + 1 - inset, w: 2 * inset, h: 2 * inset });
    }
  }
  return rectangles;
}

function floorPlan(rectangles) {
  // Split the union at its coordinate edges, then join consecutive roof and wall sections.
  const coordinate = (value) => Math.round(value * 1e6) / 1e6;
  const axis = (origin, span) => [...new Set(rectangles.flatMap((rect) =>
    [coordinate(rect[origin]), coordinate(rect[origin] + rect[span])]))].sort((a, b) => a - b);
  const xs = axis('x', 'w'), ys = axis('y', 'h');
  const xIndex = new Map(xs.map((value, index) => [value, index]));
  const yIndex = new Map(ys.map((value, index) => [value, index]));
  const rows = ys.slice(1).map(() => Array(xs.length - 1).fill(false));
  for (const { x, y, w, h } of rectangles) {
    const startX = xIndex.get(coordinate(x)), endX = xIndex.get(coordinate(x + w));
    const startY = yIndex.get(coordinate(y)), endY = yIndex.get(coordinate(y + h));
    for (let row = startY; row < endY; row++) rows[row].fill(true, startX, endX);
  }
  const roofs = [];
  const wallLines = new Map();
  const addWall = (side, at, start, end) => {
    const key = side + ':' + at;
    if (!wallLines.has(key)) wallLines.set(key, { side, at, spans: [] });
    wallLines.get(key).spans.push({ start, end });
  };
  let previous = new Map();
  for (const [row, cells] of rows.entries()) {
    const active = new Map();
    let column = 0;
    while (column < cells.length) {
      if (!cells[column]) { column++; continue; }
      const start = column;
      while (cells[column]) {
        if (!rows[row + 1]?.[column]) addWall('front', ys[row + 1], xs[column], xs[column + 1]);
        column++;
      }
      addWall('right', xs[column], ys[row], ys[row + 1]);
      const key = start + ':' + column;
      const roof = previous.get(key) ?? { x: xs[start], y: ys[row], w: xs[column] - xs[start], h: 0 };
      if (!previous.has(key)) roofs.push(roof);
      roof.h = ys[row + 1] - roof.y;
      active.set(key, roof);
    }
    previous = active;
  }
  const walls = [];
  for (const { side, at, spans } of wallLines.values()) {
    spans.sort((a, b) => a.start - b.start);
    let run = null;
    for (const { start, end } of spans) {
      if (run?.end === start) run.end = end;
      else {
        run = { side, at, start, end };
        walls.push(run);
      }
    }
  }
  return { roofs, walls };
}

function buildingForm(group, day) {
  const [building] = group;
  const depth = Math.min(...group.map(({ x, y }) => x + y));
  if (building.completeDay > day || !isBuildingStructure(building.type)) return { group, building, depth };
  const exterior = buildingExteriorSummary(group).exterior;
  const plots = plotRectangles(group);
  const plan = floorPlan(outlineRectangles(group));
  const variant = facadeVariant(building, exterior);
  const frontWall = plan.walls.filter(({ side }) => side === 'front')
    .reduce((best, wall) => wall.end - wall.start > best.end - best.start ? wall : best);
  const offset = exterior === 'brick' ? [.495, .775, .265][variant.roof] : .5;
  const entry = { x: frontWall.start + (frontWall.end - frontWall.start) * offset, y: frontWall.at,
    id: building.id, recess: exterior === 'concrete' ? .18 : 0,
    width: (building.type === 'hall' ? .65 : building.type === 'main' ? .54 : .40) + variant.entrance * .065 };
  const primary = plan.roofs.reduce((largest, roof) => roof.w * roof.h > largest.w * largest.h ? roof : largest);
  return { group, building, exterior, plan, primary, depth, entry, frontWall, variant, height: Math.max(...group.map(wallHeight)),
    right: Math.max(...plots.map(({ x, w }) => x + w)), front: Math.max(...plots.map(({ y, h }) => y + h)) };
}

function buildingForms(buildings, day, sharedDoors = false) {
  return buildingGroups(buildings, day, !sharedDoors).map((group) => buildingForm(group, day)).sort((a, b) => a.depth - b.depth);
}

function footbridges(buildings, day) {
  const result = new Map();
  for (const { first, second, side } of buildingLinks(buildings, day)) {
    if (!isBuildingStructure(first.type) || joinsWalls(first, second)) continue;
    const right = side === 'right';
    const axis = right ? 'y' : 'x', size = right ? 'height' : 'width';
    const start = Math.max(first[axis], second[axis]);
    const end = Math.min(first[axis] + buildingSpec(first)[size], second[axis] + buildingSpec(second)[size]);
    const width = (end - start) * .58;
    const offset = (start + end - width) / 2;
    if (!result.has(first)) result.set(first, []);
    result.get(first).push(right ? [second.x - .18, offset, .36, width] : [offset, second.y - .27, width, .45]);
  }
  return result;
}

function containsPoint(face, point) {
  let side = 0;
  for (let i = 0; i < face.length; i++) {
    const a = face[i], b = face[(i + 1) % face.length];
    const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
    if (Math.abs(cross) < 1e-7) continue;
    if (side && side !== Math.sign(cross)) return false;
    side = Math.sign(cross);
  }
  return side !== 0;
}

export function zoomPan(pan, anchor, ratio) {
  return { x: anchor.x - (anchor.x - pan.x) * ratio, y: anchor.y - (anchor.y - pan.y) * ratio };
}

const paths = [
  [[-1.04, -.88], [12.92, -.88], [12.92, 8.9], [12.62, 8.9], [12.62, -.55], [-1.04, -.55]],
  [[-1.08, -.9], [-.74, -.9], [-.74, 8.6], [9.7, 8.6], [9.7, 8.94], [-1.08, 8.94]],
];
const trees = [
  [-1.6, .6], [-1.55, 2.1], [-1.73, 2.7], [-1.52, 4.8], [-1.55, 7.5], [-1.3, 8.55],
  [1.0, 9.28], [1.61, 9.35], [4.5, 9.4], [6.7, 9.4], [7.4, 9.52], [10.3, 9.3], [11, 9.01],
  [13.35, 6.5], [13.48, 5.9], [13.68, 5.3], [13.6, 2.9], [13.63, 1.5], [13.19, -.9],
  [11.5, -1.54], [9.2, -1.5], [8.4, -1.57], [6.2, -1.45], [4.8, -1.61],
  [2.8, -1.4], [1.93, -1.48], [1, -1.35], [-.25, -1.36],
];

function extendTerrain(coordinate, originalSize, size) {
  if (coordinate <= 0) return coordinate;
  if (coordinate >= originalSize) return coordinate + size - originalSize;
  return coordinate * size / originalSize;
}

export function makeCampus(canvas, terrainCanvas = null) {
  const mainContext = canvas.getContext('2d');
  const terrainContext = terrainCanvas?.getContext('2d');
  let context = mainContext;
  let terrainKey;
  let transform = { x: 0, y: 0, scale: 1 };
  let width = 0;
  let height = 0;

  let rotatedPlot = null;
  function project(x, y, z = 0) {
    if (rotatedPlot) {
      const spec = FACILITIES[rotatedPlot.type];
      ({ x, y } = plotPoint(rotatedPlot, x - rotatedPlot.x - spec.width / 2, y - rotatedPlot.y - spec.height / 2));
    }
    return { x: (x - y) * halfWidth, y: (x + y) * halfHeight - z };
  }

  function screen(x, y, z = 0) {
    const point = project(x, y, z);
    return { x: transform.x + point.x * transform.scale, y: transform.y + point.y * transform.scale };
  }

  function local(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return { x: (clientX - rect.left - transform.x) / transform.scale,
      y: (clientY - rect.top - transform.y) / transform.scale };
  }

  function inverse(point, z = 0) {
    return { x: (point.x / halfWidth + (point.y + z) / halfHeight) / 2,
      y: ((point.y + z) / halfHeight - point.x / halfWidth) / 2 };
  }

  function cell(clientX, clientY) {
    const point = inverse(local(clientX, clientY));
    return { x: Math.floor(point.x), y: Math.floor(point.y) };
  }

  function drawDirection(building) {
    const tip = (building.footprintHeight ?? FACILITIES[building.type].height) / 2 - .05;
    drawPoly([[0, 0], [.22, .23], [.07, .23], [.07, .56], [-.07, .56], [-.07, .23], [-.22, .23]]
      .map(([u, v]) => {
        const { x, y } = plotPoint(building, u, tip - v);
        return [x, y, 0];
      }), '#fff', '#365265');
  }

  function drawPoly(points, fill, stroke, thickness = 1) {
    context.beginPath();
    points.forEach(([x, y, z], i) => {
      const point = project(x, y, z);
      if (i === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    });
    context.closePath();
    if (fill) {
      context.fillStyle = fill;
      context.fill();
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = thickness;
      context.stroke();
    }
  }

  function quad(x, y, w, h, z = 0) {
    return [[x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z]];
  }

  function drawSelection(buildings) {
    const tiles = [];
    for (const building of buildings) {
      const { x, y } = building;
      const { width, height } = buildingSpec(building);
      drawPoly(quad(x, y, width, height), '#ffffd147');
      for (let row = y; row < y + height; row++) {
        for (let column = x; column < x + width; column++) tiles.push({ x: column, y: row });
      }
    }
    const keys = new Set(tiles.map(cellKey));
    for (const { x, y } of tiles) {
      const [a, b, c, d] = quad(x, y, 1, 1);
      for (const [{ x: column, y: row }, edge] of adjacentCells(x, y).map((cell, index) =>
        [cell, [[b, c], [d, a], [c, d], [a, b]][index]])) {
        if (!keys.has(cellKey({ x: column, y: row }))) drawPoly(edge, null, '#fff5ce', 2.3);
      }
    }
  }

  function spot(x, y, z, radius, fill, vertical = 1) {
    const point = project(x, y, z);
    context.beginPath();
    context.ellipse(point.x, point.y, radius, radius * vertical, 0, 0, Math.PI * 2);
    context.fillStyle = fill;
    context.fill();
  }

  function ground({ left = 0, top = 0, width, height }, owns) {
    for (let y = top; y < top + height; y++) {
      for (let x = left; x < left + width; x++) {
        if (!owns(x, y)) continue;
        if (!owns(x, y + 1)) drawPoly([[x, y + 1], [x + 1, y + 1], [x + 1, y + 1, -13], [x, y + 1, -13]], '#7a7a53');
        if (!owns(x + 1, y)) drawPoly([[x + 1, y], [x + 1, y + 1], [x + 1, y + 1, -13], [x + 1, y, -13]], '#686c4e');
        const i = x + y * 31;
        drawPoly(quad(x, y, 1, 1), grass[Math.floor(random(i) * grass.length)], '#e5e4ba7a', .65);
        for (let j = 0; j < 8; j++) {
          const seed = i * 13 + j * 2;
          spot(x + random(seed), y + random(seed + 1), 0, .6 + random(seed + 4) * 1.8,
            j % 2 ? '#d0ce9829' : '#5e78492b', .42);
        }
      }
    }
  }

  function tree(x, y, i, scale = 1) {
    const size = (13 + random(i + 27) * 10) * scale;
    const crown = i % 5 === 0 ? ['#857e41', '#b2a653', '#ccbd6d'] : ['#536847', '#6e8351', '#8d9c59'];
    spot(x + .14, y + .1, 0, size * 1.12, '#55654739', .42);
    const center = project(x, y);
    context.fillStyle = '#81674c';
    context.fillRect(center.x - 1.8, center.y - size * 1.26, 3.6, size * 1.25);
    spot(x, y, size * .87, size * .76, crown[0], .82);
    spot(x - .13, y + .09, size * 1.12, size * .71, crown[1], .83);
    spot(x + .11, y - .12, size * 1.35, size * .65, crown[1]);
    spot(x - .10, y - .1, size * 1.46, size * .61, crown[2], .85);
    spot(x - .17, y - .12, size * 1.65, size * .37, '#ced09d55', .76);
  }

  function boxFaces(drawFace, x, y, w, h, bottom, top, colors, joined) {
    const roof = quad(x, y, w, h, top);
    const [, b, c, d] = roof;
    if (!joined?.front) drawFace([[x, y + h, bottom], [x + w, y + h, bottom], c, d], colors[0], '#49352636', .7);
    if (!joined?.right) drawFace([[x + w, y, bottom], [x + w, y + h, bottom], c, b], colors[1], '#49352636', .7);
    drawFace(roof, colors[2], joined ? undefined : '#49352636', .7);
  }

  function block(x, y, w, h, top, colors) {
    boxFaces(drawPoly, x, y, w, h, 0, top, colors);
  }

  function wallSurface(drawFace, wall, bottom, top, color) {
    const { side, at, start, end } = wall;
    const point = (along, z) => side === 'front' ? [along, at, z] : [at, along, z];
    drawFace([point(start, bottom), point(end, bottom), point(end, top), point(start, top)], color);
  }

  function windows(drawFace, wall, bottom, top, facade, night, entrance) {
    const { style, type, variant, trim, fine } = facade;
    const { width, panes } = facadeMaterials[style];
    const glass = style === 'glass';
    const height = glass ? 10 : type === 'library' ? 9 : type === 'dorm' ? 6 : 7;
    const rhythm = glass ? [3.5, 4, 3][variant.windows] : type === 'dorm' ? 3.8 : variant.windows === 1 ? 2.5 : 3;
    const count = Math.max(1, Math.floor((wall.end - wall.start) * rhythm));
    const spacing = (wall.end - wall.start) / count;
    const { side, at } = wall;
    const lit = 'rgba(255,225,158,' + night + ')';
    for (let z = bottom + (glass ? 2 : 4); z + height + .5 < top; z += glass ? 12 : 13) {
      for (let column = 0; column < count; column++) {
        const wide = variant.windows === 1 || (variant.windows === 2 && column % 2 === 0);
        const span = glass ? spacing * [.94, .88, .96][variant.windows] : Math.min(spacing * .77, width * (wide ? 1.27 : .94));
        const left = wall.start + (column + .5) * spacing - span / 2, right = left + span;
        if (entrance && z < 17 && left < entrance.x + entrance.width / 2 + .06 &&
            right > entrance.x - entrance.width / 2 - .06) continue;
        if (!glass) wallSurface(drawFace, { side, at, start: left - .02, end: right + .02 }, z - .6, z + height + .65, '#322e2c66');
        wallSurface(drawFace, { side, at, start: left, end: right }, z, z + height, trim);
        const pane = { side, at, start: left + .015, end: right - .015 };
        wallSurface(drawFace, pane, z + .72, z + height - .72, panes[side === 'right' ? 1 : 0]);
        if (night && (Math.floor(z) + column + Number(side === 'right')) % 3 !== 1) {
          wallSurface(drawFace, pane, z + .72, z + height - .72, lit);
        }
        if (glass && fine && !night) wallSurface(drawFace, pane, z + height * .65, z + height * .8, '#def4f16b');
        if (wide && !glass) {
          const middle = (left + right) / 2;
          wallSurface(drawFace, { side, at, start: middle - .01, end: middle + .01 }, z + .55, z + height - .55, trim);
        }
        if (!glass) wallSurface(drawFace, { side, at, start: left - .025, end: right + .025 }, z - .7, z + .4, trim);
      }
    }
  }

  function roofCourses(detail, ridge, eave, rows, color) {
    const at = (index, t) => ridge[index].map((value, axis) => value + (eave[index][axis] - value) * t);
    for (let row = 1; row <= rows; row++) {
      const t = row / (rows + 1);
      detail([at(0, t), at(1, t), at(1, t + .014), at(0, t + .014)], color);
    }
  }

  function buildingEntrance(detail, building, x, y, width, depth, facade) {
    const { style, type, variant, trim } = facade;
    const main = type === 'main';
    const hall = type === 'hall';
    const half = width / 2;
    const tall = style === 'stone' ? 18 : 15;
    const outline = (radius, top) => style === 'stone' ?
      [[x - radius, y, 4], [x + radius, y, 4], [x + radius, y, top - 4],
        [x + radius * .66, y, top - 1], [x, y, top], [x - radius * .66, y, top - 1], [x - radius, y, top - 4]] :
      [[x - radius, y, 4], [x + radius, y, 4], [x + radius, y, top], [x - radius, y, top]];
    if (main && depth > .02) {
      for (let step = 0; step < 3; step++) {
        boxFaces(detail, x - half - .12, y, width + .24, depth * (1 - step * .24),
          step * 1.35, (step + 1) * 1.35, ['#a99e87', '#918770', '#d8cbb2']);
      }
    }
    detail(outline(half + .045, tall + 1.5), trim);
    detail(outline(half, tall), hall || style === 'glass' ? '#426373' : '#403733', '#292b2c66', .6);
    if (hall || style === 'glass' || variant.entrance === 2) {
      detail([[x - .012, y, 4], [x + .012, y, 4], [x + .012, y, tall - 2], [x - .012, y, tall - 2]], trim);
    }
    if (style !== 'stone' && depth > .02) {
      const overhang = Math.min(depth, [.105, .16, .13][variant.entrance]);
      const canopy = facadeMaterials[style].canopy;
      boxFaces(detail, x - half - .075, y - .012, width + .15, overhang, tall, tall + (variant.entrance === 1 ? 2.7 : 1.6),
        [canopy, '#70675c', trim]);
    }
  }

  function pitchedRoof(surface, detail, rectangle, z, rise, colors, axis, hip, courses = 0) {
    const { x, y, w, h } = rectangle;
    const point = axis === 'x' ? (u, v, height) => [x + w * u, y + h * v, height] :
      (u, v, height) => [x + w * (1 - v), y + h * u, height];
    const a = point(0, 0, z), b = point(1, 0, z), c = point(1, 1, z), d = point(0, 1, z);
    const start = point(hip ? .22 : 0, .5, z + rise), end = point(hip ? .78 : 1, .5, z + rise);
    const trim = '#493d376e';
    surface([a, b, end, start], colors[0], trim);
    surface([start, end, c, d], colors[1], trim);
    if (hip) surface([a, start, d], colors[0], trim);
    surface([b, c, end], colors[2], trim);
    if (courses) {
      roofCourses(detail, [start, end], [d, c], courses, '#f4e3c54b');
      roofCourses(detail, [start, end], [a, b], courses, '#f4e3c54b');
    }
  }

  function buildingFaces(form, night = 0, fine = false) {
    const { group, building, plan, primary, height, exterior: style } = form;
    const { walls: colors, roof } = EXTERIORS[style];
    const { entry, frontWall, variant } = form;
    const facade = { style, type: building.type, variant, trim: colors[2], fine };
    const faces = [];
    const surface = (points, fill, stroke, thickness) => faces.push({ points, fill, stroke, thickness, solid: true });
    const detail = (points, fill, stroke, thickness) => faces.push({ points, fill, stroke, thickness, solid: false });
    const flat = (level, z, color) => {
      for (const { x, y, w, h } of level.roofs) surface(quad(x, y, w, h, z), color);
    };
    const floor = (level, bottom, top, topColor, main = false) => {
      for (const wall of level.walls) {
        const shade = colors[wall.side === 'front' ? 0 : 1];
        if (main && wall === frontWall && style === 'concrete') {
          const left = entry.x - entry.width / 2 - .13, right = entry.x + entry.width / 2 + .13;
          wallSurface(surface, { ...wall, end: left }, bottom, top, shade);
          wallSurface(surface, { ...wall, start: right }, bottom, top, shade);
          wallSurface(surface, { ...wall, start: left, end: right }, 18, top, shade);
          wallSurface(surface, { ...wall, at: wall.at - .18, start: left, end: right }, bottom, 18, '#4d4944');
          wallSurface(surface, { side: 'right', at: right, start: wall.at - .18, end: wall.at }, bottom, 18, colors[1]);
        } else {
          wallSurface(surface, wall, bottom, top, shade);
        }
        windows(detail, wall, bottom, top, facade, night, main && wall === frontWall ? entry : null);
      }
      if (topColor) flat(level, top, topColor);
    };
    const roofEdge = (level, z, tone, size = 1.6) => {
      for (const wall of level.walls) wallSurface(detail, wall, z - size, z, tone);
    };

    for (const wall of plan.walls) wallSurface(surface, wall, 0, 4, wall.side === 'front' ? '#c0b59d' : '#9d927e');
    flat(plan, 4, '#d4c7af');

    if (style === 'glass') {
      floor(plan, 4, height, roof[0], true);
      roofEdge(plan, height, '#c0d1d3', 2.5);
      for (let z = 16; z < height - 2; z += 12) roofEdge(plan, z, '#98bec390', 1);
      const { x, y, w, h } = primary;
      detail(quad(x + w * .08, y + h * [.18, .31, .63][variant.roof], w * .84, .04, height), '#d5e4e4');
    } else if (style === 'brick') {
      const eave = height * .83;
      floor(plan, 4, eave, null, true);
      roofEdge(plan, eave, '#e3b295', 1.8);
      for (const part of plan.roofs) {
        pitchedRoof(surface, detail, part, eave, 12 + Math.min(part.w, part.h) * 3.4,
          roof, part.w >= part.h ? 'x' : 'y', false, fine ? 5 : 0);
      }
      const { x, y, w, h } = plan.roofs.filter((part) => Math.abs(part.y + part.h - entry.y) < 1e-6 &&
        entry.x >= part.x && entry.x <= part.x + part.w).sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? primary;
      const count = variant.roof === 2 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const width = w * (count === 2 ? .25 : .33);
        const center = i === 0 ? entry.x : entry.x + w * .47;
        const left = Math.max(x + w * .03, Math.min(center - width / 2, x + w * .97 - width));
        const cross = { x: left, y: y + h * .49, w: width, h: h * .51 };
        pitchedRoof(surface, detail, cross, eave + .6, 11 + cross.w * 2.8, roof, 'y', false, fine ? 3 : 0);
      }
      roofEdge(plan, 9, '#ce9d7968', .8);
    } else if (style === 'stone') {
      const wings = height * .67;
      floor(plan, 4, wings, null, true);
      roofEdge(plan, wings, '#eee2c7', 2.5);
      for (const part of plan.roofs) {
        pitchedRoof(surface, detail, part, wings, 7.5, roof, part.w >= part.h ? 'x' : 'y', true, fine ? 4 : 0);
      }
      const towerW = Math.min(1.42, primary.w * .43);
      const towerH = Math.min(1.35, primary.h * .66);
      const tower = { x: primary.x + (primary.w - towerW) * (variant.roof === 1 ? .1 : .5),
        y: primary.y + (primary.h - towerH) * .52, w: towerW, h: towerH };
      const level = floorPlan([tower]);
      floor(level, wings + 2, height + 7, null);
      roofEdge(level, height + 7, '#eee2c7', 2.5);
      pitchedRoof(surface, detail, tower, height + 7, 12, roof, 'x', true, fine ? 3 : 0);
    } else {
      const podium = 4 + (height - 4) * .55;
      floor(plan, 4, podium, roof[0], true);
      roofEdge(plan, podium, '#a7a8a0', 2.2);
      const { x, y, w, h } = primary;
      const upper = variant.roof === 1 ?
        [insetRect(primary, w * .13, w * .12, h * .10, h * .36)] : [
          insetRect(primary, w * .10, w * .12, h * .10, h * .37),
          { x: x + w * (variant.roof === 2 ? .62 : .10), y: y + h * .39, w: w * .26, h: h * .45 },
        ];
      const level = floorPlan(upper);
      floor(level, podium, height, roof[0]);
      roofEdge(level, height, roof[2], 2.8);
      detail(quad(x + w * .26, y + h * .22, w * .13, h * .14, height), '#a1a59f');
      if (fine) detail(quad(x + w * .18, y + h * .33, w * .61, .02, height), '#c1c4bb8a');
    }
    const { recess } = entry;
    const entryDepth = (group.length === 1 ? .26 : .13) + recess;
    buildingEntrance(detail, building, entry.x, entry.y - recess, entry.width, Math.min(.28, entryDepth), facade);
    return faces;
  }

  function landscapeFountain(x, y, size) {
    block(x - size / 2, y - size / 2, size, size, 4, ['#a59a84', '#8f8573', '#d3c7ad']);
    const water = size * .74;
    drawPoly(quad(x - water / 2, y - water / 2, water, water, 4.2), '#669a9d');
    drawPoly([[x - .025, y, 5], [x + .025, y, 5], [x + .075, y, 12], [x, y, 16]], '#d9eef0');
    spot(x, y, 5, 4, '#d8eeea', .45);
  }

  function landscapeShelter(x, y, w, h, openRoof = false) {
    const wood = ['#896c51', '#705641', '#ba986c'];
    for (const dx of [.05, w - .12]) {
      for (const dy of [.06, h - .13]) block(x + dx, y + dy, .07, .07, 21, wood);
    }
    if (openRoof) {
      for (let i = 0; i < 5; i++) boxFaces(drawPoly, x + w * i / 5, y, w * .10, h, 20, 23, wood);
    } else {
      boxFaces(drawPoly, x, y, w, h, 20, 23, ['#857862', '#6b6352', '#a8aa8b']);
      drawPoly(quad(x + .06, y + .05, w - .12, h - .10, 25), '#587b75', '#486963');
    }
  }

  function plaza(building, level) {
    const { x, y, id } = building;
    drawPoly(quad(x + .08, y + .08, 2.84, 1.84), '#cbc1ac', '#8f886f');
    drawPoly(quad(x + .20, y + .20, 2.60, 1.60), '#e4dbca', '#ae9d81');
    for (const dx of [.58, 1.02, 1.5, 1.98, 2.42]) drawPoly(quad(x + dx, y + .22, .016, 1.56), '#b6a793');
    for (const dy of [.62, 1, 1.38]) drawPoly(quad(x + .22, y + dy, 2.56, .016), '#b6a793');
    drawPoly([[x + 1.50, y + .49], [x + 2.02, y + 1], [x + 1.50, y + 1.51], [x + .98, y + 1]], '#b78e73');
    drawPoly([[x + 1.50, y + .65], [x + 1.86, y + 1], [x + 1.50, y + 1.35], [x + 1.14, y + 1]], '#f2e3c8');
    if (level >= 2) {
      for (const dx of [.26, 2.39]) {
        block(x + dx, y + .67, .35, .65, 5, ['#9b8a71', '#83725d', '#6d8a56']);
        tree(x + dx + .18, y + .91, id + Math.round(dx * 10));
      }
    }
    if (level >= 3) landscapeFountain(x + 1.50, y + 1.10, .63);
    if (level >= 4) {
      block(x + .87, y + .16, 1.26, .45, 4, ['#9c8a72', '#8a795f', '#c2ad8b']);
      block(x + 1.04, y + .18, .92, .31, 8, ['#a28e75', '#8d785e', '#d8c39d']);
    }
    if (level >= 5) landscapeShelter(x + .91, y + .16, 1.18, .47);
  }

  function mergedLandscape(group, day) {
    const { surfaces, features } = landscapePlan(group);
    const colors = { grass: '#90ad61', stone: '#ddd2b8', soil: '#68513f', rim: '#d1b493', border: '#a99978',
      path: '#e0d7c3', water: '#648f8d', deck: '#ae8057' };
    for (const { x, y, w, h, kind, round } of surfaces) {
      const shape = round ? Array.from({ length: 20 }, (_, i) =>
        [x + w / 2 * Math.cos(i * Math.PI / 10), y + h / 2 * Math.sin(i * Math.PI / 10)]) :
        quad(x - w / 2, y - h / 2, w, h);
      drawPoly(shape, colors[kind], colors[kind], .6);
    }
    for (const { owner, kind, x, y, scale, index, angle } of features.sort(buildingOrder)) {
      if (kind === 'bloom') {
        const height = 3 + 9 * scale;
        const color = bloomColor(index, seasonAt(day));
        spot(x, y, 3, 7 * scale, '#326047', .72);
        for (let i = 0; i < 6; i++) {
          const a = angle + i * Math.PI / 3;
          const dx = Math.cos(a) * scale, dy = Math.sin(a) * scale;
          spot(x + dx * .1, y + dy * .1, 4, 3 * scale, i % 2 ? '#669c42' : '#92ba4b', .7);
        }
        for (let i = 0; i < 6; i++) {
          const a = angle + i * Math.PI / 3;
          spot(x + .06 * scale * Math.cos(a), y + .06 * scale * Math.sin(a), height, 2.6 * scale, color, .8);
        }
        spot(x, y, height + scale, 1.7 * scale, '#ffbf31', .8);
        spot(x + .11 * scale, y + .07 * scale, height - 2 * scale, 2 * scale, '#fff1bf', .85);
      }
      if (kind === 'island') spot(x, y, 1, 12, '#9da96c', .55);
      if (kind === 'tree' || kind === 'island') tree(x, y, owner.id, scale);
      if (kind === 'fountain') landscapeFountain(x, y, .76);
      if (kind === 'flowers') {
        for (const j of [-1, 0, 1]) spot(x + j * .1, y, 3, 3, j ? '#e17665' : '#f6c267', .8);
      }
      if (kind === 'bench') block(x - .27, y - .08, .54, .16, 5, ['#896c51', '#705641', '#ba986c']);
      if (kind === 'shelter') landscapeShelter(x - .32, y - .2, .64, .4);
    }
  }

  function landscaping(building, spec) {
    const { x, y } = building;
    const level = building.level ?? 1;
    if (building.type === 'shuttleStop') {
      drawPoly(quad(x + .08, y + .25, .84, .75), '#d9d2be', '#908b7c');
      drawPoly(quad(x + .2, y + .79, .6, .17), '#e6ca76');
      block(x + .18, y + .42, .57, .06, 10, ['#557479', '#3d585c', '#8dadae']);
      block(x + .2, y + .42, .045, .32, 9, ['#557479', '#3d585c', '#8dadae']);
      boxFaces(drawPoly, x + .12, y + .38, .7, .43, 9, 11, ['#315d62', '#23454b', '#6b9598']);
      block(x + .82, y + .8, .045, .045, 13, ['#655f51', '#50493e', '#a49b85']);
      boxFaces(drawPoly, x + .76, y + .78, .16, .085, 10, 14, ['#e0ba5c', '#b89243', '#f0d485']);
      return;
    }
    if (building.type === 'parking') {
      drawPoly(quad(x + .06, y + .06, 1.88, 1.88), '#5b6265', '#92989a');
      drawPoly(quad(x + 1.13, y + .91, .74, 1.09), '#666f72');
      for (let i = 0; i < 3; i++) {
        for (const left of [x + .15, x + 1.14]) {
          const top = y + .17 + i * .25;
          drawPoly(quad(left, top, .71, .018), '#eee8db');
          drawPoly(quad(left, top, .018, .21), '#eee8db');
        }
      }
      return;
    }
    if (building.type === 'plaza') {
      plaza(building, level);
      return;
    }
    drawPoly(quad(x + .08, y + .08, spec.width - .16, spec.height - .16), '#d6cc9b', '#c1ab7e');
    if (building.type === 'lake') {
      const shore = [[.39, .48], [.83, .26], [2.23, .27], [2.7, .64], [2.73, 1.23], [2.35, 1.67],
        [.85, 1.72], [.3, 1.4], [.25, .88]];
      drawPoly(shore.map(([dx, dy]) => [x + dx, y + dy]), '#648f8d', '#426661', 2);
      for (let i = 0; i < 7 + level * 2; i++) {
        spot(x + .5 + random(i * 2) * 1.85, y + .52 + random(i * 2 + 1) * .8, 0, 4 + i % 4, '#afd5c33b', .16);
      }
      for (let i = 0; i < 3; i++) spot(x + .35 + i * .40, y + 1.55, 1, 2.8, '#7a8b4a', .55);
      if (level >= 2) {
        drawPoly(quad(x + .31, y + 1.70, 2.38, .18), '#b99367', '#8c7554');
        block(x + .52, y + 1.64, .42, .13, 6, ['#9b7453', '#806045', '#c2a075']);
      }
      if (level >= 3) {
        block(x + 2.05, y + 1.04, .37, .72, 4, ['#9b7453', '#806045', '#c2a075']);
        for (const dy of [1.17, 1.35, 1.53]) drawPoly(quad(x + 2.05, y + dy, .37, .02, 4.1), '#927354');
      }
      if (level >= 4) {
        drawPoly([[x + .67, y + .91], [x + .87, y + .64], [x + 1.34, y + .68], [x + 1.55, y + 1.03],
          [x + 1.27, y + 1.25], [x + .86, y + 1.21]], '#9da96c', '#c9c798');
        tree(x + 1.10, y + .93, building.id);
      }
      if (level >= 5) landscapeShelter(x + 2.00, y + 1.08, .48, .53);
      return;
    }
    const bed = level >= 3 ? .37 : .66;
    for (const dx of [.20, 1.8 - bed]) {
      for (const dy of [.20, 1.8 - bed]) {
        if (level >= 2) block(x + dx, y + dy, bed, bed, 4, ['#9b8a71', '#83725d', '#80965b']);
        else drawPoly(quad(x + dx, y + dy, bed, bed), '#80965b', '#67794f');
        for (let i = 0; i < 4; i++) {
          spot(x + dx + .08 + random(i * 3) * (bed - .16), y + dy + .08 + random(i * 3 + 1) * (bed - .16), level >= 2 ? 6 : 2,
            2.1, ['#e9c77f', '#c68177', '#e7d7a0'][i % 3], .72);
        }
      }
    }
    if (level >= 3) landscapeShelter(x + .62, y + .17, .76, .44, true);
    if (level >= 4) landscapeFountain(x + 1, y + 1, .33);
    else {
      spot(x + 1, y + 1, 1, 9, '#a6a481', .53);
      spot(x + 1, y + 1, 2, 5, '#84a197', .52);
    }
    if (level >= 5) landscapeShelter(x + .62, y + 1.45, .76, .38, true);
  }

  function construction(building, spec) {
    const x = building.x, y = building.y;
    const w = spec.width, h = spec.height;
    drawPoly(quad(x + .05, y + .05, w - .10, h - .10), '#bb9d71');
    block(x + .26, y + .25, w - .53, h - .49, 10, ['#9e9986', '#777a6d', '#c9c1a9']);
    block(x + .44, y + .37, .13, .13, 46, ['#b28144', '#96683d', '#d1a254']);
    drawPoly([[x + .42, y + .37, 45], [x + w - .15, y + .37, 45],
      [x + w - .15, y + .37, 49], [x + .42, y + .37, 49]], '#c18e49');
    drawPoly([[x + w - .39, y + .37, 45], [x + w - .36, y + .37, 45],
      [x + w - .36, y + .37, 26], [x + w - .39, y + .37, 26]], '#594b36');
    for (let i = 0; i < 3; i++) {
      block(x + .22 + i * .22, y + h - .42, .17, .24, 5 + i, ['#866447', '#73523c', '#c19b68']);
    }
    const fence = '#ede2bf';
    drawPoly([[x + .05, y + h - .06], [x + w - .06, y + h - .06],
      [x + w - .06, y + h - .06, 7], [x + .05, y + h - .06, 7]], fence, '#958469');
    drawPoly([[x + w - .06, y + .05], [x + w - .06, y + h - .06],
      [x + w - .06, y + h - .06, 7], [x + w - .06, y + .05, 7]], '#cfbd98', '#958469');
  }

  function drawPaving(paving, driveways, owns) {
    const tiles = new Map(paving.map((cell) => [cellKey(cell), cell]));
    for (const { x, y, w, h, color } of walkwayPlan(paving))
      drawPoly(quad(x, y, w, h), color, color, .35);
    for (const cell of paving) {
      const { x, y, walk, road } = cell;
      if (!road) continue;
      const width = .68;
      const inset = (1 - width) / 2;
      const color = '#566064';
      const gate = roadGate(x, y, tiles, owns);
      const links = adjacentCells(x, y).map((next) => {
        const other = tiles.get(cellKey(next));
        return !!other?.road || (gate && next.x === x + gate.dx && next.y === y + gate.dy) ||
          (next.y === y - 1 && driveways.has(cellKey(cell)));
      });
      drawPoly(quad(x + inset, y + inset, width, width), color);
      if (links[0]) drawPoly(quad(x + .5, y + inset, .5, width), color);
      if (links[1]) drawPoly(quad(x, y + inset, .5, width), color);
      if (links[2]) drawPoly(quad(x + inset, y + .5, width, .5), color);
      if (links[3]) drawPoly(quad(x + inset, y, width, .5), color);
      if (walk) {
        for (const [left, top, w, h] of crossingStripes(x, y, tiles))
          drawPoly(quad(left, top, w, h), '#fff4db');
      } else {
        const horizontal = Number(links[0]) + Number(links[1]);
        const vertical = Number(links[2]) + Number(links[3]);
        if (horizontal || vertical) {
          drawPoly(horizontal >= vertical ? quad(x + .36, y + .485, .28, .03) : quad(x + .485, y + .36, .03, .28), '#d6cf9f');
        }
      }
    }
    // Carry the footpath up to each crossing's road edge.
    for (const { x, y, walk, road } of paving) {
      if (!walk || !road) continue;
      for (const { x: column, y: row } of adjacentCells(x, y)) {
        const next = tiles.get(cellKey({ x: column, y: row }));
        if (!next?.walk || next.road) continue;
        const margin = (1 - walkwayWidth) / 2;
        if (column !== x) drawPoly(quad(x + (column < x ? 0 : .84), y + margin, .16, walkwayWidth), '#eadac0');
        else drawPoly(quad(x + margin, y + (row < y ? 0 : .84), walkwayWidth, .16), '#eadac0');
      }
    }
  }

  function drawTerrain(grid, owns, dpr, paving, driveways) {
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = context.createLinearGradient(0, 0, width, height);
    sky.addColorStop(0, '#a6af84');
    sky.addColorStop(1, '#c0c39b');
    context.fillStyle = sky;
    context.fillRect(0, 0, width, height);
    context.translate(transform.x, transform.y);
    context.scale(transform.scale, transform.scale);
    for (let i = 0; i < 290; i++) {
      spot(-4 + random(i * 7 + 3) * 21, -4 + random(i * 7 + 4) * 16, 0,
        1 + random(i * 7 + 5) * 5, i % 2 ? '#d5d6a223' : '#73865529', .43);
    }
    const adapt = ([x, y]) => [(grid.left ?? 0) + extendTerrain(x, GRID.width, grid.width),
      (grid.top ?? 0) + extendTerrain(y, GRID.height, grid.height)];
    for (const path of paths) drawPoly(path.map(adapt), '#cebd98', '#b1a17b');
    ground(grid, owns);
    drawPaving(paving, driveways, owns);
    for (const [index, location] of trees.entries()) tree(...adapt(location), index);
  }

  function drawStudent(student) {
    const { x, y, id, direction, stride, door, opacity = 1 } = student;
    const shirts = ['#275774', '#9b423e', '#735774', '#d5a348', '#41624c', '#e0e8db'];
    const skin = ['#e4b98a', '#9a6547', '#c48a64'];
    const step = Math.sin(stride) * 2;
    const foot = project(x, y);
    context.save();
    context.globalAlpha = opacity;
    const rise = door ? 4 * Math.max(0, 1 - (y - door.y) / .26) : 0;
    context.translate(foot.x, foot.y - rise);
    context.scale(studentScale, studentScale);
    context.translate(-foot.x, -foot.y);
    spot(x, y, 0, 4.7, '#31392159', .42);
    context.beginPath();
    context.moveTo(foot.x - 2 - step, foot.y);
    context.lineTo(foot.x - 1.6, foot.y - 5.8);
    context.lineTo(foot.x + 1.6, foot.y - 5.8);
    context.lineTo(foot.x + 2 + step, foot.y);
    context.lineWidth = 2;
    context.strokeStyle = '#343a42';
    context.stroke();
    spot(x, y, 9.1, 3.6, shirts[id % shirts.length], 1.25);
    context.beginPath();
    context.moveTo(foot.x - direction * 1.9, foot.y - 11.5);
    context.lineTo(foot.x - direction * (2.9 + step * .5), foot.y - 6.6);
    context.lineWidth = 2;
    context.strokeStyle = '#35404b';
    context.stroke();
    spot(x, y, 14.3, 2.7, skin[id % skin.length], 1.04);
    spot(x, y, 16.1, 2.35, '#45362e', .65);
    context.restore();
  }

  function drawVehicle({ x, y, dx, dy, shuttle, intercampus, size, color, roof, rise, kind }) {
    const long = size ?? .58;
    const short = shuttle ? .25 : .22;
    const horizontal = Math.abs(dx) > Math.abs(dy);
    const w = horizontal ? long : short, h = horizontal ? short : long;
    const height = shuttle ? 6.8 : 3.6;
    const body = intercampus ? ['#bf903d', '#886128', '#e8c778'] :
      [color, '#445060', color];
    drawPoly(quad(x - w / 2 - .025, y - h / 2, w + .067, h + .04), '#3435355e');
    block(x - w / 2, y - h / 2, w, h, height, body);
    if (!shuttle) {
      const shift = kind === 'pickup' ? .07 : 0;
      const cw = horizontal ? w * roof : w * .9, ch = horizontal ? h * .9 : h * roof;
      boxFaces(drawPoly, x + dx * shift - cw / 2, y + dy * shift - ch / 2, cw, ch,
        height, height + rise * 26, ['#536674', '#3d5160', color]);
      if (kind === 'taxi') drawPoly(quad(x - .05, y - .05, .1, .1, height + rise * 26), '#fff9e4');
    }
  }

  function drawStreetlight({ x, y, night }) {
    const lampY = y - .14;
    if (night > 0) {
      spot(x + .04, lampY - .08, 0, 15, `rgba(255,218,134,${.24 * night})`, .46);
      spot(x, lampY, 27, 6, `rgba(255,221,137,${.42 * night})`, .83);
    }
    spot(x, y, 0, 4, '#34434360', .45);
    block(x - .026, y - .026, .052, .052, 28, ['#515d5c', '#353f42', '#899695']);
    boxFaces(drawPoly, x - .026, lampY - .05, .067, .21, 27, 29, ['#414d4d', '#353f42', '#788582']);
    spot(x, lampY - .022, 27, 2.7, night > .2 ? '#ffe39c' : '#d8d8be', .65);
  }

  function drawBanner({ x, y }) {
    const edge = x - .24;
    spot(x, y, 0, 4, '#34434360', .45);
    block(x - .025, y - .025, .05, .05, 26, ['#716c5e', '#504d45', '#bca576']);
    boxFaces(drawPoly, edge - .023, y - .018, .29, .036, 23, 24.5, ['#b69355', '#806038', '#dcc185']);
    drawPoly([[edge, y, 23], [x - .03, y, 23], [x - .03, y, 10],
      [x - .135, y, 6], [edge, y, 10]], '#913b4d', '#592337', .8);
    drawPoly([[x - .135, y, 20], [x - .08, y, 16], [x - .135, y, 12],
      [x - .19, y, 16]], '#f3d38b');
  }

  function draw(state, { grid = GRID, owns = (x, y) => x < grid.width && y < grid.height,
    parcels = [], zoom = 1, pan = { x: 0, y: 0 }, selected = null, preview = null, planned = [], cursor = null,
    selectedIds = [selected], walkers = [], vehicles = [], paving = [], pavingPreview = null, landRevision,
    night = 0, sunset = 0 } = {}) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(rect.width * dpr), pixelHeight = Math.round(rect.height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    width = rect.width;
    height = rect.height;
    const { left = 0, top = 0 } = grid;
    const span = grid.width + grid.height;
    const scale = Math.min(width / (span * halfWidth + 290), height / (span * halfHeight + 206)) * zoom;
    transform = {
      x: width / 2 - ((grid.width - grid.height) / 2 + left - top) * halfWidth * scale + pan.x,
      y: height / 2 - (span / 2 + left + top) * halfHeight * scale + pan.y,
      scale,
    };
    const buildings = [...(state?.buildings ?? [])].sort(buildingOrder);
    const driveways = new Set(buildings.filter((building) => FACILITIES[building.type].group === 'transport' && building.completeDay <= state.day)
      .map((building) => cellKey(transportEntrance(building))));
    if (terrainContext && landRevision !== undefined) {
      const key = [landRevision, [...driveways].join(';'), left, top, grid.width, grid.height, width, height, dpr, zoom, pan.x, pan.y].join(':');
      if (key !== terrainKey) {
        terrainCanvas.width = pixelWidth;
        terrainCanvas.height = pixelHeight;
        context = terrainContext;
        drawTerrain(grid, owns, dpr, paving, driveways);
        context = mainContext;
        terrainKey = key;
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.drawImage(terrainCanvas, 0, 0, width, height);
      context.translate(transform.x, transform.y);
      context.scale(scale, scale);
    } else {
      drawTerrain(grid, owns, dpr, paving, driveways);
    }
    for (const parcel of parcels) {
      drawPoly(quad(parcel.x, parcel.y, parcel.size, parcel.size),
        parcel.selected ? '#bc6347bc' : '#e8d8ada6',
        parcel.selected ? '#fff0c6' : '#826849', parcel.selected ? 2.5 : 1.5);
    }
    let traffic = walkers.map((person) => ({ ...person, draw: drawStudent }))
      .concat(vehicles.map((vehicle) => ({ ...vehicle, draw: drawVehicle })));
    for (const { x, y, streetlight, banner } of paving) {
      if (streetlight) traffic.push({ x: x + .1, y: y + .9, night, height: 29, draw: drawStreetlight });
      if (banner) traffic.push({ x: x + .9, y: y + .1, height: 26, draw: drawBanner });
    }
    traffic.sort(buildingOrder);
    const selection = new Set(selectedIds);
    const fine = zoom >= 1.4 && TILE_WIDTH * scale >= 48;
    for (const building of buildings) {
      const { x, y } = building;
      const spec = buildingSpec(building);
      drawPoly(quad(x + .13, y + .15, spec.width, spec.height), '#50614645');
    }
    if (selection.size) drawSelection(buildings.filter(({ id }) => selection.has(id)));
    const bridges = footbridges(buildings, state?.day);
    for (const form of buildingForms(buildings, state?.day)) {
      const { building, plan, right, front } = form;
      const spec = buildingSpec(building);
      if (building.completeDay > state.day) construction(building, spec);
      else if (!plan && (form.group.length > 1 || ['forest', 'flowerbed'].includes(building.type))) mergedLandscape(form.group, state.day);
      else if (!plan) {
        rotatedPlot = building.rotation ? building : null;
        landscaping(building, FACILITIES[building.type]);
        rotatedPlot = null;
      } else {
        const faces = buildingFaces(form, night, fine);
        if (traffic.length) {
          const solids = faces.filter(({ solid }) => solid)
            .map(({ points }) => points.map(([x, y, z]) => project(x, y, z)));
          traffic = traffic.filter((traveler) => {
            if (traveler.door?.id === building.id || traveler.x >= right || traveler.y >= front) return true;
            const top = traveler.height ?? (traveler.draw === drawStudent ? 16 * studentScale : 7);
            const silhouette = [0, top / 2, top].map((z) => project(traveler.x, traveler.y, z));
            if (!silhouette.some((point) => solids.some((face) => containsPoint(face, point)))) return true;
            traveler.draw(traveler);
            return false;
          });
        }
        for (const { points, fill, stroke, thickness } of faces) {
          drawPoly(points, fill, stroke, thickness);
        }
        for (const member of form.group) {
          for (const [x, y, w, h] of bridges.get(member) ?? []) {
            boxFaces(drawPoly, x, y, w, h, 6, 16, ['#57768a', '#405a6a', '#cac3b4']);
          }
        }
      }
    }
    for (const building of buildings) if (building.rotation && buildingSpec(building).group !== 'landscape') drawDirection(building);
    for (const traveler of traffic) traveler.draw(traveler);
    if (sunset > 0 || night > 0) {
      context.save();
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (sunset > 0) {
        const light = context.createLinearGradient(width * .12, 0, width * .8, height * .85);
        light.addColorStop(0, `rgba(255,176,96,${.55 * sunset})`);
        light.addColorStop(.46, `rgba(239,130,93,${.35 * sunset})`);
        light.addColorStop(1, `rgba(185,105,126,${.15 * sunset})`);
        context.fillStyle = light;
        context.fillRect(0, 0, width, height);
      }
      if (night > 0) {
        context.fillStyle = 'rgba(15, 28, 62, ' + night * .58 + ')';
        context.fillRect(0, 0, width, height);
      }
      context.restore();
    }
    for (const site of planned) {
      const spec = buildingSpec(site);
      drawPoly(quad(site.x, site.y, spec.width, spec.height), '#3388cbbf', '#e0f5ff', 2.2);
      drawDirection(site);
    }
    if (pavingPreview) {
      const fill = pavingPreview.ok ? (pavingPreview.remove ? '#eac48496' : '#cde7b5a8') : '#c85d55a8';
      for (const { x, y } of pavingPreview.cells) drawPoly(quad(x, y, 1, 1), fill, '#fff3ce', 1.5);
    } else if (preview) {
      const spec = buildingSpec(preview);
      drawPoly(quad(preview.x, preview.y, spec.width, spec.height),
        preview.ok ? '#fff4c17a' : '#bf554c84', preview.ok ? '#fff6d6' : '#7e2723', 2.2);
      drawDirection(preview);
    } else if (cursor) {
      drawPoly(quad(cursor.x, cursor.y, 1, 1), '#fff7db59', '#fff4d1', 1.7);
    }
  }

  function marker(building, day) {
    return groupMarker([building], day);
  }

  function groupMarker(buildings, day) {
    const form = buildingForm(buildings, day);
    const { building, plan } = form;
    if (!plan) {
      const { width, height, group } = buildingSpec(building);
      const elevation = group === 'landscape' ? 20 + ((building.level ?? 1) - 1) * 5 : 17;
      return screen(building.x + width / 2, building.y + height / 2, building.completeDay > day ? 45 : elevation);
    }
    let left = Infinity, right = -Infinity, top = Infinity;
    for (const { solid, points } of buildingFaces(form)) {
      if (!solid) continue;
      for (const [x, y, z] of points) {
        const point = screen(x, y, z);
        left = Math.min(left, point.x);
        right = Math.max(right, point.x);
        top = Math.min(top, point.y);
      }
    }
    return { x: (left + right) / 2, y: top - 6 };
  }

  function parcelCenter(parcel, size) {
    return screen(parcel.x + size / 2, parcel.y + size / 2);
  }

  function structureAt(state, clientX, clientY) {
    const point = local(clientX, clientY);
    const forms = buildingForms(state.buildings, state.day).reverse();
    return forms.find((form) => {
      const { building, plan } = form;
      const spec = buildingSpec(building);
      if (plan) {
        return buildingFaces(form).some(({ solid, points }) =>
          solid && containsPoint(points.map(([x, y, z]) => project(x, y, z)), point));
      }
      if (form.group.length > 1) {
        const tile = inverse(point);
        return plotRectangles(form.group).some(({ x, y, w, h }) =>
          tile.x >= x && tile.y >= y && tile.x < x + w && tile.y < y + h);
      }
      const top = building.completeDay > state.day ? 16 : 0;
      for (let z = 0; z <= top; z += 4) {
        const tile = inverse(point, z);
        if (tile.x >= building.x && tile.y >= building.y &&
          tile.x < building.x + spec.width && tile.y < building.y + spec.height) return true;
      }
      return false;
    })?.building;
  }

  return { draw, cell, marker, groupMarker, parcelCenter, structureAt };
}
