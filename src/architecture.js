import * as T from 'three';

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let seed = 582;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pi = Math.PI;
function texture(paint, n = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  paint(c.getContext('2d'), n);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function surface(mode) {
  const map = texture((g, n) => {
    g.fillStyle = mode === 2 ? '#81915b' : mode ? '#202936' : '#746e61';
    g.fillRect(0, 0, n, n);
    if (mode !== 2) {
      const h = mode ? 16 : 32;
      for (let y = 0; y < n; y += h) {
        let x = -Math.floor(rand() * 120);
        while (x < n) {
          const w = mode ? 32 : 40 + Math.floor(rand() * 58);
          g.fillStyle = mode
            ? 'hsl(209 16% ' + (24 + rand() * 7) + '%)'
            : 'hsl(' + (29 + rand() * 15) + ' 15% ' + (59 + rand() * 18) + '%)';
          g.fillRect(x + 1, y + 2, w - 2, h - 3);
          g.fillStyle = '#ffffff50';
          g.fillRect(x + 1, y + 2, w - 2, 2);
          g.fillStyle = '#00000040';
          g.fillRect(x, y + h - 3, w, 3);
          x += w;
        }
      }
    }
    for (let i = 0; i < 11000; i++) {
      g.fillStyle = rand() < 0.5 ? '#2219090d' : '#ffffee0c';
      g.fillRect(rand() * n, rand() * n, rand() * 17, rand() * 8);
    }
    const im = g.getImageData(0, 0, n, n);
    for (let i = 0; i < im.data.length; i += 4) {
      const d = (rand() - 0.5) * (mode === 2 ? 60 : 32);
      for (let j = 0; j < 3; j++) im.data[i + j] += d;
    }
    g.putImageData(im, 0, 0);
  });
  return new T.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.09, side: T.DoubleSide });
}
const stone = surface(0),
  roof = surface(1),
  brick = surface(0);
brick.color.set(0xb35c40);
brick.map.repeat.set(2, 2);

const trim = 0xeadbc0,
  shadow = 0x736754,
  base = 0x928877,
  metal = 0x283039,
  gold = 0xb99252;
const groups = new Map(),
  unit = new T.BoxGeometry();
let parent = new T.Matrix4();
function place(geo, mat, x, y, z, w = 1, h = 1, d = 1, angle = 0) {
  const m = new T.Matrix4()
    .makeRotationZ(angle)
    .scale(new T.Vector3(w, h, d))
    .setPosition(x, y, z);
  geo = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.applyMatrix4(m.premultiply(parent));
  if (mat === brick || mat === stone || mat === roof) {
    const { position: p, normal: n, uv } = geo.attributes;
    for (let i = 0; i < p.count; i++) {
      let a = p.getX(i),
        b = p.getY(i),
        c = p.getZ(i);
      uv.setXY(i, (Math.abs(n.getX(i)) > 0.7 ? c : a) / 7, (Math.abs(n.getY(i)) > 0.7 ? c : b) / 7);
    }
  }
  if (!groups.has(mat)) groups.set(mat, []);
  groups.get(mat).push(geo);
}
const box = (...args) => place(unit, ...args);
function side(x, z, a, build) {
  const prev = parent;
  parent = prev.clone().multiply(new T.Matrix4().makeRotationY(a).setPosition(x, 0, z));
  build();
  parent = prev;
}
const dial = new T.MeshBasicMaterial({
  map: texture((g, n) => {
    g.translate(n / 2, n / 2);
    g.fillStyle = '#1e2b32';
    g.fillRect(-512, -512, n, n);
    g.fillStyle = '#f4da9f';
    for (let i = 0; i < 60; i++) {
      g.rotate(pi / 30);
      g.fillRect(-5, -480, i % 5 ? 9 : 23, i % 5 ? 32 : 94);
    }
    g.rotate(-1);
    g.fillRect(-21, -300, 42, 355);
    g.rotate(2.1);
    g.fillRect(-14, -414, 28, 464);
  }, 1024),
});
function hip(w, d, y, h) {
  const a = w / 2,
    b = d / 2,
    k = Math.max(0.01, a - b);
  const v = [
    [-a, 0, b],
    [a, 0, b],
    [a, 0, -b],
    [-a, 0, -b],
    [-k, h, 0],
    [k, h, 0],
  ];
  let g = new T.BufferGeometry();
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [0, 1, 5, 0, 5, 4, 1, 2, 5, 2, 3, 4, 2, 4, 5, 3, 0, 4].flatMap((i) => v[i]),
      3,
    ),
  );
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(36), 2));
  g.computeVertexNormals();
  place(g, roof, 0, y, 0);
  box(metal, 0, y + h, 0, k * 2 + 0.12, 0.14, 0.16);
}
function band(w, d, y, m = trim) {
  box(shadow, 0, y - 0.135, 0, w + 0.16, 0.14, d + 0.16);
  box(m, 0, y, 0, w + 0.38, 0.18, d + 0.38);
}
const glass = texture((g, n) => {
  const sky = g.createLinearGradient(0, 0, 0, n);
  sky.addColorStop(0, '#b2d6e8');
  sky.addColorStop(0.55, '#627e91');
  sky.addColorStop(1, '#27363e');
  g.fillStyle = sky;
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 170; i++) {
    g.fillStyle = '#1b272d24';
    g.beginPath();
    g.arc(rand() * n, n * (0.67 + rand() * 0.4), 10 + rand() * 29, 0, pi * 2);
    g.fill();
  }
}, 256);
const panes = [0xdae5ed, 0x93a3b1].map((color) => new T.MeshStandardMaterial({ map: glass, color }));
let fine = true;
function windowBay(x, y, s = 1) {
  const w = 1.48 * s,
    h = 2.28 * s;
  if (!fine) {
    box(trim, x, y, 0.045, w + 0.33, h + 0.33, 0.1);
    box(panes[Math.floor(rand() * 2)], x, y, 0.13, w, h, 0.09);
    return;
  }
  box(shadow, x, y, 0.03, w + 0.32, h + 0.32, 0.1);
  box(panes[Math.floor(rand() * 2)], x, y, 0.09, w, h, 0.08);
  for (const j of [-1, 1]) {
    box(trim, x + j * (w / 2 + 0.085), y, 0.13, 0.16, h + 0.14, 0.28);
    box(metal, x + j * w * 0.47, y, 0.145, 0.07, h, 0.09);
    box(trim, x, y + j * (h / 2 + 0.1), 0.15, w + 0.48, 0.19, 0.37);
  }
  box(metal, x, y, 0.16, 0.075, h, 0.09);
  for (const t of [-0.17, 0.22]) box(metal, x, y + t * h, 0.16, w, 0.065, 0.08);
  box(0xcabda5, x, y - h / 2 - 0.24, 0.09, w + 0.18, 0.1, 0.22);
}
function arch(r, y) {
  place(new T.CircleGeometry(r, 48, 0, pi), metal, 0, y, 0.19);
  for (let i = 0; i < 19; i++) {
    const a = ((i + 0.5) * pi) / 19;
    place(
      unit,
      i === 9 ? 0xffebc5 : trim,
      (r + 0.22) * Math.cos(a),
      y + (r + 0.22) * Math.sin(a),
      0.32,
      (r + 0.22) * 0.16,
      i === 9 ? 0.72 : 0.49,
      0.56,
      a - pi / 2,
    );
  }
  for (let i = 1; i < 8; i++) {
    const a = (i * pi) / 8;
    place(unit, gold, r * 0.5 * Math.cos(a), y + r * 0.5 * Math.sin(a), 0.24, r, 0.04, 0.05, a);
  }
}
function portal() {
  arch(1.85, 3.95);
  box(metal, 0, 2.43, 0.1, 3.8, 3.1, 0.25);
  for (const j of [-1, 1]) {
    box(0x61412b, j * 0.88, 2.42, 0.26, 1.68, 2.95, 0.12);
    for (let i = 0; i < 2; i++) box(0x36291f, j * 0.88, 1.75 + 1.32 * i, 0.34, 1.32, 1.06, 0.06);
    box(gold, j * 0.24, 2.32, 0.42, 0.055, 0.62, 0.09);
    box(trim, j * 2.08, 2.45, 0.32, 0.49, 3.1, 0.55);
    box(trim, j * 2.08, 3.91, 0.32, 0.82, 0.25, 0.79);
    box(base, j * 2.08, 1.2, 0.32, 0.74, 0.58, 0.72);
  }
  for (let i = 0; i < 7; i++)
    box(i % 2 ? 0xc2b7a4 : 0xd1c6b3, 0, 0.07 * (7 - i), 1.1 + i * 0.41, 6, 0.14 * (7 - i), 2.2);
}
function wing() {
  box(stone, 0, 6, 0, 15, 12, 10);
  box(base, 0, 0.57, 0, 15.25, 1.14, 10.25);
  for (const y of [1.18, 4.65, 11.62, 11.91]) band(15, 10, y);
  hip(15.94, 10.94, 12, 3.55);
  for (let i = 0; i < 4; i++)
    side(i === 1 ? 7.5 : i === 3 ? -7.5 : 0, i === 0 ? 5 : i === 2 ? -5 : 0, (i * pi) / 2, () => {
      const count = i % 2 ? 3 : 5;
      for (let j = 0; j < count; j++) {
        const x = (j - (count - 1) / 2) * 3;
        for (let f = 0; f < 3; f++) windowBay(x, 2.96 + f * 3.36, 0.94);
        if (i % 2 === 0 && (j === 1 || j === 3)) {
          box(base, x, 12.72, -0.95, 1.63, 1.9, 1.52);
          side(x, -0.18, 0, () => windowBay(0, 12.86, 0.5));
          side(x, -0.95, 0, () => hip(2, 1.93, 13.62, 0.81));
        }
      }
      const a = i % 2 ? 4.73 : 7.23;
      for (const j of [-1, 1])
        for (let k = 0; k < 21; k++) box(0xd3c6ac, j * a, 1.5 + k * 0.48, 0.08, k % 2 ? 0.5 : 0.78, 0.45, 0.21);
    });
}
function stoneHall() {
  for (const j of [-1, 1]) side(j * 11.55, 0, 0, wing);
  box(stone, 0, 9.6, 0, 8.3, 19.2, 13);
  for (const y of [6.55, 13.47, 13.82, 18.73, 19.12]) band(8.3, 13, y);
  for (const j of [-1, 1])
    side(0, j * 6.5, j === 1 ? 0 : pi, () => {
      portal();
      for (const s of [-1, 1]) {
        box(base, s * 3.67, 9.55, 0.22, 0.86, 19.1, 0.52);
        box(trim, s * 3.67, 10, 0.55, 0.52, 18.1, 0.2);
        for (const y of [1.1, 6.5, 13.6, 19]) box(trim, s * 3.67, y, 0.39, 1.15, 0.34, 0.96);
      }
      for (let k = -1; k <= 1; k++) {
        windowBay(k * 1.82, 8.29, 0.77);
        windowBay(k * 1.82, 11.13, 0.77);
      }
      place(new T.CircleGeometry(2.02, 64), trim, 0, 16.25, 0.18);
      place(new T.CircleGeometry(1.84, 64), gold, 0, 16.25, 0.22);
      place(new T.CircleGeometry(1.73, 64), dial, 0, 16.25, 0.26);
    });
  for (const j of [-1, 1])
    side(j * 4.15, 0, (j * pi) / 2, () => {
      for (let k = -2; k <= 2; k++) windowBay(k * 2.44, 16.5, 0.81);
    });
  side(0, 0, pi / 2, () => hip(13.92, 9.22, 19.25, 4.3));
  for (const j of [-1, 1])
    for (const k of [-1, 1]) {
      box(trim, j * 3.7, 19.63, k * 6.1, 0.8, 1.25, 0.8);
      place(new T.ConeGeometry(0.63, 1.94, 4), roof, j * 3.7, 21.2, k * 6.1);
    }
}
const spray = texture((g, n) => {
  for (let i = 0; i < 920; i++) {
    const a = rand() * pi * 2,
      r = rand() * 118;
    g.fillStyle = 'hsl(80 6% ' + (34 + rand() * 44) + '%)';
    g.beginPath();
    g.ellipse(n / 2 + r * Math.cos(a), n / 2 + r * Math.sin(a), 6, 3, a, 0, pi * 2);
    g.fill();
  }
}, 256);
const leafColors = [0x799852, 0xcad66e, 0x97b341, 0x639350, 0xbed675].map(
  (color) => new T.MeshLambertMaterial({ color, map: spray, alphaTest: 0.4, side: T.DoubleSide }),
);
function tree(x, z, s, y = 0) {
  place(new T.CylinderGeometry(0.09, 0.23, 4.8, 9), 0x68513d, x, y + 2.4 * s, z, s, s, s);

  const leaf = new T.PlaneGeometry();
  const shade = leafColors[Math.floor(rand() * 5)];
  for (let i = 0; i < 64; i++) {
    const a = rand() * pi * 2,
      r = rand() ** 0.5,
      b = rand() * 2 - 1;
    const w = s * (0.5 + rand() * 0.54),
      q = r * Math.sqrt(1 - b * b) * s * 2.13;
    place(
      leaf
        .clone()
        .rotateX(rand() * pi)
        .rotateY(a),
      rand() < 0.82 ? shade : leafColors[2],
      x + q * Math.cos(a),
      y + (5.25 + b * 2.42) * s,
      z + q * Math.sin(a),
      w * 2.7,
      w * 2.7,
      w * 2.7,
      a,
    );
  }
}

const solid = new T.MeshLambertMaterial({ vertexColors: true });
const lights = new T.MeshStandardMaterial({ color: 0xffde86 });
const winterRoof = new T.Color(0xe7eef5);
const slate = roof.map;
const terraceRoof = new T.MeshLambertMaterial();
const glassRoof = new T.MeshLambertMaterial();
const cache = new Map();
let winter = false;
export function setSeason(season) {
  winter = season === 3;
  terraceRoof.color.set(winter ? 0xe5edf3 : 0xd4d2c9);
  glassRoof.color.set(winter ? 0xe5edf3 : 0x91aab6);
  const colors = [
    [0xffcacc, 0xd6f281, 0x9dda69, 0xfba5a9, 0xe4ef94],
    [0x799852, 0xcad66e, 0x97b341, 0x639350, 0xbed675],
    [0xef5a25, 0xffcc48, 0xf29528, 0xc43916, 0xffb64d],
    [0xe2edf5, 0xb8ccd7, 0xcfdce9, 0xadc6cd, 0xf9faff],
  ];
  leafColors.forEach((m, i) => m.color.set(colors[season][i]));
  roof.color.copy(winter ? winterRoof : new T.Color(0xffffff));
  if (roof.map !== (winter ? null : slate)) {
    roof.map = winter ? null : slate;
    roof.needsUpdate = true;
  }
}
export function illuminate(night) {
  for (const mat of farWalls.values()) mat.emissive.set(0xf29f56).multiplyScalar(night * 0.18);
  panes[0].emissive.set(0xffb955).multiplyScalar(night * 0.86);
  facadePanes[0].emissive.set(0xffc881).multiplyScalar(night * 0.42);
  lights.emissive.set(0xffcc75).multiplyScalar(night * 2);
}
function compile(key, build) {
  if (cache.has(key)) return cache.get(key);
  seed = 582;
  build();
  const result = [],
    plain = [];
  for (const [m, parts] of groups) {
    const geo = mergeGeometries(parts);
    if (m.isMaterial) result.push({ geo, mat: m });
    else {
      const c = new T.Color(m),
        colors = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
      geo.setAttribute('color', new T.BufferAttribute(colors, 3));
      plain.push(geo);
    }
  }
  if (plain.length) result.push({ geo: mergeGeometries(plain), mat: solid });
  groups.clear();
  cache.set(key, result);
  return result;
}
function gable(w, d, y, h, wall = brick) {
  const shape = new T.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  place(new T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }), wall, 0, y, -d / 2);
  for (const j of [-1, 1])
    place(
      unit,
      roof,
      (j * w) / 4,
      y + h / 2,
      0,
      Math.hypot(w / 2, h) + 0.66,
      0.29,
      d + 0.6,
      -j * Math.atan2(h, w / 2),
    );
}
// All shells share the door axis and floor datum used by facility landmarks.
function terraces(floors, detail) {
  const slab = 0xd4d2c9;
  for (let f = 0; f < floors; f++) {
    const y = f * 4.5 + 0.45;
    const x = f % 2 ? 1.6 : -1.6;
    box(panes[1], x, y + 2.2, 0, 33, 4.4, 15.6);
    box(slab, x, y + 3.78, 0, 36.5, 1.45, 17.8);
    if (f === floors - 1) box(terraceRoof, x, y + 4.55, 0, 36.5, 0.1, 17.8);
    box(metal, x, y + 2.99, 0, 36, 0.16, 17.5);
    for (const j of [-1, 1]) {
      box(0xb6b5ad, x + j * 15.4, y + 1.5, 0, 2.5, 3, 16.5);
      if (detail) for (let k = -6; k <= 6; k++)
        box(metal, x + k * 2.1, y + 1.5, j * 7.84, 0.11, 3, 0.14);
    }
  }
  const top = floors * 4.5 + 0.45;
  box(slab, -9, top / 2, -5, 6, top, 9);
  for (const x of [-11, 11]) {
    box(base, x, top + 0.4, -6, 10, 0.8, 3);
    box(0x688353, x, top + 1, -6, 9.6, 0.56, 2.6);
  }
  box(slab, 0, 4.82, 9.7, 13, 1, 4.2);
  for (const j of [-1, 1]) box(slab, j * 5.6, 2.2, 10, 1.5, 4.4, 3.4);
}

// Keep the curtain wall independent of the darker windows used in masonry buildings.
const facadeMap = texture((g, n) => {
  const sky = g.createLinearGradient(0, 0, 0, n);
  sky.addColorStop(0, '#b5d7e6');
  sky.addColorStop(1, '#90b4c7');
  g.fillStyle = sky;
  g.fillRect(0, 0, n, n);
}, 128);
const facadePanes = [0xffffff, 0xcadce6].map(color =>
  new T.MeshStandardMaterial({ map: facadeMap, color, roughness: 0.48 }));

const silver = 0xd7e4e7, frame = 0x526d7b;
function glassWings(floors, detail) {
  const h = floors * 4.5 + 0.45;
  // A narrow central bay joins the wings without overlapping their exposed side faces.
  box(facadePanes[1], 0, h / 2, 0, 8, h, 14.6);
  for (const j of [-1, 1]) {
    box(facadePanes[0], j * 11.5, h / 2, 0, 15, h, 15.6);
    for (let k = 0; k <= 6; k++) {
      const x = j * (4 + k * 2.5);
      const edge = k === 0 || k === 6;
      if (!detail && k % 2) continue;
      if (edge) {
        for (const z of [-7.8, 7.8]) box(silver, x, h / 2, z, 0.32, h, 0.46);
      } else {
        box(frame, x, h / 2, 0, 0.13, h, 15.91);
        box(frame, j * 19, h / 2, (k - 3) * 2.6, 0.24, h, 0.13);
      }
    }
    box(silver, j * 4, h / 2, 8.3, 0.42, h, 1.45);
    box(frame, j * 2, h / 2, -7.35, 0.15, h, 0.16);
  }
  for (let f = 1; f <= floors; f++) {
    const y = f * 4.5 + 0.45;
    box(silver, 0, y, 0, 38.48, f === floors ? 0.53 : 0.25, 16.06);
    if (detail && f < floors) box(frame, 0, y - 0.29, 0, 38.08, 0.32, 15.7);
  }
  box(glassRoof, 0, h + 0.28, 0, 37.45, 0.12, 15.02);
  box(facadePanes[1], 0, h / 2, 8, 7.9, h, 1.5);
  for (const x of [-2, 0, 2]) box(silver, x, (h + 4.5) / 2, 8.8, 0.13, h - 4.5, 0.18);
  box(silver, 0, h + 0.16, 8.25, 8.48, 0.4, 1.65);
  box(frame, 0, 4.65, 10, 10.6, 0.25, 3.8);
}

function historicWings(style, floors, detail, distant) {
  const red = style === 'brick';
  const h = floors * 4.5 + 0.45;
  const wall = red ? brick : stone;
  if (distant) {
    for (let f = 0; f < floors; f++)
      box(wallMaterial(style), 0, 2.7 + f * 4.5, 0, 38, 4.5, 16);
  } else {
    box(wall, 0, h / 2, 0, 38, h, 16);
    for (let i = 0; i < 4; i++) {
      const n = i % 2 ? 4 : 11;
      side([0, 19, 0, -19][i], [8, 0, -8, 0][i], i * pi / 2, () => {
        for (let k = 0; k < n; k++) {
          const x = (k - (n - 1) / 2) * (i % 2 ? 3.8 : 3.4);
          if (!i && Math.abs(x) > (red ? 8 : 13)) continue;
          for (let f = 0; f < floors; f++) {
            if (!i && !f && Math.abs(x) < 3) continue;
            windowBay(x, 2.65 + f * 4.5, red ? 1 : 1.2);
          }
        }
      });
    }
  }
  band(38, 16, h - 0.2);
  if (red) {
    side(0, 0, pi / 2, () => gable(16.5, 38.5, h, 4.3));
    for (const j of [-1, 1]) {
      side(j * 13, 4, 0, () => {
        box(brick, 0, h / 2, 4, 10.4, h, 3.6);
        gable(10.6, 11.8, h, 5);
        place(new T.CircleGeometry(1.27, 24), trim, 0, h + 1.85, 5.96);
        place(new T.CircleGeometry(0.94, 24), panes[1], 0, h + 1.85, 6);
        for (let f = 0; f < floors; f++) {
          box(trim, 0, f * 4.5 + 1, 5.89, 8, 0.28, 0.36);
          for (const x of [-2.7, 0, 2.7]) box(panes[1], x, f * 4.5 + 2.65, 5.86, 1.7, 3, 0.16);
        }
      });
      box(brick, j * 17, h + 2.9, -4, 1.8, 6, 2);
      box(trim, j * 17, h + 5.9, -4, 2.2, 0.45, 2.4);
    }
    side(0, 9.7, 0, () => gable(8, 3.9, 4.55, 2.8));
    for (const j of [-1, 1]) box(brick, j * 3.4, 2.3, 10.5, 0.86, 4.6, 0.86);
  } else {
    hip(39, 17, h, 3.8);
    side(0, 8.1, 0, portal);
    for (const j of [-1, 1]) {
      side(j * 16, 6.6, 0, () => {
        box(stone, 0, h / 2 + 1.3, 0, 6.4, h + 2.6, 6.4);
        band(6.4, 6.4, h + 2.55);
        hip(7.3, 7.3, h + 2.6, 5.2);
        for (let i = -1; i <= 1; i++)
          side(i * 3.2, i ? 0 : 3.2, i * pi / 2, () => {
            for (const x of [-1.4, 0, 1.4]) box(metal, x, h + 1.1, 0.1, 0.75, 1.55, 0.16);
            for (const x of [-2.75, 2.75]) box(trim, x, h / 2, 0.12, 0.56, h, 0.42);
            for (let f = 0; f < floors; f++)
              box(panes[1], 0, 2.75 + f * 4.5, 0.06, 1.5, 3.24, 0.18);
          });
      });
    }
  }
}

function academic(style, floors, detail, distant) {
  box(base, 0, 0.38, 0, 38.6, 0.76, 16.4);
  if (style === 'glass') glassWings(floors, detail);
  else if (style === 'concrete') terraces(floors, detail);
  else historicWings(style, floors, detail, distant);
  if (style === 'stone') return;
  const z = style === 'glass' ? 8.95 : 8.53;
  for (const j of [-1, 1]) {
    box(style === 'glass' ? facadePanes[1] : panes[0], j * 1.22, 2.16, z, 2.23, 3.65, 0.23);
    box(gold, j * 0.24, 2, z + 0.17, 0.09, 0.9, 0.13);
  }
  box(metal, 0, 2.15, z - 0.14, 5.42, 4.1, 0.24);
  box(lights, 0, 4.2, z, 5, 0.12, 0.19);
}
export function architecture(type, style, level, tall, detail, distant) {
  const floors = 3 + Number(tall) + level - 1;
  const clock = type === 'main' && style === 'stone';
  const shell = distant && clock
    ? distantStoneHall()
    : compile([style, clock, floors, detail, distant].join('/'), () => {
        fine = detail;
        if (clock) stoneHall();
        else academic(style, floors, detail, distant);
      });
  const features = compile(['feature', type, style, floors].join('/'), () => landmarks(type, style, floors));
  return [...shell, ...features];
}
export function foliage(variant) {
  return compile('tree' + variant, () => {
    seed += variant * 571;
    tree(0, 0, 1);
  });
}

// Build each half in the same architectural units and materials as its owner.
export function joinedFacade(style, floors, right, lateral, detail) {
  return compile(['join', style, floors, right, lateral, detail].join('/'), () => {
    const h = floors * 4.5 + .45;
    const w = lateral ? (style === 'concrete' ? 6 : 2) : 5;
    const d = lateral ? 16 : 38;
    side(0, 0, right ? 0 : pi / 2, () => {
      const layer = (material, y, height, extra = 0) =>
        box(material, 0, y, 0, w, height, d + extra);
      layer(base, .38, .76, .39);
      if (style === 'glass') {
        layer(facadePanes[0], h / 2, h, lateral ? -.41 : -.01);
        if (!lateral) box(frame, 0, h / 2, 0, .13, h, d + .24);
        for (let f = 1; f <= floors; f++) {
          const y = f * 4.5 + .45;
          layer(silver, y, f === floors ? .53 : .25, lateral ? .05 : .47);
          if (detail && f < floors) layer(frame, y - .29, .32, lateral ? -.31 : .07);
        }
        layer(glassRoof, h + .28, .12, lateral ? -.99 : -.56);
      } else if (style === 'concrete') {
        for (let f = 0; f < floors; f++) {
          const y = f * 4.5 + .45;
          layer(panes[1], y + 2.2, 4.4, -.41);
          layer(metal, y + 2.99, .16, 1.49);
          layer(0xd4d2c9, y + 3.78, 1.45, 1.79);
          if (detail) for (const x of [-1.05, 1.05])
            box(metal, x, y + 1.5, 0, .11, 3, d - .18);
        }
        layer(terraceRoof, h + .05, .1, 1.79);
      } else {
        layer(style === 'brick' ? brick : stone, h / 2, h, -.01);
        layer(shadow, h - .335, .14, .15);
        layer(trim, h - .2, .18, .37);
        layer(roof, h, .15);
        if (!lateral) {
          fine = detail;
          for (const j of [-1, 1]) side(0, j * d / 2, j > 0 ? 0 : pi, () => {
            for (let f = 0; f < floors; f++) windowBay(0, 2.65 + f * 4.5, style === 'brick' ? 1 : 1.2);
          });
        }
      }
    });
  });
}

// One shared window bay fits between the two end walls.
export function joinedBay(right, floors, style, detail) {
  return compile(['joined-bay', right, floors, style, detail].join('/'), () => {
    fine = detail;
    side(0, 0, right ? 0 : pi / 2, () => {
      for (const j of [-1, 1]) side(0, j * 8, j > 0 ? 0 : pi, () => {
        for (let f = 0; f < floors; f++) windowBay(0, 2.65 + f * 4.5, style === 'brick' ? 1 : 1.2);
      });
      if (style === 'brick') side(0, 0, pi / 2, () => gable(16.5, 2.5, floors * 4.5 + .45, 4.3));
    });
  });
}

// Distant windows use a single textured wall instead of individual mullions.
const farWalls = new Map();
function wallMaterial(style) {
  if (farWalls.has(style)) return farWalls.get(style);
  const map = texture((g, n) => {
    g.fillStyle = { stone: '#c7b79e', concrete: '#b8b7b0', brick: '#a85d40', glass: '#506479' }[style];
    g.fillRect(0, 0, n, n);
    const glazed = style === 'glass';
    g.fillStyle = '#dfd6c8';
    g.fillRect(0, 0, n, 5);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = '#e0d6c4';
      g.fillRect(i * 32 + 5, 28, 22, 204);
      g.fillStyle = i % 2 ? '#334753' : '#576c79';
      g.fillRect(i * 32 + (glazed ? 1 : 7), glazed ? 8 : 36, glazed ? 30 : 18, glazed ? 236 : 189);
    }
  }, 256);
  const mat = new T.MeshLambertMaterial({ map });
  farWalls.set(style, mat);
  return mat;
}
function distantStoneHall() {
  return compile('far/stoneHall', () => {
    for (const j of [-1, 1]) side(j * 11.55, 0, 0, () => {
      for (let f = 0; f < 3; f++) box(wallMaterial('stone'), 0, 2 + f * 4, 0, 15, 4, 10);
      hip(15.94, 10.94, 12, 3.55);
    });
    box(stone, 0, 9.5, 0, 8.3, 19, 13);
    side(0, 0, pi / 2, () => hip(14, 9, 19, 4.5));
    place(new T.CircleGeometry(1.9, 16), dial, 0, 16, 6.55);
    box(metal, 0, 2.5, 6.6, 5, 5, 0.32);
  });
}
// Facility identity is independent of exterior material, including at campus scale.
function landmarks(type, style, floors) {
  const stonework = style === 'stone';
  const roofY = floors * 4.5 + 0.45;
  const y = roofY + (style === 'brick' ? 4.15 : stonework ? 3 : 0);
  const windows = style === 'glass' ? facadePanes : panes;
  const surface = stonework ? stone : style === 'brick' ? brick : style === 'glass' ? windows[1] : 0xd3cfc4;
  const post = (x, z, h, mat = trim) => box(mat, x, h / 2, z, 0.64, h, 0.64);
  function pavilion(x, w, h, cap = metal) {
    box(surface, x, roofY + h / 2, 0, w, h, 9);
    box(cap, x, roofY + h, 0, w + 0.7, 0.44, 9.6);
    box(windows[0], x, roofY + h - 1.47, 4.56, w - 0.8, 2, 0.2);
  }
  function portico(n, w, h) {
    for (let i = 0; i < n; i++) post((i / (n - 1) - 0.5) * w, 10.42, h);
    box(trim, 0, h, 9.6, w + 2, 0.85, 3.8);
  }
  function skylight(x, z, w, d, h) {
    box(metal, x, roofY + (y - roofY) / 2 + 0.34, z, w + 0.42, y - roofY + 0.66, d + 0.42);
    box(0x83aec0, x, y + h / 2 + 0.65, z, w, h, d);
    for (let i = -2; i <= 2; i++) box(trim, x + (i * w) / 5, y + h + 0.73, z, 0.17, 0.18, d);
  }
  switch (type) {
    case 'main':
      if (stonework) break;
      pavilion(0, 9, 9);
      if (style === 'brick') gable(9.8, 10, roofY + 9, 3);
      else if (style === 'glass') {
        for (const j of [-1, 1]) box(trim, j * 4.4, roofY + 5.3, 4.6, 0.36, 10.6, 0.38);
        box(0x699fb2, 0, roofY + 10.6, 0, 10.5, 0.42, 10.5);
      } else box(trim, 0, roofY + 9.6, 0, 11, 0.68, 11);
      place(new T.CircleGeometry(2.43, 36), gold, 0, roofY + 5, 4.78);
      place(new T.CircleGeometry(2.22, 36), dial, 0, roofY + 5, 4.84);
      portico(4, 13, 9);
      break;
    case 'hall':
      for (const j of [-1, 1]) {
        box(surface, j * 13, roofY * 0.42, 8.85, 10, roofY * 0.84, 2.15);
        for (let i = 0; i < floors; i++) box(windows[i % 2], j * 13, 2.25 + i * 3.65, 10, 8.9, 1.98, 0.19);
        box(trim, j * 13, roofY * 0.84, 9, 10.8, 0.46, 2.6);
      }
      break;
    case 'library':
      for (let i = -1; i <= 1; i++) skylight(i * 10, 0, 7.8, 10, 1.55);
      for (const j of [-1, 1]) {
        box(trim, j * 10.8, roofY, 8.2, 14.5, 0.45, 4.2);
        for (let k = 2; k <= 8; k++) post(j * k * 2.16, 9.98, roofY, 0xb48858);
      }
      break;
    case 'dorm':
      for (let f = 0; f < floors; f++)
        for (const j of [-1, 1]) {
          box(trim, j * 11.6, 1 + 4.5 * f, 8.4, 14.5, 0.38, 4.46);
          box(0x597584, j * 11.6, 1.85 + 4.5 * f, 10.55, 14.5, 1.2, 0.18);
          for (const x of [5, 9.4, 13.8, 18.2]) box(trim, j * x, 2.62 + 4.5 * f, 9.25, 0.28, 4.44, 2.8);
        }
      break;
    case 'hospital':
      pavilion(-10, 13, 6.4);
      place(new T.CylinderGeometry(6.5, 6.5, 0.65, 28), 0x386663, 9, y + 1, 0);
      for (const j of [-1, 1]) box(trim, 9 + j * 2, y + 1.37, 0, 0.83, 0.1, 6);
      box(trim, 9, y + 1.37, 0, 4, 0.1, 0.83);
      box(trim, 0, roofY - 3, 8.69, 6, 6, 0.58);
      for (const j of [0, 1]) box(0xbe302a, 0, roofY - 3, 9.04, j ? 4 : 1, j ? 1 : 4, 0.28);
      break;
    case 'administration':
      pavilion(11, 8, 6);
      for (const x of [-16, -13, -10, -7]) post(x, 9, roofY, metal);
      box(gold, 11, roofY * 0.5, 8.77, 4, roofY, 0.7);
      break;
    case 'welfare':
      for (const j of [-1, 1]) {
        if (style === 'glass') {
          const x = j * 13.25;
          box(windows[1], x, roofY / 2, 8.6, 5.5, roofY, 3.8);
          box(trim, x, roofY, 8.6, 6, 0.5, 4.2);
          for (const dx of [-1, 1]) box(trim, x + dx, roofY / 2, 10.54, 0.12, roofY, 0.16);
          for (let f = 1; f < floors; f++) box(metal, x, f * 4.5 + 0.45, 8.6, 5.6, 0.17, 3.91);
          continue;
        }
        place(new T.CylinderGeometry(3.1, 3.1, roofY, 24), windows[0], j * 14, roofY / 2, 8.6);
        place(new T.CylinderGeometry(3.36, 3.36, 0.6, 24), trim, j * 14, roofY, 8.6);
      }
      break;
    case 'union':
      for (const j of [-1, 1]) {
        box(0xc9683e, j * 10, 5.1, 9.9, 16, 0.68, 3.6);
        for (let k = 0; k < 5; k++) post(j * (4 + k * 3.3), 11, 5, metal);
      }
      skylight(0, 0, 14, 8, 2.7);
      break;
    case 'alumniCenter':
      portico(6, 23, 9.7);
      hip(26, 6, roofY, 4);
      for (const j of [-1, 1]) box(0x7f3043, j * 14, roofY / 2, 10.12, 2.5, roofY - 2, 0.12);
      break;
    case 'extensionCenter':
      for (let i = 0; i < 3; i++) pavilion((i - 1) * 10, 9, 4 + i * 2);
      break;
    case 'partnershipCenter':
      for (const j of [-1, 1]) pavilion(j * 11, 10, 8);
      box(0x587587, 0, roofY + 6.4, 0, 13, 2.85, 5);
      break;
    case 'humanities':
      for (const x of [-14, -8, 8, 14]) {
        side(x, 8.66, 0, () => arch(1.66, 4));
        for (const j of [-1, 1]) post(x + j * 1.86, 9, 4);
      }
      break;
    case 'social':
      pavilion(-7, 20, 5.7);
      for (let k = 0; k < 6; k++) box(0x467477, 6 + k * 2.22, roofY / 2, 8.72, 0.6, roofY, 1.4);
      break;
    case 'law':
      portico(8, 32, roofY);
      if (style === 'brick') gable(35, 7, roofY + 0.4, 5.25);
      side(0, 9, 0, () => gable(35, 3.8, roofY + 0.4, 5.25, surface));
      break;
    case 'business':
      pavilion(7, 19, 7.4);
      for (let f = 1; f < floors; f++) box(0xb99252, 0, f * 4.5 + 0.65, 9, 38, 0.41, 1.7);
      break;
    case 'science':
      place(new T.CylinderGeometry(5, 5, 5, 24), trim, 9, roofY + 2.5, 0);
      place(new T.SphereGeometry(5, 24, 12, 0, pi * 2, 0, pi / 2), 0x7594a4, 9, roofY + 5, 0);
      box(metal, 9, roofY + 7, 0, 0.88, 6.1, 1.36);
      break;
    case 'engineering':
      for (let i = -1; i <= 1; i++) side(i * 11, 0, 0, () => gable(10.8, 15, roofY, 5, surface));
      for (const x of [-16, -13]) place(new T.CylinderGeometry(0.62, 1, 9, 12), metal, x, roofY + 4, -4);
      break;
    case 'information':
      for (let i = -2; i <= 2; i++) {
        box(metal, i * 6.7, y + 1.1, 0, 5.8, 0.32, 12);
        box(0x315a7c, i * 6.7, y + 1.34, 0, 5.55, 0.16, 11.7);
        for (const z of [-4, -2, 0, 2, 4]) box(trim, i * 6.7, y + 1.45, z, 5.5, 0.06, 0.1);
      }
      break;
    case 'medicine':
      for (const j of [-1, 1]) {
        box(0x32766f, j * 8, roofY / 2, 10, 2.8, roofY, 0.72);
        box(trim, j * 8, roofY - 2.4, 10.42, 2, 0.64, 0.2);
        box(trim, j * 8, roofY - 2.4, 10.42, 0.64, 2, 0.2);
      }
      skylight(0, 0, 10, 12, 2);
      break;
    case 'health':
      skylight(0, 0, 27, 11, 3.5);
      for (const x of [-15, 15]) box(0x51816b, x, roofY / 2, 8.82, 4, roofY, 1);
      break;
    case 'arts':
      for (let i = 0; i < 7; i++)
        place(
          unit,
          [0xad4636, 0xbb8637, 0x346b78][i % 3],
          (i - 3) * 5,
          roofY - 2,
          9,
          2.4,
          8 + (i % 3),
          1.1,
          -0.32,
        );
      break;
    case 'education':
      for (const j of [-1, 1]) {
        pavilion(j * 13, 8, 4.6, 0x9b5037);
        box(0x397a83, j * 8, 5, 9, 6, 0.75, 2.3);
      }
      break;
  }
}
