// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv } from './common.mjs';

const HALF_PI_F64 = Math.PI * 0.5;
const PI_F32 = f(Math.PI);
const TILES_TOP = [
  [0, 0],
  [0.5, 0],
];
const TILES_2X2 = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];
const TILES_SPARK = [
  [0, 0.5],
  [0.25, 0.5],
  [0, 0.75],
  [0.25, 0.75],
];

function trigEase(h, from, to, t, duration, x0, x1, y0, y1) {
  const clamped = t < 1 ? 1 : t;
  if (f(integer(clamped) >>> 0) >= duration) return [...to];
  const ax = h.Deg2Rad(x0),
    bx = h.Deg2Rad(x1),
    dx = f(to[0] - from[0]),
    angX = h.LinearInt(ax, bx, 0, duration, clamped),
    ox = f(f(f(h.cos(angX) - h.cos(ax)) * dx) + from[0]);
  const ay = h.Deg2Rad(y0),
    by = h.Deg2Rad(y1),
    dy = f(to[1] - from[1]),
    angY = h.LinearInt(ay, by, 0, duration, clamped),
    oy = f(from[1] - f(f(h.sin(angY) - h.sin(ay)) * dy));
  const az = h.Deg2Rad(x0),
    bz = h.Deg2Rad(x1),
    dz = f(to[2] - from[2]),
    angZ = h.LinearInt(az, bz, 0, duration, clamped),
    oz = f(f(f(h.cos(angZ) - h.cos(az)) * dz) + from[2]);
  return [ox, oy, oz];
}

function seedEase(h, from, to, t, duration) {
  return trigEase(h, from, to, t, duration, 180, 90, 90, 180);
}

function protectEase(h, from, to, t, duration) {
  return trigEase(h, from, to, t, duration, 90, 0, 180, 270);
}

function resetSeed(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = TILES_TOP[h.rand() & 1];
  uv(p, tu, tv, 0.5, 0.5);
  alpha(p, 0);
  const dx = f(f(f(h.frand() * 2) - 1) * 700),
    dy = f(f(f(h.frand() * 2) - 1) * 400);
  v.p0 = [f(f(dx / 4) + s.origin[0]), f(f(dy / 4) + s.origin[1]), f(0 + s.origin[2])];
  const dist = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + 0)));
  v.p1 = [f(s.origin[0] + dx), f(s.origin[1] + dy), f(f(dist / 1000) * -1)];
  const r0 = h.frand(),
    baseAng = f(
      (2 * ((h.rand() & 1) !== 0 ? 1 : 0) - 1) * (f(f(r0 * 2) - 1) * HALF_PI_F64 + HALF_PI_F64),
    );
  v.r0 = [0, 0, baseAng];
  const r1z = (h.rand() & 1) !== 0 ? f(f(dist / 200) + baseAng) : f(baseAng - f(dist / 200));
  v.r1 = [0, 0, r1z];
  const sc0 = f(f(dist / 100) * s.scaleParam);
  v.s0 = [sc0, sc0, 1];
  v.s1 = [f(sc0 * f(1.01)), f(sc0 * f(1.01)), f(1 * f(1.01))];
  v.tick = 0;
  v.mode = 0;
  v.started = 0;
  v.total = f(s.d1 + s.d0);
}

export const seed = {
  name: 'seed-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.origin = [r[0], r[1], 0];
    s.scaleParam = f(r[2] / 1000);
    s.d0 = r[3];
    s.d1 = r[4];
    s.phase = 0;
    s.paused = 0;
    s.active = 0;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      started: 0,
      total: 0,
      p0: [0, 0, 0],
      p1: [0, 0, 0],
      s0: [0, 0, 0],
      s1: [0, 0, 0],
      r0: [0, 0, 0],
      r1: [0, 0, 0],
      vx: 0,
      vy: 0,
    }));
    for (let i = 0; i < instance.count; i++) resetSeed(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    s.active = Math.min((s.active + 4) | 0, instance.count);
    if (s.active === instance.count) {
      const cmd = instance.parameters.values[5];
      if (cmd !== f(s.phase)) {
        s.phase = integer(cmd);
        s.paused = s.phase === 1 ? 1 : 0;
      }
    }
    if (s.paused) return;
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (s.phase === 2 && v.mode < 3 && v.started) v.mode = 3;
      if (v.mode === 0) {
        v.started = 1;
        const pos = seedEase(h, v.p0, v.p1, f(v.tick), v.total);
        p.pos.x = pos[0];
        p.pos.y = pos[1];
        const rot = seedEase(h, v.r0, v.r1, f(v.tick), v.total);
        p.rot.z = rot[2];
        const sc = seedEase(h, v.s0, v.s1, f(v.tick), v.total);
        p.scale.x = sc[0];
        p.scale.y = sc[1];
        opacity(p, h.LinearInt(0, 255, 0, s.d0, f(v.tick)));
        if (f(v.tick) > s.d0) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = (v.tick - v.mark) | 0,
          pos = seedEase(h, v.p0, v.p1, f(v.tick), v.total);
        p.pos.x = pos[0];
        p.pos.y = pos[1];
        const rot = seedEase(h, v.r0, v.r1, f(v.tick), v.total);
        p.rot.z = rot[2];
        const sc = seedEase(h, v.s0, v.s1, f(v.tick), v.total);
        p.scale.x = sc[0];
        p.scale.y = sc[1];
        if (f(e) > s.d1) {
          v.mode = 99;
          v.mark = v.tick;
        }
      } else if (v.mode === 3 || v.mode === 4) {
        if (v.mode === 3) {
          const [tu, tv] = TILES_SPARK[h.rand() & 3];
          uv(p, tu, tv, 0.25, 0.25);
          const s0 = f(f(h.frand() * 2) - 1);
          v.vx = f(f(h.frand() * 2) * s0);
          v.vy = f(f(f(h.frand() * 5) + 0.5) * -1);
          v.mark = v.tick;
          v.mode = 4;
        }
        const e = (v.tick - v.mark) | 0;
        p.pos.x = f(v.vx + p.pos.x);
        p.pos.y = f(v.vy + p.pos.y);
        opacity(p, h.LinearInt(180, 0, 0, 40, f(e)));
        if (e > 40) {
          v.mode = 5;
          v.mark = v.tick;
        }
      } else if (v.mode !== 5) {
        resetSeed(instance, i);
      }
      v.tick = (v.tick + step) | 0;
    }
  },
};

function resetSeedRot(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = TILES_2X2[h.rand() & 3];
  uv(p, tu, tv, 0.5, 0.5);
  alpha(p, 0);
  const sx = f(f(h.frand() * 2) - 1),
    dx = f(f(h.frand() * 1400) * sx),
    sy = f(f(h.frand() * 2) - 1),
    dy = f(f(h.frand() * 800) * sy);
  v.p0 = [f(f(dx / 10) + s.origin[0]), f(f(dy / 10) + s.origin[1]), 0];
  v.p1 = [f(s.origin[0] + dx), f(s.origin[1] + dy), 800];
  v.fadeOnHold = v.p1[0] < 980 && v.p1[0] > 300 && v.p1[1] < 620 && v.p1[1] > 100 ? 1 : 0;
  v.r0 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const r = h.frand(),
      mag = f(f(r * 2) - 1) * HALF_PI_F64 + HALF_PI_F64,
      sign = 2 * ((h.rand() & 1) !== 0 ? 1 : 0) - 1;
    v.r0[k] = f(sign * mag);
  }
  v.r1 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const base = f(f(h.frand() * PI_F32) + f(v.r0[k] + PI_F32)),
      sign = 2 * ((h.rand() & 1) !== 0 ? 1 : 0) - 1;
    v.r1[k] = f(f(sign) * base);
  }
  v.s0 = [s.scaleParam, s.scaleParam, 1];
  v.s1 = [f(s.scaleParam * f(1.01)), f(s.scaleParam * f(1.01)), f(1 * f(1.01))];
  v.tick = 0;
  v.mode = 0;
  v.started = 0;
  v.total = f(s.d1 + s.d0);
}

export const seedrot = {
  name: 'seedrot-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.origin = [r[0], r[1], 0];
    s.scaleParam = f(r[2] / 1000);
    s.d0 = r[3];
    s.d1 = r[4];
    s.phase = 0;
    s.paused = 0;
    s.active = 0;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      started: 0,
      fadeOnHold: 0,
      total: 0,
      p0: [0, 0, 0],
      p1: [0, 0, 0],
      s0: [0, 0, 0],
      s1: [0, 0, 0],
      r0: [0, 0, 0],
      r1: [0, 0, 0],
      vx: 0,
      vy: 0,
    }));
    for (let i = 0; i < instance.count; i++) resetSeedRot(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    s.active = Math.min((s.active + 4) | 0, instance.count);
    if (s.active === instance.count) {
      const cmd = instance.parameters.values[5];
      if (cmd !== f(s.phase)) {
        s.phase = integer(cmd);
        s.paused = s.phase === 1 ? 1 : 0;
      }
    }
    if (s.paused) return;
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (s.phase === 2 && v.mode < 3 && v.started) v.mode = 3;
      if (v.mode === 0) {
        v.started = 1;
        const pos = seedEase(h, v.p0, v.p1, f(v.tick), v.total);
        p.pos.set(pos);
        const rot = seedEase(h, v.r0, v.r1, f(v.tick), v.total);
        p.rot.set([rot[2], rot[2], rot[2]]);
        const sc = seedEase(h, v.s0, v.s1, f(v.tick), v.total);
        p.scale.x = sc[0];
        p.scale.y = sc[1];
        opacity(p, h.LinearInt(0, 255, 0, s.d0, f(v.tick)));
        if (f(v.tick) > s.d0) {
          v.mark = v.tick;
          v.mode = v.fadeOnHold ? 2 : 1;
        }
      } else if (v.mode === 1 || v.mode === 2) {
        const e = (v.tick - v.mark) | 0,
          pos = seedEase(h, v.p0, v.p1, f(v.tick), v.total);
        p.pos.set(pos);
        const rot = seedEase(h, v.r0, v.r1, f(v.tick), v.total);
        p.rot.set([rot[2], rot[2], rot[2]]);
        const sc = seedEase(h, v.s0, v.s1, f(v.tick), v.total);
        p.scale.x = sc[0];
        p.scale.y = sc[1];
        if (v.mode === 2) opacity(p, h.LinearInt(255, 0, 0, s.d1, f(e)));
        if (f(e) > s.d1) {
          v.mode = 99;
          v.mark = v.tick;
        }
      } else if (v.mode === 4) {
        const e = (v.tick - v.mark) | 0;
        p.pos.x = f(v.vx + p.pos.x);
        p.pos.y = f(v.vy + p.pos.y);
        opacity(p, h.LinearInt(180, 0, 0, 40, f(e)));
        if (e > 40) {
          v.mode = 5;
          v.mark = v.tick;
        }
      } else if (v.mode !== 5) {
        resetSeedRot(instance, i);
      }
      v.tick = (v.tick + step) | 0;
    }
  },
};

function resetProtect2(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = TILES_2X2[h.rand() & 3];
  uv(p, tu, tv, 0.5, 0.5);
  const sc = f(f(h.frand() * s.scale) + f(s.scale * 0.5));
  v.scale = sc;
  p.scale.set([sc, sc, 1]);
  const sign = 2 * ((h.rand() & 1) !== 0 ? 1 : 0) - 1,
    rv = f(f(f(h.frand() * f(0.02)) + f(0.02)) * f(sign));
  p.rot.set([0, 0, rv]);
  v.rotVel = f(rv * 3);
  alpha(p, 0);
  let nx = 0,
    ny = 0;
  for (let tries = 0; tries < 10; tries++) {
    const rx = f(h.frand() - 0.5),
      ry = f(h.frand() - 0.5),
      len = f(Math.sqrt(f(f(f(ry * ry) + f(rx * rx)) + 0)));
    let nz = 0;
    if (len > 0) {
      nx = f(rx / len);
      ny = f(ry / len);
      nz = f(0 / len);
    } else {
      nx = rx;
      ny = ry;
    }
    if (f(f(f(ny * ny) + f(nx * nx)) + f(nz * nz)) > f(-0.7)) break;
  }
  const px = f(f(h.frand() * f(s.radX * nx)) + s.origin[0]),
    py = f(f(h.frand() * f(s.radY * ny)) + s.origin[1]),
    pz = f(v.scale + 0);
  p.pos.set([px, py, pz]);
  v.p0 = [px, py, pz];
  v.cur = [px, py, pz];
  const dir = [f(px - s.origin[0]), f(py - s.origin[1]), f(pz - s.origin[2])];
  h.VecNormalize(dir);
  const mag = f(h.frand() + f(0.05));
  v.p1 = [
    f(v.cur[0] + f(f(dir[0] * s.push) * mag)),
    f(v.cur[1] + f(f(dir[1] * s.push) * mag)),
    f(v.cur[2] + f(f(dir[2] * s.push) * mag)),
  ];
  v.tick = 0;
  v.mode = 0;
  v.total = f(f(s.d1 + s.d0) + s.d2);
}

export const protect2 = {
  name: 'protect2-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    instance.blendMode = 1;
    s.origin = [r[0], r[1], 0];
    s.scale = f(r[2] / 100);
    s.radX = r[3];
    s.radY = r[4];
    s.push = r[5];
    s.d0 = r[6];
    s.d1 = r[7];
    s.d2 = r[8];
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      scale: 0,
      rotVel: 0,
      total: 0,
      p0: [0, 0, 0],
      cur: [0, 0, 0],
      p1: [0, 0, 0],
    }));
    for (let i = 0; i < instance.count; i++) resetProtect2(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    for (let i = 0; i < instance.count; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        v.cur = protectEase(h, v.p0, v.p1, f(v.tick), v.total);
        v.p1[1] = f(f(f(v.tick) * f(0.002)) + v.p1[1]);
        p.pos.set(v.cur);
        const rot = protectEase(h, [0, 0, v.rotVel], [0, 0, 0], f(v.tick), v.total);
        p.rot.z = f(rot[2] + p.rot.z);
        opacity(p, h.LinearInt(0, 255, 0, s.d0, f(v.tick)));
        if (f(v.tick) > s.d0) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = (v.tick - v.mark) | 0;
        v.cur = protectEase(h, v.p0, v.p1, f(v.tick), v.total);
        v.p1[1] = f(f(f(v.tick) * f(0.002)) + v.p1[1]);
        p.pos.set(v.cur);
        const rot = protectEase(h, [0, 0, v.rotVel], [0, 0, 0], f(v.tick), v.total);
        p.rot.z = f(rot[2] + p.rot.z);
        if (f(e) > s.d1) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = (v.tick - v.mark) | 0;
        v.cur = protectEase(h, v.p0, v.p1, f(v.tick), v.total);
        v.p1[1] = f(f(f(v.tick) * f(0.002)) + v.p1[1]);
        p.pos.set(v.cur);
        const rot = protectEase(h, [0, 0, v.rotVel], [0, 0, 0], f(v.tick), v.total);
        p.rot.z = f(rot[2] + p.rot.z);
        opacity(p, h.LinearInt(255, 0, 0, s.d2, f(e)));
        if (f(e) > s.d2) {
          v.mode = 9;
          v.mark = v.tick;
        }
      }
      v.tick = (v.tick + step) | 0;
    }
  },
};
