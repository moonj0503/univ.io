import * as T from 'three';
import { buildingSpec, FACILITIES } from './catalog.js';
import { landscapePlan } from './landscape.js';
import { site, seasonAt, sceneKey } from './campus-space.js';
import { campusCamera } from './camera.js';
import { buildWorld, batch, lightLamps } from './campus-world.js';
import { illuminate, setSeason } from './architecture.js';

const daylight = new T.Color(0xc9dbe1),
  dusk = new T.Color(0xe5ad8a),
  midnight = new T.Color(0x1b2b47);
const white = new T.Color(0xfff2da),
  warm = new T.Color(0xff9955),
  cool = new T.Color(0x9cc6ff);
const area = new T.BoxGeometry();
const actorMat = new T.MeshLambertMaterial();
function actors(scene) {
  const pool = new T.InstancedMesh(area, actorMat, 512);
  pool.frustumCulled = false;
  scene.add(pool);
  const obj = new T.Object3D(),
    color = new T.Color();
  return (walkers, vehicles) => {
    let i = 0;
    function block(x, y, z, w, h, d, c, angle = 0) {
      if (i >= pool.instanceMatrix.count) return;
      obj.position.set(x, y, z);
      obj.scale.set(w, h, d);
      obj.rotation.y = angle;
      obj.updateMatrix();
      pool.setMatrixAt(i, obj.matrix);
      pool.setColorAt(i++, color.set(c));
    }
    for (const p of walkers) {
      const { x, y: z, id, opacity } = p,
        s = 0.85 * opacity, ground = p.strolling ? .06 : .025;
      const step = Math.sin(p.stride) * 0.028 * s;
      for (const j of [-1, 1])
        block(x + j * 0.018 * s, 0.04 * s + ground, z + j * step, 0.027 * s, 0.08 * s, 0.03 * s, 0x29313c);
      block(
        x,
        0.12 * s + ground,
        z,
        0.083 * s,
        0.087 * s,
        0.059 * s,
        [0x345b85, 0xc25638, 0xffcc63, 0x4e7872][id % 4],
      );
      block(x, 0.19 * s + ground, z, 0.056 * s, 0.056 * s, 0.055 * s, 0xe3a979);
      block(x, 0.216 * s + ground, z, 0.062 * s, 0.024 * s, 0.06 * s, 0x392f29);
    }
    for (const p of vehicles) {
      const a = Math.atan2(p.dx, p.dy), d = p.size ?? .54;
      const paint = p.color ?? '#e5ac46', rise = p.rise ?? .13;
      const cabin = d * (p.roof ?? .91);
      const offset = p.kind === 'pickup' ? .07 : p.shuttle ? 0 : -.02;
      const x = p.x + p.dx * offset, z = p.y + p.dy * offset;
      block(p.x, .106, p.y, .22, .112, d, paint, a);
      block(x, .162 + rise / 2, z, .198, rise, cabin, 0x293c48, a);
      block(x, .172 + rise, z, .206, .02, cabin, p.shuttle ? 0xfff6de : paint, a);
      if (p.kind === 'taxi') block(x, .202 + rise, z, .1, .04, .052, 0xfff9cf, a);
      if (p.kind === 'pickup') block(p.x - p.dx * .133, .165, p.y - p.dy * .133, .174, .01, .153, 0x42494c, a);
      if (p.kind === 'van') block(x - p.dx * .088, .222, z - p.dy * .088, .204, .13, .22, paint, a);
      if (p.shuttle) for (const j of [-1, 0, 1])
        block(x + p.dx * j * .13, .222, z + p.dy * j * .13, .201, .13, .016, paint, a);
      for (const j of [-1, 1]) {
        const along = j * d * 0.5;
        block(p.x + p.dx * along, 0.108, p.y + p.dy * along, 0.165, 0.043, 0.012, j > 0 ? 0xfff7c0 : 0xc63423, a);
        block(p.x + p.dx * along * 0.64, 0.067, p.y + p.dy * along * 0.64, 0.238, 0.079, 0.079, 0x25262a, a);
      }
    }
    pool.count = i;
    pool.instanceMatrix.needsUpdate = true;
    if (pool.instanceColor) pool.instanceColor.needsUpdate = true;
  };
}

export function makeCampus3D(canvas, refresh, context) {
  const mobile = matchMedia('(pointer:coarse)').matches || innerWidth < 760;
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene(),
    world = new T.Group(),
    overlay = new T.Group();
  const controls = campusCamera(canvas, refresh);
  const { camera } = controls;
  const sky = new T.HemisphereLight(0xfffbef, 0xd6d9dd, 1.62);
  const sun = new T.DirectionalLight(0xffedce, 2.22);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
  sun.shadow.normalBias = 0.002;
  sun.shadow.bias = -0.00017;
  scene.background = daylight.clone();
  scene.add(world, overlay, sky, sun, sun.target);
  const move = actors(scene);
  const seasonNames = ['봄', '여름', '가을', '겨울'];
  let revision,
    overlayKey,
    screen = '',
    quality = mobile ? 1 : 1.5;
  let lastTime = 0,
    slowFrames = 0;
  function draw(state, options) {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    const buildings = state?.buildings ?? [],
      day = state?.day ?? 0;
    const { grid, night, sunset, walkers, vehicles } = options;
    const time = performance.now();
    if (controls.moving && time - lastTime > 45 && time - lastTime < 1000) {
      if (++slowFrames >= 10) {
        quality = Math.max(0.75, quality - 0.25);
        slowFrames = 0;
      }
    }
    lastTime = time;
    const size = [width, height, quality].join('/');
    if (screen !== size) {
      renderer.setPixelRatio(Math.min(devicePixelRatio, quality));
      renderer.setSize(width, height, false);
      screen = size;
    }
    controls.resize(grid, width, height);
    const focus =
      controls.distance < 16
        ? {
            x: Math.round(controls.target.x / 3) * 3,
            z: Math.round(controls.target.z / 3) * 3,
            distance: buildings.length > 18 ? 5 : 8,
          }
        : null;
    const key = options.sceneRevision + '/' + (focus ? focus.x + ',' + focus.z : 'far');
    if (key !== revision) {
      const season = seasonAt(day);
      setSeason(season);
      canvas.dataset.season = seasonNames[season];
      buildWorld(world, buildings, day, options, season, focus ?? { x: 0, z: 0, distance: 0 });
      const radius = Math.hypot(grid.width, grid.height) * 0.56;
      sun.target.position.set((grid.left ?? 0) + grid.width / 2, 0, (grid.top ?? 0) + grid.height / 2);
      sun.position.copy(sun.target.position).add(new T.Vector3(-16, 26, 17));
      Object.assign(sun.shadow.camera, {
        left: -radius,
        right: radius,
        top: radius,
        bottom: -radius,
        near: 0.1,
        far: 80,
      });
      sun.shadow.camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
      revision = key;
    }
    const { preview, planned = [], pavingPreview, parcels, selectedIds, cursor } = options;
    const stamp = options.overlayRevision;
    if (stamp !== overlayKey) {
      const { box, finish, select } = batch(overlay);
      function outline(x, z, w, d, color, fill = false) {
        if (fill) box(color, x + w / 2, 0.072, z + d / 2, w - 0.055, 0.024, d - 0.055);
        for (const j of [0, 1]) {
          box(color, x + j * w, 0.109, z + d / 2, 0.05, 0.08, d);
          box(color, x + w / 2, 0.109, z + j * d, w, 0.08, 0.05);
        }
      }
      const selected = buildings.filter(b => selectedIds.includes(b.id));
      if (selected.length > 1 && FACILITIES[selected[0].type].group === 'landscape') {
        for (const { x, y: z, dx, dy } of landscapePlan(selected).edges)
          box(0xffb13e, x, .109, z, dx ? .05 : 1, .08, dy ? .05 : 1);
      } else for (const b of selected) {
        const s = site(b, day);
        outline(b.x, b.y, s.width, s.height, 0xffb13e);
      }
      for (const p of parcels) outline(p.x, p.y, p.size, p.size, p.selected ? 0xe98746 : 0xd9c6a1, true);
      if (pavingPreview)
        for (const p of pavingPreview.cells)
          outline(
            p.x,
            p.y,
            1,
            1,
            pavingPreview.ok ? (pavingPreview.remove ? 0xffb658 : 0x5ecfa0) : 0xe64a45,
            true,
          );
      function drawSite(preview, color) {
        const { width: w, height: d } = buildingSpec(preview);
        outline(preview.x, preview.y, w, d, color, true);
        const x = preview.x + w / 2, z = preview.y + d / 2;
        select(null, preview, x, z);
        const tip = z + FACILITIES[preview.type].height / 2 - .1;
        box(0xffffff, x, .15, tip - .32, .1, .04, .58);
        for (const j of [-1, 1]) box(0xffffff, x + j * .12, .15, tip - .14, .1, .04, .4, -j * Math.PI / 4);
        select(null);
      }
      for (const site of planned) drawSite(site, 0x3388cb);
      if (preview) drawSite(preview, preview.ok ? 0x37bb8a : 0xe25043);
      else if (cursor) outline(cursor.x, cursor.y, 1, 1, 0xffda67);
      finish();
      overlayKey = stamp;
    }
    sky.intensity = 1.65 - night * 1.04;
    sky.color.copy(white).lerp(cool, night);
    sun.intensity = 2.34 - night * 1.94;
    sun.color.copy(white).lerp(warm, sunset).lerp(cool, night);
    scene.background.copy(daylight).lerp(dusk, sunset).lerp(midnight, night);
    illuminate(night);
    lightLamps(night);
    move(walkers, vehicles);
    renderer.render(scene, camera);
  }
  function cell(x, y) {
    const p = controls.point(x, y);
    return p ? { x: Math.floor(p.x), y: Math.floor(p.z) } : { x: -1, y: -1 };
  }
  function structureAt(state, x, y) {
    // Resolve the closest visible surface, including the space above lower wings.
    const picker = new T.Raycaster();
    picker.ray.copy(controls.cast(x, y));
    const hit = picker.intersectObjects(
      world.children.filter((mesh) => !mesh.material.transparent),
      false,
    )[0];
    const id = hit?.object.userData.owners[hit.instanceId];
    return state.buildings.find((b) => b.id === id);
  }
  function groupMarker(group, day) {
    const sites = group.map((b) => site(b, day));
    const x = sites.reduce((sum, b) => sum + b.x, 0) / sites.length;
    const z = sites.reduce((sum, b) => sum + b.z, 0) / sites.length;
    const nearest = sites.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) <= Math.hypot(b.x - x, b.z - z) ? a : b));
    return controls.project(nearest.x, nearest.rise + 0.12, nearest.z);
  }
  return {
    draw,
    cell,
    structureAt,
    sceneKey,
    groupMarker,
    controls,
    parcelCenter: (p, size) => controls.project(p.x + size / 2, 0.1, p.y + size / 2),
  };
}
