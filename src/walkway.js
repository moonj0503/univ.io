// Each cell has a central slab, four approaches and corner infill for wide paths.
// Keep the brick edging on exposed sides only, including at bends and junctions.
const cuts = [0, .2, .8, 1];
const stone = ['#eadac0', '#e2d0b4', '#efdfc7', '#e7d4ba'];
export const walkwayWidth = cuts[2] - cuts[1];

// A road running alongside the boundary only opens at its ends.
export function roadGate(x, y, tiles, owns) {
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const roads = directions.filter(([dx, dy]) => tiles.get((x + dx) + ',' + (y + dy))?.road);
  const outside = directions.filter(([dx, dy]) => !owns(x + dx, y + dy));
  const gate = outside.find(([dx, dy]) => tiles.get((x - dx) + ',' + (y - dy))?.road) ??
    (roads.length <= 1 ? outside[0] : null);
  return gate && { dx: gate[0], dy: gate[1] };
}

export function walkwayPlan(paving) {
  const paths = new Set(paving.filter(p => p.walk).map(p => p.x + ',' + p.y));
  const has = (x, y) => paths.has(x + ',' + y);
  const pieces = [];
  for (const { x, y, walk, road } of paving) {
    if (!walk || road) continue;
    const filled = (i, j) => has(x + i, y) && has(x, y + j) && has(x + i, y + j);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      if (!filled(i, j)) continue;
      const left = x + cuts[i + 1], top = y + cuts[j + 1];
      const w = cuts[i + 2] - cuts[i + 1], h = cuts[j + 2] - cuts[j + 1];
      const inset = (a, b) => Math.abs(a) > 1 || Math.abs(b) > 1 ? 0 : filled(a, b) ? .007 : .065;
      const l = inset(i - 1, j), r = inset(i + 1, j), t = inset(i, j - 1), b = inset(i, j + 1);
      pieces.push({ x: left, y: top, w, h, color: '#ab7054', height: .013 });
      const shade = stone[(x * 7 + y * 3 + Number(i !== 0) + 2 * Number(j !== 0)) & 3];
      pieces.push({ x: left + l, y: top + t, w: w - l - r, h: h - t - b, color: shade, height: .023 });
    }
  }
  return pieces;
}

export function crossingStripes(x, y, tiles) {
  const horizontal = [tiles.get((x - 1) + ',' + y), tiles.get((x + 1) + ',' + y)];
  const vertical = [tiles.get(x + ',' + (y - 1)), tiles.get(x + ',' + (y + 1))];
  const roads = pair => pair.filter(p => p?.road).length;
  const approaches = pair => pair.filter(p => p?.walk && !p.road).length;
  const acrossX = roads(vertical) === roads(horizontal)
    ? approaches(horizontal) >= approaches(vertical) : roads(vertical) > roads(horizontal);
  const [before, after] = acrossX ? vertical : horizontal;
  const start = before?.road && before.walk ? 0 : .27;
  const span = (after?.road && after.walk ? 1 : .73) - start;
  return Array.from({ length: 5 }, (_, i) => {
    const offset = .18 + i * .14;
    return acrossX ? [x + offset, y + start, .08, span] : [x + start, y + offset, span, .08];
  });
}
