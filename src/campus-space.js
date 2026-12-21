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
