import { buildingSpec } from './catalog.js';

// Stagger two low rows in front of a small tree. Upgrades fill the gaps.
const flowerSpots = [[-.29, .76], [0, .76], [.29, .76], [-.19, .57], [.19, .57],
  [0, .57], [-.145, .76], [.145, .76], [.33, .57]];
const petals = [
  ['#ff4876', '#fff4d6', '#ff97bd'],
  ['#f45d49', '#ffcf46', '#ffefe1'],
  ['#f28c32', '#ffc543', '#b95368'],
  ['#f8f5ec', '#ce4051', '#e2edf5'],
];
export function bloomColor(index, season = 0) {
  return petals[season][index % 3];
}

// Leave four small clearings that fill in as the forest matures.
function forestTrees(owner, features) {
  const level = owner.level ?? 1;
  const slots = [0, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 15, 6, 9, 1, 14];
  for (const slot of slots.slice(0, 11 + level)) {
    const seed = owner.x * 73 + owner.y * 37 + slot * 19;
    const x = owner.x + .25 + (slot % 4) * .5 + .075 * Math.sin(seed * 3);
    const y = owner.y + .25 + Math.floor(slot / 4) * .5 + .075 * Math.cos(seed * 5);
    const scale = 1.16 + .24 * Math.sin(seed * 7) + .08 * (level - 1);
    features.push({ owner, kind: 'tree', x, y, scale });
  }
}

// Work in campus coordinates so staggered, rotated and L-shaped plots share only
// the ground they actually occupy. Both renderers consume the same layout.
export function landscapePlan(group) {
  const type = group[0].type;
  const lake = type === 'lake', garden = type === 'garden';
  const cells = new Map(), surfaces = [], features = [], edges = [];
  for (const owner of group) {
    const { width, height } = buildingSpec(owner);
    for (let x = owner.x; x < owner.x + width; x++) {
      for (let y = owner.y; y < owner.y + height; y++) cells.set(x + ',' + y, { x, y, owner });
    }
  }
  const has = (x, y) => cells.has(x + ',' + y);
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const centerX = group.reduce((sum, b) => sum + b.x + buildingSpec(b).width / 2, 0) / group.length;
  const centerY = group.reduce((sum, b) => sum + b.y + buildingSpec(b).height / 2, 0) / group.length;
  let focus;
  for (const { x, y, owner } of cells.values()) {
    const cx = x + .5, cy = y + .5;
    const patch = (kind, x, y, w, h, round = false) => surfaces.push({ owner, kind, x, y, w, h, round });
    const feature = (kind, x, y) => features.push({ owner, kind, x, y });
    const level = owner.level ?? 1;
    patch(type === 'plaza' ? 'stone' : 'grass', cx, cy, 1, 1);
    const outside = directions.filter(([dx, dy]) => !has(x + dx, y + dy));
    for (const [dx, dy] of outside) {
      edges.push({ x: cx + dx / 2, y: cy + dy / 2, dx, dy });
      if (!lake) patch(type === 'flowerbed' ? 'rim' : 'border', cx + dx * .46, cy + dy * .46, dx ? .08 : 1, dy ? .08 : 1);
    }
    if (type === 'flowerbed') {
      const left = has(x - 1, y) ? 0 : .1;
      const right = has(x + 1, y) ? 0 : .1;
      patch('soil', cx + (left - right) / 2, y + .665, 1 - left - right, .41);
      const bias = Math.sin(x * 73 + y * 37 + 1);
      features.push({ owner, kind: 'tree', x: cx + .17 * bias, y: y + .29,
        scale: .73 + .06 * bias + .025 * (level - 1) });
      flowerSpots.slice(0, 4 + level).forEach(([dx, dy], index) => {
        const seed = x * 73 + y * 37 + index * 19;
        features.push({ owner, kind: 'bloom', index: index + Math.abs(x + 2 * y) % 3,
          x: cx + dx + .01 * Math.sin(seed * 3), y: y + dy + .012 * Math.cos(seed * 5),
          scale: .46 + .035 * Math.sin(seed * 7), angle: seed * 2.4 });
      });
      continue;
    }
    if (type === 'forest') continue;
    if (lake) {
      // Rounded banks and a continuous sheet across every shared edge.
      if (!outside.length) patch('water', cx, cy, 1, 1);
      else {
        patch('water', cx, cy, .68, .68, true);
        for (const [dx, dy] of directions) {
          if (has(x + dx, y + dy)) patch('water', cx + dx / 4, cy + dy / 4, dx ? .5 : .68, dy ? .5 : .68);
        }
        for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
          if (has(x + dx, y) && has(x, y + dy) && has(x + dx, y + dy))
            patch('water', cx + dx / 4, cy + dy / 4, .5, .5);
        }
      }
    } else if (garden) {
      // Paths run around the perimeter and continue across internal seams.
      for (const [dx, dy] of directions) {
        const next = cells.get((x + dx) + ',' + (y + dy));
        if (next && (next.owner !== owner || outside.length || directions.some(([u, v]) => !has(x + dx + u, y + dy + v))))
          patch('path', cx + dx * .2, cy + dy * .2, dx ? .6 : .2, dy ? .6 : .2);
      }
    }
    if (outside.length) {
      const ax = outside.reduce((s, [dx]) => s + dx, 0);
      const ay = outside.reduce((s, [, dy]) => s + dy, 0);
      const px = cx + ax * .27, py = cy + ay * .27;
      if (outside.length === 2) feature('tree', px, py);
      else if (garden || (!lake && level >= 2)) feature('flowers', px, py);
      else if (lake && level >= 2) patch('deck', cx + ax * .15, cy + ay * .15, ax ? .7 : .24, ay ? .7 : .24);
    }
  }
  // Center the fountain on a joint only if all four supporting cells exist.
  if (type === 'plaza' || (garden && group.some(b => b.level >= 3))) {
    // Keep one-cell connections open even if the group's center is in the neck.
    let best = Infinity;
    for (const { owner, x, y } of cells.values()) {
      if (!has(x - 1, y) || !has(x, y - 1) || !has(x - 1, y - 1)) continue;
      const distance = Math.hypot(x - centerX, y - centerY);
      if (distance < best) {
        best = distance;
        focus = { owner, x, y };
      }
    }
    features.push({ ...focus, kind: 'fountain' });
  }
  for (const owner of group) {
    if (type === 'flowerbed') continue;
    if (type === 'forest') {
      forestTrees(owner, features);
      continue;
    }
    const { width, height } = buildingSpec(owner);
    const x = owner.x + width / 2, y = owner.y + height / 2;
    const level = owner.level ?? 1;
    if (lake && level >= 3) features.push({ owner, kind: 'island', x, y });
    const offset = focus && focus.x === x && focus.y === y ? .72 : .45;
    if (level >= 4) features.push({ owner, kind: 'bench', x, y: y + offset });
    if (level >= 5) features.push({ owner, kind: 'shelter', x, y: y - offset });
  }
  return { surfaces, features, edges };
}
