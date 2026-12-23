import { buildingSpec } from './catalog.js';
import { gameDate } from './game.js';

export function seasonAt(day) {
  return Math.floor(((gameDate(day).month + 9) % 12) / 3);
}

export function site(building, day) {
  const { width, height, group } = buildingSpec(building);
  const level = building.level ?? 1;
  const tall = ['main', 'dorm', 'hospital'].includes(building.type);
  const works = building.completeDay > day;
  const stone = building.exterior === 'stone' && building.type === 'main';
  const tower =
    {
      main: 13,
      hospital: 7,
      administration: 7,
      union: 5,
      extensionCenter: 9,
      partnershipCenter: 9,
      social: 6,
      law: 6,
      business: 8,
      science: 11,
      engineering: 10,
      information: 2,
      health: 5,
      arts: 4,
      education: 5,
    }[building.type] ?? 2;
  const cap = { brick: 6, stone: 8 }[building.exterior] ?? 0;
  const rise = works
    ? 0.45
    : group === 'landscape'
      ? 0.42
      : group === 'transport'
        ? 0.26
        : stone
          ? 1.43 + (level - 1) * 0.15 + Number(tall) * 0.12
          : (3 + Number(tall) + level - 1) * 0.251 + Math.max(cap, tower) * 0.055 + 0.045;
  return { x: building.x + width / 2, z: building.y + height / 2, width, height, group, level, tall, works, rise };
}

// Project the shell (38 by 16 model units on a 41 by 24 plot) onto the shared edge.
// A quarter turn exchanges the shallow side setback and the deeper entrance setback.
export function wallJoint({ first, second, side }) {
  const right = side === 'right';
  const axis = right ? 'y' : 'x', size = right ? 'height' : 'width';
  const from = Math.max(first[axis], second[axis]);
  const to = Math.min(first[axis] + buildingSpec(first)[size], second[axis] + buildingSpec(second)[size]);
  const wings = [first, second].map(building => {
    const { width, height } = buildingSpec(building);
    const across = right ? height : width;
    const along = right ? width : height;
    const lateral = Boolean(building.rotation % 2) !== right;
    const start = right ? building.y : building.x;
    const inset = Math.min(across * (lateral ? 4 / 24 : 1.5 / 41), (to - from) / 6);
    // Concrete upper floors step back on alternate sides.
    const concrete = (building.exterior ?? 'concrete') === 'concrete';
    const reach = along * (lateral ? (concrete ? 6 / 41 : 2 / 41) : 5 / 24);
    return { building, start: start + inset, end: start + across - inset, reach, lateral };
  });
  const start = Math.max(...wings.map(w => w.start));
  const end = Math.min(...wings.map(w => w.end));
  return { right, seam: right ? second.x : second.y, start, end, from, to, wings };
}

export function sceneKey(buildings, day, options) {
  const { grid, landRevision, paving } = options;
  return [
    grid.left ?? 0, grid.top ?? 0,
    grid.width,
    grid.height,
    landRevision,
    seasonAt(day),
    ...paving.map((p) => [p.streetlight, p.banner].join(',')),
    ...buildings.map((b) =>
      [
        b.id,
        b.type,
        b.x,
        b.y,
        b.rotation,
        b.footprintHeight,
        b.level,
        b.exterior,
        b.completeDay <= day,
        !!b.maintenance,
        !!b.upgrade,
      ].join(','),
    ),
  ].join('|');
}
