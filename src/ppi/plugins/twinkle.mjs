// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { appendWander } from './path-wander.mjs';

const TILES = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];

function resetTwinkle(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = TILES[h.rand() & 3];
  uv(p, tu, tv, 0.5, 0.5);
  const sc = f(f(f(h.frand() * f(0.1)) + f(0.9)) * s.scale);
  p.scale.set([sc, sc, 1]);
  alpha(p, 0);
  const px = f(f(h.frand() * 1480) - 100),
    py = f(f(h.frand() * 920) - 100),
    pz = 0;
  p.pos.set([px, py, pz]);
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
  v.peakAlpha = ((h.rand() >>> 0) % 100) + 156;
  if (!v.path) v.path = spline();
  clearSpline(v.path);
  addPoint(v.path, [px, py, pz]);

  const dx0 = f(f(h.frand() * s.rangeX) - s.biasX);
  let dy0;
  if (s.dirMode === 1) dy0 = f(f(f(h.frand() * s.rangeY) + f(0.05)) * -1);
  else if (s.dirMode === 2) dy0 = f(f(h.frand() * s.rangeY) - f(s.rangeY * 0.5));
  else dy0 = f(f(h.frand() * s.rangeY) + f(0.05));
  let nx = dx0,
    ny = dy0,
    nz = 0;
  const len0 = f(Math.sqrt(f(f(f(ny * ny) + f(nx * nx)) + 0)));
  if (len0 > 0) {
    nx = f(nx / len0);
    ny = f(ny / len0);
    nz = f(0 / len0);
  }
  const step0 = f(f(h.frand() * s.distance) + s.distance),
    p1 = [f(px + f(step0 * nx)), f(py + f(step0 * ny)), f(pz + f(step0 * nz))];
  addPoint(v.path, p1);

  let vx = f(p1[0] - px),
    vy = f(p1[1] - py),
    vz = f(p1[2] - pz);
  const vlen = f(Math.sqrt(f(f(f(vy * vy) + f(vx * vx)) + f(vz * vz))));
  if (vlen > 0) {
    vx = f(vx / vlen);
    vy = f(vy / vlen);
    vz = f(vz / vlen);
  }
  appendWander(h, v.path, p1, [vx, vy, vz], s.distance, 360);
  prepareSpline(v.path, f((s.durations[0] + s.durations[1] + s.durations[2]) | 0), s.magnitude);
}

function resetPrewarm(instance, index) {
  resetTwinkle(instance, index);
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index],
    total = (s.durations[0] + s.durations[1] + s.durations[2]) | 0;
  v.tick = integer(f(h.frand() * f(total)));
  if (v.tick > s.durations[0]) {
    v.mode++;
    v.mark = (v.mark + s.durations[0]) | 0;
    opacity(p, 255);
  }
  if (v.tick > s.durations[1]) {
    v.mode++;
    v.mark = (v.mark + s.durations[1]) | 0;
  }
}

export const twinkle = {
  name: 'twinkle-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.scale = Math.max(f(0.01), f(r[4] / 100));
    s.distance = r[5];
    s.magnitude = f(r[5] * 1.25);
    s.durations = [
      Math.max(0, integer(r[6])),
      Math.max(0, integer(r[7])),
      Math.max(0, integer(r[8])),
    ];
    s.biasX = f(r[9] / 100);
    s.rangeX = f(r[10] / 100);
    s.dirMode = integer(r[11]);
    s.rangeY = f(r[12] / 100);
    s.emitMod = Math.min(60, Math.max(1, (61 - integer(r[13])) | 0));
    s.emitStep = integer(r[14]);
    s.prewarm = integer(r[15]);
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, () => ({}));
    if (s.prewarm) {
      s.active = instance.count >>> 1;
      for (let i = 0; i < s.active; i++) resetPrewarm(instance, i);
      for (let i = s.active; i < instance.count; i++) resetTwinkle(instance, i);
    } else {
      s.active = 1;
      for (let i = 0; i < instance.count; i++) resetTwinkle(instance, i);
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    if ((h.rand() >>> 0) % s.emitMod === 0) s.active = (s.active + s.emitStep) | 0;
    s.active = Math.min(s.active, instance.count);
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        p.pos.set(sampleSpline(v.path, f(v.tick)));
        const base = f(integer(h.LinearInt(0, f(v.peakAlpha), 0, f(s.durations[0]), f(v.tick)))),
          tw = h.TriWave(f(v.tick), 8);
        opacity(p, f(f(f(tw * base) * f(0.1)) + f(base * f(0.9))));
        if (v.tick > s.durations[0]) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = (v.tick - v.mark) | 0;
        p.pos.set(sampleSpline(v.path, f(v.tick)));
        const base = f(v.peakAlpha),
          tw = h.TriWave(f(v.tick), 8);
        opacity(p, f(f(f(tw * base) * f(0.1)) + f(base * f(0.9))));
        if (e > s.durations[1]) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = (v.tick - v.mark) | 0;
        p.pos.set(sampleSpline(v.path, f(v.tick)));
        const base = f(integer(h.LinearInt(f(v.peakAlpha), 0, 0, f(s.durations[2]), f(e)))),
          tw = h.TriWave(f(v.tick), 8);
        opacity(p, f(f(f(tw * base) * f(0.1)) + f(base * f(0.9))));
        if (e > s.durations[2]) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetTwinkle(instance, i);
      }
      v.tick = (v.tick + step) | 0;
    }
  },
};
