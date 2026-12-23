import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { facing, plotPoint } from './catalog.js';
import { bloomColor, landscapePlan } from './landscape.js';
import { crossingStripes, roadGate, walkwayPlan } from './walkway.js';
import { buildingGroups, buildingLinks, joinsWalls, isBuildingStructure } from './game.js';
import { site, wallJoint } from './campus-space.js';
import { architecture, foliage, joinedFacade, joinedBay } from './architecture.js';

const cube = new T.BoxGeometry();
const round = new T.CylinderGeometry(0.5, 0.5, 1, 24);
const ground = new T.MeshLambertMaterial();
// Two shared meshes per clump keep the foliage fixed while petals take seasonal tints.
const botanical = new T.MeshLambertMaterial({ vertexColors: true });
function flowerClump() {
  const greenery = [], petals = [];
  function oval(parts, color, x, y, z, w, h, d, tilt = 0, angle = 0) {
    const geo = new T.IcosahedronGeometry(1, 0).scale(w, h, d)
      .rotateZ(tilt).rotateY(-angle).translate(x, y, z);
    const rgb = new T.Color(color);
    const colors = new T.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b);
    geo.setAttribute('color', colors);
    parts.push(geo);
  }
  oval(greenery, 0x326047, 0, .048, 0, .186, .087, .177);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    oval(greenery, [0x669c42, 0x448447, 0x92ba4b][i % 3], .102 * Math.cos(a),
      .078 + .019 * (i % 3), .102 * Math.sin(a), .119, .033, .063, .32 + .15 * (i % 3), a);
  }
  function blossom(x, y, z, size, count) {
    oval(greenery, 0x548539, x, y / 2, z, .014, y * .59, .014);
    for (let i = 0; i < count; i++) {
      const a = i * 2 * Math.PI / count;
      oval(petals, i % 2 ? 0xffe9ef : 0xffffff, x + .059 * size * Math.cos(a),
        y + .018 * size, z + .059 * size * Math.sin(a),
        .069 * size, .034 * size, .055 * size, .34, a);
    }
    oval(greenery, 0xffb51c, x, y + .033 * size, z, .046 * size, .035 * size, .046 * size);
  }
  blossom(-.035, .217, -.025, 1, 7);
  blossom(.092, .151, .069, .64, 5);
  oval(greenery, 0xfff1bf, -.11, .155, .089, .034, .049, .034, .35);
  return [mergeGeometries(greenery), mergeGeometries(petals)];
}
const [leaves, blossoms] = flowerClump();
const haloPlane = new T.PlaneGeometry().rotateX(-Math.PI / 2);
const glowCanvas = document.createElement('canvas');
glowCanvas.width = glowCanvas.height = 64;
const ctx = glowCanvas.getContext('2d');
const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
gradient.addColorStop(0, '#ffe3a7');
gradient.addColorStop(1, '#ffd39200');
ctx.fillStyle = gradient;
ctx.fillRect(0, 0, 64, 64);
const halo = new T.MeshBasicMaterial({
  map: new T.CanvasTexture(glowCanvas),
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
});
const lamp = new T.MeshStandardMaterial({ color: 0xffdf98 });
const tint = new T.Color();
const transform = new T.Matrix4();
export function lightLamps(night) {
  halo.opacity = night * 0.43;
  lamp.emissive.set(0xffb34c).multiplyScalar(night * 2.6);
}

// Share geometry across plots. Only instance buffers belong to this particular layout.
export function clearInstances(group) {
  for (const child of group.children) child.dispose();
  group.clear();
}
export function batch(group) {
  const buckets = new Map();
  let owner = null, pivot = null;
  function add(geo, mat, x, y, z, w, h, d, color, angle = 0) {
    if (pivot) {
      const u = x - pivot.x, v = z - pivot.z;
      x = pivot.x + pivot.dy * u + pivot.dx * v;
      z = pivot.z - pivot.dx * u + pivot.dy * v;
      angle -= pivot.angle;
    }
    if (!buckets.has(geo)) buckets.set(geo, new Map());
    const byMaterial = buckets.get(geo);
    if (!byMaterial.has(mat)) byMaterial.set(mat, []);
    byMaterial.get(mat).push([x, y, z, w, h, d, color, angle, owner]);
  }
  function box(color, x, y, z, w, h, d, angle = 0) {
    add(cube, color === lamp ? lamp : ground, x, y, z, w, h, d, color === lamp ? undefined : color, angle);
  }
  function disc(color, x, y, z, w, h, d = w) {
    add(round, ground, x, y, z, w, h, d, color);
  }
  function model(parts, x, y, z, w, h, d) {
    for (const { geo, mat } of parts) add(geo, mat, x, y, z, w, h, d);
  }
  function glow(x, y, z, size) {
    add(haloPlane, halo, x, y, z, size, 1, size);
  }
  function finish() {
    clearInstances(group);
    for (const [geo, materials] of buckets)
      for (const [mat, items] of materials) {
        const mesh = new T.InstancedMesh(geo, mat, items.length);
        mesh.userData.owners = items.map((item) => item[8]);
        items.forEach(([x, y, z, w, h, d, color, a], i) => {
          transform
            .makeRotationY(a)
            .scale(new T.Vector3(w, h, d))
            .setPosition(x, y, z);
          mesh.setMatrixAt(i, transform);
          if (color !== undefined) mesh.setColorAt(i, tint.set(color));
        });
        mesh.castShadow = mesh.receiveShadow = mat !== halo;
        group.add(mesh);
      }
  }
  return {
    flower(x, z, scale, angle, color) {
      add(leaves, botanical, x, .06, z, scale, scale, scale, 0xffffff, angle);
      add(blossoms, botanical, x, .06, z, scale, scale, scale, color, angle);
    },
    box,
    disc,
    model,
    finish,
    glow,
    select: (id, building, x, z) => {
      pivot = building?.rotation ? { x, z, ...facing(building), angle: building.rotation * Math.PI / 2 } : null;
      owner = id;
    },
  };
}

export function buildWorld(group, buildings, day, options, season, focus) {
  const { grid, owns, paving } = options;
  const { box, disc, model, finish, glow, select, flower } = batch(group);
  const lawn = [0x9bbd73, 0x759951, 0xaf9c58, 0xdbe4ed][season];
  const grass = [0x76a556, 0x577735, 0x975928, 0xc5d7df][season];
  const snow = season === 3;
  const granite = 0xcac3b4,
    steel = 0x39434b;
  function tree(x, z, s = 1, y = 0) {
    const k = 0.072 * s;
    model(foliage(Math.abs(Math.floor(x * 37 + z * 61)) % 5), x, y, z, k, k, k);
  }
  const { left = 0, top = 0 } = grid;
  for (let x = left; x < left + grid.width; x++)
    for (let z = top; z < top + grid.height; z++) {
      if (!owns(x, z)) continue;
      box(0x756352, x + 0.5, -0.14, z + 0.5, 1, 0.19, 1);
      box(
        tint
          .set(lawn)
          .multiplyScalar(0.96 + 0.06 * Math.sin(x * 13 + z * 79))
          .getHex(),
        x + 0.5,
        -0.025,
        z + 0.5,
        0.991,
        0.05,
        0.991,
      );
    }
  const tiles = new Map(paving.map(p => [p.x + ',' + p.y, p]));
  for (const { x, y, w, h, color, height } of walkwayPlan(paving))
    box(color, x + w / 2, height / 2, y + h / 2, w, height, h);
  for (const p of paving) {
    const x = p.x + 0.5,
      z = p.y + 0.5;
    if (p.road) {
      const gate = roadGate(p.x, p.y, tiles, owns);
      box(0x56606a, x, 0.009, z, 1, 0.018, 1);
      if (p.walk) {
        for (const [left, top, w, h] of crossingStripes(p.x, p.y, tiles))
          box(0xfff4db, left + w / 2, .022, top + h / 2, w, .008, h);
      }
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const neighbor = tiles.get((p.x + dx) + ',' + (p.y + dz));
        if (p.walk && (neighbor?.road || neighbor?.walk)) continue;
        if (neighbor?.road || (gate?.dx === dx && gate.dy === dz))
          box(0xffe8ac, x + 0.25 * dx, 0.02, z + 0.25 * dz, dx ? 0.27 : 0.02, 0.005, dz ? 0.27 : 0.02);
        else
          box(
            p.walk ? granite : 0x98a0a0,
            x + 0.43 * dx,
            0.026,
            z + 0.43 * dz,
            dx ? 0.14 : 1,
            0.024,
            dz ? 0.14 : 1,
          );
      }
    }
    if (p.streetlight) {
      glow(x - 0.33, 0.047, z + 0.34, 1.1);
      box(steel, x - 0.4, 0.2, z + 0.4, 0.023, 0.4, 0.023);
      box(lamp, x - 0.4, 0.415, z + 0.4, 0.086, 0.073, 0.086);
      box(steel, x - 0.4, 0.46, z + 0.4, 0.11, 0.02, 0.11);
    }
    if (p.banner) {
      box(steel, x + 0.39, 0.22, z - 0.38, 0.015, 0.44, 0.015);
      box(0xa3353e, x + 0.31, 0.32, z - 0.38, 0.153, 0.21, 0.025);
      box(0xf3d8ae, x + 0.31, 0.34, z - 0.38, 0.067, 0.06, 0.028);
    }
  }

  const merged = new Set();
  for (const group of buildingGroups(buildings, day)) {
    const first = group[0];
    if (first.completeDay > day || (group.length < 2 && !['forest', 'flowerbed'].includes(first.type))) continue;
    if (site(first, day).group !== 'landscape') continue;
    for (const b of group) merged.add(b);
    const { surfaces, features } = landscapePlan(group);
    const colors = { grass, stone: granite, soil: 0x68513f, rim: 0xd1b493, border: 0x988a71, path: 0xe0d7c3,
      water: snow ? 0xaccfdf : 0x4d9bb2, deck: 0x95714f };
    for (const { owner, kind, x, y: z, w, h, round } of surfaces) {
      select(owner.id);
      const top = kind === 'stone' || kind === 'grass' ? .04 : kind === 'deck' ? .085 : kind === 'rim' ? .12 : .06;
      if (kind === 'rim') {
        box(0x93654e, x, .025, z, w, .05, h);
        for (let i = 0; i < 4; i++) {
          const offset = (i - 1.5) / 4;
          box(i % 2 ? 0xe9c9a1 : 0xf2dbb7, x + (w === 1 ? offset : 0), .06,
            z + (h === 1 ? offset : 0), w === 1 ? .242 : .08, .022, h === 1 ? .242 : .08);
        }
      } else (round ? disc : box)(colors[kind], x, top / 2, z, w, top, h);
    }
    for (const { owner, kind, x, y: z, scale, index, angle } of features) {
      select(owner.id);
      if (kind === 'bloom') {
        flower(x, z, scale, angle, bloomColor(index, season));
      }
      if (kind === 'tree') tree(x, z, scale ?? .88 + .06 * (owner.level ?? 1), .04);
      if (kind === 'flowers') {
        box(0x865e41, x, .09, z, .32, .1, .28);
        for (const j of [-1, 0, 1]) disc(snow ? 0xffffff : j ? 0xde7556 : 0xffca70, x + j * .1, .17, z, .11, .12);
      }
      if (kind === 'island') {
        disc(grass, x, .09, z, .56, .09);
        tree(x, z, .78, .13);
      }
      if (kind === 'fountain') {
        disc(0x988e82, x, .11, z, .9, .12);
        disc(0x64b8ce, x, .18, z, .78, .035);
        disc(granite, x, .29, z, .11, .24);
        disc(0xc7e2e7, x, .42, z, .37, .055);
      }
      if (kind === 'bench') box(0x885c37, x, .12, z, .55, .12, .16);
      if (kind === 'shelter') {
        for (const j of [-1, 1]) box(0x885c37, x + j * .3, .26, z, .04, .46, .04);
        box(0xa17d51, x, .51, z, .74, .07, .37);
      }
    }
  }
  const links = buildingLinks(buildings, day).filter(link => isBuildingStructure(link.first.type));
  const joints = new Map();
  const rowEnds = new Map();
  const seams = new Map();
  for (const link of links) {
    if (!joinsWalls(link.first, link.second)) continue;
    const joint = wallJoint(link);
    joints.set(link, joint);
    if (joint.right) rowEnds.set([joint.seam, joint.to].join(','), joint);
    for (const { building } of joint.wings) {
      if (!seams.has(building)) seams.set(building, []);
      seams.get(building).push(joint);
    }
  }
  // Close the interior corner where four matching wings meet.
  for (const [link, joint] of joints) {
    if (!joint.right) continue;
    const previous = rowEnds.get([joint.seam, joint.from].join(','));
    const above = previous?.wings[0].building;
    if (above && above.type === link.first.type && joinsWalls(above, link.first)) {
      previous.end = joint.start = joint.from;
    }
  }
  for (const b of buildings) {
    const { x, z, width, height, group: kind, level, tall, works, rise } = site(b, day);
    const [w, d] = b.rotation % 2 ? [height, width] : [width, height];
    select(b.id, b, x, z);
    const front = z + d / 2;
    if (works || b.maintenance || b.upgrade) {
      for (const j of [-1, 1]) {
        box(0xd89940, x, 0.115, z + j * (d / 2 - 0.025), w - 0.03, 0.19, 0.035);
        for (let i = 0; i < w * 4; i++)
          box(steel, x - w / 2 + 0.13 + i * 0.25, 0.12, z + j * (d / 2 - 0.022), 0.085, 0.14, 0.05);
      }
      box(0xe5aa41, x - w * 0.34, 0.68, z, 0.07, 1.36, 0.07);
      box(0xe5aa41, x - w * 0.11, 1.35, z, w * 0.78, 0.065, 0.065);
      box(steel, x + w * 0.21, 1.08, z, 0.012, 0.53, 0.012);
    }
    if (works) {
      box(0xae9575, x, 0.04, z, w - 0.08, 0.08, d - 0.08);
      for (let i = -1; i <= 1; i++) box(baseColor(i), x + i * 0.41, 0.21, z, 0.32, 0.28, 0.65);
      continue;
    }
    if (merged.has(b)) continue;
    if (kind === 'landscape') {
      const lake = b.type === 'lake',
        plaza = b.type === 'plaza';
      box(plaza ? granite : grass, x, 0.02, z, w - 0.04, 0.04, d - 0.04);
      if (lake) {
        disc(snow ? 0xaccfdf : 0x4d9bb2, x, 0.052, z, w * 0.81, 0.025, d * 0.76);
        if (level >= 2) box(0x95714f, x, 0.09, z + 0.57, 0.3, 0.08, 0.79);
        if (level >= 3) {
          disc(grass, x - 0.42, 0.08, z - 0.13, 0.54, 0.08);
          tree(x - 0.42, z - 0.12, 0.8, 0.12);
        }
      } else {
        box(0xe0d7c3, x, 0.052, z, 0.32, 0.022, d);
        if (!plaza) box(0xe0d7c3, x, .052, z, w - .12, .024, .36);
        if (plaza || level >= 3) disc(0xe6d9bc, x, .057, z, 1.25, .02);
        if (!plaza || level >= 2)
          for (const j of [-1, 1]) {
            const bedX = x + j * w * (plaza ? .28 : .37);
            box(0x887056, bedX, 0.08, z + 0.39, 0.43, 0.1, 0.3);
            for (let i = -1; i <= 1; i++)
              disc(snow ? 0xffffff : 0xe88472, bedX + i * .12, 0.16, z + 0.39, 0.11, 0.1);
          }
        if (plaza || level >= 3) {
          disc(0x998e82, x, 0.108, z, 0.8, 0.1);
          disc(0x64b8ce, x, 0.167, z, 0.69, 0.03);
          disc(granite, x, 0.26, z, 0.095, 0.21);
          disc(0xc7e2e7, x, 0.36, z, 0.34, 0.055);
        }
      }
      for (const j of [-1, 1]) {
        tree(x + j * (w / 2 - 0.33), z - 0.58, 1 + 0.08 * level);
        if (level >= 2) box(0x885c37, x + j * 0.55, 0.13, z + 0.74, 0.48, 0.085, 0.13);
      }
      if (level >= 3) {
        for (const j of [-1, 1]) box(0x885c37, x + j * 0.3, 0.26, z - 0.62, 0.04, 0.46, 0.04);
        box(0xa17d51, x, 0.51, z - 0.62, 0.74, 0.07, 0.37);
      }
      continue;
    }
    if (kind === 'transport') {
      box(0x596471, x, 0.025, z, w - 0.04, 0.05, d - 0.04);
      if (b.type === 'parking') {
        for (let i = 0; i <= 3; i++)
          for (const j of [-1, 1]) box(0xf4ebda, x - 0.84 + i * 0.56, 0.055, z + j * 0.62, 0.024, 0.015, 0.58);
      } else {
        box(0x496980, x, 0.23, z - 0.27, 0.8, 0.42, 0.046);
        box(snow ? 0xe6ebef : 0x296b7c, x, 0.45, z - 0.1, 0.9, 0.05, 0.46);
        box(0xf4e6bf, x, 0.14, z - 0.12, 0.62, 0.055, 0.13);
      }
      continue;
    }
    const style = b.exterior ?? 'concrete',
      stone = style === 'stone';
    const detail = !focus || Math.hypot(focus.x - x, focus.z - z) < focus.distance;
    const distant = !detail && buildings.length > 18;
    const sx = w / 41,
      sz = d / 24,
      sy = stone && b.type === 'main' ? rise / 23.55 : 0.055;
    box(granite, x, 0.016, z, w - 0.08, 0.032, d - 0.12);
    model(architecture(b.type, style, level, tall, detail, distant), x, 0.03, z, sx, sy, sz);
    const buried = offset => {
      const point = plotPoint(b, offset, d / 2);
      return seams.get(b)?.some(({ right, seam, start, end }) => {
        const along = right ? point.y : point.x;
        return (right ? point.x : point.y) === seam && along >= start && along <= end;
      });
    };
    if (!buried(0)) glow(x, 0.061, front - 0.11, 0.86);
    for (const j of [-1, 1]) {
      if (buried(j * w * .39)) continue;
      box(grass, x + j * w * 0.31, 0.079, front - 0.175, w * 0.32, 0.108, 0.17);
      if (!distant) tree(x + j * w * 0.39, front - 0.165, 0.65);
    }
  }
  // Connect adjoining facades within the actual shared edge, including staggered plots.
  for (const link of links) {
    const { first, second, side } = link;
    if (joints.has(link)) {
      const { right, seam, start, end, wings } = joints.get(link);
      const span = end - start, center = (start + end) / 2;
      if (link.aligned && ['brick', 'stone'].includes(first.exterior) &&
          wings.every(w => w.lateral && w.building.exterior === first.exterior) &&
          wings[0].end === wings[1].end && wings[0].reach === wings[1].reach) {
        const { level, tall, width, height } = site(first, day);
        const floors = 2 + level + Number(tall);
        select(first.id);
        const ridge = (wings[0].start + wings[0].end) / 2;
        const x = right ? seam : ridge, z = right ? ridge : seam;
        const detail = !focus || Math.hypot(focus.x - x, focus.z - z) < focus.distance;
        model(joinedBay(right, floors, first.exterior, detail), x, .03, z,
          width / (right ? 41 : 24), .055, height / (right ? 24 : 41));
      }
      for (const { building, reach, lateral } of wings) {
        select(building.id);
        const { level, tall, x, z } = site(building, day);
        const floors = 2 + level + Number(tall);
        const axis = seam + (building === first ? -1 : 1) * reach / 2;
        const style = building.exterior ?? 'concrete';
        const detail = !focus || Math.hypot(focus.x - x, focus.z - z) < focus.distance;
        const along = reach / (lateral ? (style === 'concrete' ? 6 : 2) : 5);
        const across = span / (lateral ? 16 : 38);
        model(joinedFacade(style, floors, right, lateral, detail),
          right ? axis : center, .03, right ? center : axis,
          right ? along : across, .055, right ? across : along);
      }
      continue;
    }
    select(first.id);
    const a = site(first, day),
      b = site(second, day),
      right = side === 'right';
    const start = Math.max(right ? first.y : first.x, right ? second.y : second.x);
    const end = Math.min(
      right ? first.y + a.height : first.x + a.width,
      right ? second.y + b.height : second.x + b.width,
    );
    const x = right ? second.x : (start + end) / 2,
      z = right ? (start + end) / 2 : second.y;
    // The recessed front and rear facades need a longer passage than side walls.
    const reach = (building, plot) => Boolean(building.rotation % 2) === right
      ? (right ? plot.width : plot.height) * 0.435 : 0.22;
    const length = Math.max(reach(first, a), reach(second, b)) * 2;
    const w = right ? length : (end - start) * 0.58,
      d = right ? (end - start) * 0.58 : length;
    box(0x405a6a, x, 0.23, z, w, 0.46, d);
    for (const y of [0.075, 0.46]) box(granite, x, y, z, w + 0.03, 0.045, d + 0.03);
  }
  finish();
}
function baseColor(i) {
  return i ? 0xa7846b : 0x928977;
}
