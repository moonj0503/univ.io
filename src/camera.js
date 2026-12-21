import * as T from 'three';

// Coordinates are in campus cells. The horizontal plane is XZ, elevation is Y.
export function campusCamera(canvas, refresh) {
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.025, 260);
  const target = new T.Vector3(),
    ray = new T.Raycaster(),
    ground = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const pointers = new Map();
  let viewportWidth,
    viewportHeight,
    yaw,
    pitch,
    distance,
    initial,
    grid,
    blocked = false,
    pending = false;
  function update() {
    pitch = T.MathUtils.clamp(pitch, 0.15, 1.53);
    distance = T.MathUtils.clamp(distance, 1.5, initial / 0.55);
    camera.top = distance / 2;
    camera.bottom = -camera.top;
    camera.right = (camera.top * viewportWidth) / viewportHeight;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    camera.position.setFromSphericalCoords(90, Math.PI / 2 - pitch, yaw).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
  function changed() {
    update();
    if (!pending) {
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        refresh();
      });
    }
  }
  function reset() {
    distance = initial;
    pitch = Math.asin(37 / 72);
    yaw = Math.PI / 4;
    target.set((grid.left ?? 0) + grid.width / 2, 0, (grid.top ?? 0) + grid.height / 2);
    update();
  }
  function resize(next, width, height) {
    const sameGrid = grid?.width === next.width && grid.height === next.height &&
      grid.left === next.left && grid.top === next.top;
    if (
      sameGrid &&
      viewportWidth === width &&
      viewportHeight === height
    )
      return;
    viewportWidth = width;
    viewportHeight = height;
    // Match the original isometric tile projection and map margins at 1×.
    const ratio = distance / initial;
    const span = next.width + next.height;
    const scale = Math.min(width / (span * 36 + 290), height / (span * 18.5 + 206));
    initial = height / (36 * Math.SQRT2 * scale);
    if (!sameGrid) {
      grid = next;
      reset();
    } else {
      distance = initial * ratio;
      update();
    }
  }
  function cast(x, y) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera({ x: ((x - r.left) / r.width) * 2 - 1, y: 1 - ((y - r.top) / r.height) * 2 }, camera);
    return ray.ray;
  }
  function point(x, y) {
    return cast(x, y).intersectPlane(ground, new T.Vector3());
  }
  function zoom(factor, x, y) {
    if (!grid) return;
    const old = x === undefined ? null : point(x, y);
    distance /= factor;
    update();
    const next = old && point(x, y);
    if (next) target.add(old.sub(next));
    changed();
  }
  function project(x, y, z) {
    const p = new T.Vector3(x, y, z).project(camera);
    if (Math.abs(p.z) > 1) return { x: -1000, y: -1000 };
    return { x: ((1 + p.x) * viewportWidth) / 2, y: ((1 - p.y) * viewportHeight) / 2 };
  }
  function pair() {
    const [a, b] = pointers.values();
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      length: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (!grid) return;
    if (e.button === 1) e.preventDefault();
    blocked = pointers.size > 0 || e.button !== 0;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, rotate: e.button === 2 || e.shiftKey });
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (!blocked && Math.hypot(dx, dy) < 5) return;
    blocked = true;
    canvas.classList.add('is-panning');
    const before = pointers.size >= 2 ? pair() : null;
    if (!before) {
      if (p.rotate) {
        yaw -= dx * 0.008;
        pitch += dy * 0.006;
      } else {
        const a = point(p.x, p.y),
          b = point(e.clientX, e.clientY);
        if (a && b) target.add(a.sub(b));
      }
    }
    p.x = e.clientX;
    p.y = e.clientY;
    if (before) {
      const after = pair();
      yaw += after.angle - before.angle;
      pitch += (after.y - before.y) * 0.006;
      zoom(after.length / before.length, after.x, after.y);
    } else changed();
  });
  function end(e) {
    pointers.delete(e.pointerId);
    if (!pointers.size) canvas.classList.remove('is-panning');
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, end);
  canvas.addEventListener(
    'click',
    (e) => {
      if (blocked) e.stopImmediatePropagation();
    },
    true,
  );
  return {
    camera,
    target,
    resize,
    cast,
    point,
    project,
    zoom,
    reset: () => {
      if (grid) {
        reset();
        changed();
      }
    },
    get scale() {
      return initial / distance;
    },
    get distance() {
      return distance;
    },
    get moving() {
      return pointers.size > 0 && blocked;
    },
  };
}
