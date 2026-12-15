// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv, anchorOffset } from './common.mjs';

const SPARK_TILES = [
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];

function resetCore(instance) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(0),
    v = s.particles[0];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, 0, 0, 0.5, 0.5);
  p.scale.set([s.size, s.size, 1]);
  alpha(p, 0);
  const idx = (h.rand() >>> 0) % instance.count;
  h.Deg2Rad(f(f(idx) * f(360 / f(instance.count))));
  v.pos = [f(f(s.speed * 15) + s.anchor[0]), f(f(s.speed * 15) + s.anchor[1]), 0];
  p.pos.set(v.pos);
  v.trigger = 0;
  v.tick = 0;
  v.mode = 0;
}

function resetSpark(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = SPARK_TILES[(h.rand() >>> 0) % 3];
  uv(p, tu, tv, 0.5, 0.5);
  p.scale.set([f(s.size * 0.5), f(s.size * f(0.4)), 1]);
  alpha(p, 0);
  const idx = (h.rand() >>> 0) % instance.count,
    rad = h.Deg2Rad(f(f(idx) * f(360 / f(instance.count)))),
    ang = f(integer(f(rad * 1000)) / 1000),
    px = f(f(f(h.sin(ang) * 40) * s.speed) + s.anchor[0]),
    py = f(f(f(h.cos(ang) * 40) * s.speed) + s.anchor[1]),
    pz = f(h.frand() * 50);
  v.pos = [px, py, pz];
  p.pos.set(v.pos);
  let dx = f(px - s.anchor[0]),
    dy = f(py - s.anchor[1]),
    dz = 0;
  const len = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + 0)));
  if (len > 0) {
    dx = f(dx / len);
    dy = f(dy / len);
    dz = f(0 / len);
  }
  v.dir = [dx, dy, dz];
  const acosArg = f(f(f(dx * 0) - f(dy * 1)) + f(dz * 0));
  let rz = h.acos(acosArg);
  if (f(f(f(dy * 0) - f(dx * 1)) + f(dz * 0)) > 0) rz = f(rz * -1);
  p.rot.z = rz;
  v.trigger = 0;
  v.tick = 0;
  v.mode = 0;
}

export const lightball = {
  name: 'lightball-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    instance.blendMode = 1;
    s.anchor = [r[0], r[1]];
    s.size = f(r[2] / 100);
    s.speed = f(r[3] / 100);
    s.durations = [integer(r[4]), integer(r[5]), integer(r[6]), integer(r[7])];
    s.active = 1;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      trigger: 0,
      savedAlpha: 0,
      savedScale: 0,
    }));
    if (instance.count > 0) {
      resetCore(instance);
      for (let i = 1; i < instance.count; i++) resetSpark(instance, i);
    }
  },
  exec(instance) {
    if (!instance.count) return;
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance),
      trigger = integer(instance.parameters.values[8]);
    s.active = Math.min(s.active + 2, instance.count);

    // Particle 0: pulsing core
    {
      const p = instance.particle(0),
        v = s.particles[0];
      if (trigger !== v.trigger) {
        v.mode = 3;
        v.savedAlpha = (p.vertices[0].color >>> 24) & 255;
        v.savedScale = p.scale.x;
        v.trigger = trigger;
      }
      const e = integer(f((v.tick - v.mark) | 0));
      if (v.mode === 0) {
        opacity(p, h.LinearInt(0, 230, 0, f(s.durations[0]), f(e)));
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        const sc = h.LinearInt(s.size, f(s.size * f(1.2)), 0, f(s.durations[0]), f(e));
        p.scale.x = p.scale.y = sc;
        if (e > s.durations[0]) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        opacity(p, h.LinearInt(230, 160, 0, f(s.durations[1]), f(e)));
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        const sc = h.LinearInt(f(s.size * f(1.2)), f(s.size * f(1.1)), 0, f(s.durations[1]), f(e));
        p.scale.x = p.scale.y = sc;
        if (e > s.durations[1]) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        opacity(p, h.LinearInt(160, 230, 0, f(s.durations[2]), f(e)));
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        const sc = h.LinearInt(f(s.size * f(1.1)), f(s.size * f(1.2)), 0, f(s.durations[2]), f(e));
        p.scale.x = p.scale.y = sc;
        if (e > s.durations[2]) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 3) {
        opacity(p, h.LinearInt(f(v.savedAlpha), 0, 0, f(s.durations[3]), f(e)));
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        const sc = h.LinearInt(v.savedScale, f(s.size * f(0.1)), 0, f(s.durations[3]), f(e));
        p.scale.x = p.scale.y = sc;
      } else {
        resetCore(instance);
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }

    // Particles 1..active-1: inward converging sparks
    for (let i = 1; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (trigger !== v.trigger) {
        v.mode = 3;
        v.savedAlpha = (p.vertices[0].color >>> 24) & 255;
        v.savedScale = p.scale.x;
        v.trigger = trigger;
      }
      if (v.mode === 0) {
        const a = integer(h.LinearInt(0, 65, 0, 10, f(v.tick))) & 255;
        for (const vertex of p.vertices) {
          const c = vertex.color >>> 0,
            b = integer(f(f(c & 255) * f(0.985))) & 255,
            g = integer(f(f((c >>> 8) & 255) * f(0.985))) & 255,
            r = integer(f(f((c >>> 16) & 255) * f(0.985))) & 255;
          vertex.color = ((a << 24) | (r << 16) | (g << 8) | b) >>> 0;
        }
        v.pos[0] = f(f(v.dir[0] * s.speed) + v.pos[0]);
        v.pos[1] = f(f(v.dir[1] * s.speed) + v.pos[1]);
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        p.scale.x = h.LinearInt(f(s.size * 0.5), f(s.size * f(0.3)), 0, 30, f(v.tick));
        p.scale.y = h.LinearInt(f(s.size * f(0.4)), f(s.size * f(0.2)), 0, 30, f(v.tick));
        if (v.tick > 30) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = integer(f((v.tick - v.mark) | 0));
        opacity(p, h.LinearInt(65, 0, 0, 60, f(e)));
        v.pos[0] = f(f(v.dir[0] * s.speed) + v.pos[0]);
        v.pos[1] = f(f(v.dir[1] * s.speed) + v.pos[1]);
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        p.scale.x = h.LinearInt(f(s.size * f(0.3)), f(s.size * f(0.1)), 0, 60, f(e));
        p.scale.y = h.LinearInt(f(s.size * f(0.2)), f(s.size * f(0.1)), 0, 60, f(e));
        if (e > 60) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 3) {
        const e = integer(f((v.tick - v.mark) | 0));
        opacity(p, h.LinearInt(f(v.savedAlpha), 0, 0, f(s.durations[3]), f(e)));
        v.pos[0] = f(f(v.dir[0] * s.speed) + v.pos[0]);
        v.pos[1] = f(f(v.dir[1] * s.speed) + v.pos[1]);
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        p.scale.x = h.LinearInt(v.savedScale, f(s.size * f(0.1)), 0, f(s.durations[3]), f(e));
        p.scale.y = h.LinearInt(v.savedScale, f(s.size * f(0.1)), 0, f(s.durations[3]), f(e));
      } else {
        resetSpark(instance, i);
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
  },
};
