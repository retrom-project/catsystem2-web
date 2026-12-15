// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv, anchorOffset } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';

const TILES = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];

function resetTorch(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = TILES[h.rand() & 3];
  uv(p, tu, tv, 0.5, 0.5);
  const sc = f(f(h.frand() * s.scale) + s.scale);
  p.scale.set([sc, sc, 1]);
  alpha(p, 0);
  p.pos.set(s.anchor);
  p.rot.z = f(h.frand() * f(Math.PI));
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
  if (!v.path) v.path = spline();
  clearSpline(v.path);
  addPoint(v.path, s.anchor);
  // Two RNG draws in original constructor-defaulted spin/jitter path.
  h.frand();
  v.spinZ = 0;
  h.frand();
  const baseX = 0,
    baseY = -1,
    neg = h.Deg2Rad(-50),
    pos = h.Deg2Rad(50),
    mx = f(f(h.cos(neg) * baseX) - f(h.sin(neg) * baseY)),
    my = f(f(h.sin(neg) * baseX) + f(h.cos(neg) * baseY)),
    px = f(f(h.cos(pos) * baseX) - f(h.sin(pos) * baseY)),
    py = f(f(h.sin(pos) * baseX) + f(h.cos(pos) * baseY)),
    wx = h.sqrt(h.pow(f(px - mx), 2)),
    nx0 = f(baseX + f(f(h.frand() * wx) - f(wx * 0.5))),
    wy = h.sqrt(h.pow(f(py - my), 2)),
    ny0 = f(f(f(h.frand() * wy) - f(wy * 0.5)) + baseY),
    len = f(Math.sqrt(f(f(f(ny0 * ny0) + f(nx0 * nx0)) + 0)));
  let dx = nx0,
    dy = ny0,
    dz = 0;
  if (len > 0) {
    dx = f(nx0 / len);
    dy = f(ny0 / len);
    dz = f(0 / len);
  }
  const speed = f(f(h.frand() * s.distance) + s.distance),
    vx = f(speed * dx),
    vy = f(speed * dy),
    vz = f(speed * dz),
    p1 = [f(s.anchor[0] + vx), f(s.anchor[1] + vy), f(s.anchor[2] + vz)],
    vx2 = f(vx * -1),
    p2 = [f(p1[0] + vx2), f(p1[1] + vy), f(p1[2] + vz)],
    vx3 = f(f(vx2 * -1) * f(0.3)),
    vy3 = f(vy * f(0.3)),
    p3 = [f(p2[0] + vx3), f(p2[1] + vy3), f(p2[2] + vz)],
    vx4 = f(vx3 * -1),
    p4 = [f(p3[0] + vx4), f(p3[1] + vy3), f(p3[2] + vz)];
  addPoint(v.path, p1);
  addPoint(v.path, p2);
  addPoint(v.path, p3);
  addPoint(v.path, p4);
  prepareSpline(v.path, f((s.durations[0] + s.durations[1] + s.durations[2]) | 0), 30);
}

function resetPrewarm(instance, index) {
  resetTorch(instance, index);
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index],
    total = (s.durations[0] + s.durations[1] + s.durations[2]) | 0;
  v.tick = integer(f(h.frand() * f(total)));
  if (v.tick > s.durations[0]) {
    v.mode++;
    v.mark = (v.mark + s.durations[0]) | 0;
    opacity(p, 70);
  }
  if (v.tick > s.durations[1]) {
    v.mode++;
    v.mark = (v.mark + s.durations[1]) | 0;
  }
}

export const torch = {
  name: 'torch-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1], 0];
    s.scale = Math.max(f(0.01), f(r[2] / 100));
    s.distance = r[3];
    s.durations = [
      Math.max(0, integer(r[4])),
      Math.max(0, integer(r[5])),
      Math.max(0, integer(r[6])),
    ];
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, () => ({}));
    s.active = instance.count >>> 1;
    for (let i = 0; i < s.active; i++) resetPrewarm(instance, i);
    for (let i = s.active; i < instance.count; i++) resetTorch(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if ((h.rand() >>> 0) % 1 === 0) s.active++;
    s.active = Math.min(s.active, instance.count);
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        p.pos.set(sampleSpline(v.path, f(v.tick)));
        p.rot.z = f(v.spinZ + p.rot.z);
        opacity(p, h.LinearInt(0, 70, 0, f(s.durations[0]), f(v.tick)));
        if (v.tick > s.durations[0]) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = (v.tick - v.mark) | 0;
        p.pos.set(sampleSpline(v.path, f(v.tick)));
        p.rot.z = f(v.spinZ + p.rot.z);
        if (e > s.durations[1]) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = (v.tick - v.mark) | 0;
        p.pos.set(sampleSpline(v.path, f(v.tick)));
        p.rot.z = f(v.spinZ + p.rot.z);
        opacity(p, h.LinearInt(70, 0, 0, f(s.durations[2]), f(e)));
        if (e > s.durations[2]) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetTorch(instance, i);
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
  },
};
