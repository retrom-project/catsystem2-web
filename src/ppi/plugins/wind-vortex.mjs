// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv, anchorOffset } from './common.mjs';
import { makeArcSpline, spline, addPoint, prepareSplineAuto, sampleSpline } from './spline.mjs';

const TWO_PI = f(Math.PI * 2);
const HALF_PI = f(Math.PI * 0.5);
const THREE_HALF_PI = f(Math.PI * 1.5);
const TILES_2X2 = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];

const VORTEX_POINTS = [
  [0, 100, 0],
  [1, 80, 4],
  [3, 60, 12],
  [6, 40, 24],
  [10, 20, 40],
  [15, 0, 60],
  [21, -20, 76],
  [28, -40, 88],
  [36, -60, 96],
  [45, -80, 100],
  [55, -100, 102],
];

export function matIdentity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

export function matMul(a, b) {
  const o = new Array(16);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const c = col * 4;
      o[c + row] = f(
        f(f(f(a[row] * b[c]) + f(a[4 + row] * b[c + 1])) + f(a[8 + row] * b[c + 2])) +
          f(a[12 + row] * b[c + 3]),
      );
    }
  }
  return o;
}

export function matScale(m, sx, sy, sz) {
  return matMul(m, [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1]);
}

function quantAngle(a) {
  return f(integer(f(a * 1000)) / 1000);
}

export function matRotX(m, a) {
  const q = quantAngle(a),
    c = f(Math.cos(q)),
    s = f(Math.sin(q));
  return matMul(m, [1, 0, 0, 0, 0, c, s, 0, 0, f(-s), c, 0, 0, 0, 0, 1]);
}

export function matRotY(m, a) {
  const q = quantAngle(a),
    c = f(Math.cos(q)),
    s = f(Math.sin(q));
  return matMul(m, [c, 0, f(-s), 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

export function matRotZ(m, a) {
  const q = quantAngle(a),
    c = f(Math.cos(q)),
    s = f(Math.sin(q));
  return matMul(m, [c, s, 0, 0, f(-s), c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function transformVec3(m, x, y, z) {
  return [
    f(f(f(f(y * m[4]) + f(x * m[0])) + f(z * m[8])) + m[12]),
    f(f(f(f(y * m[5]) + f(x * m[1])) + f(z * m[9])) + m[13]),
    f(f(f(f(y * m[6]) + f(x * m[2])) + f(z * m[10])) + m[14]),
  ];
}

function randomDir2D(h) {
  const s0 = f(f(h.frand() * 2) - 1),
    vx = f(h.frand() * s0),
    s1 = f(f(h.frand() * 2) - 1),
    vy = f(h.frand() * s1);
  let dx = vx,
    dy = vy,
    dz = 0;
  const len = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + 0)));
  if (len > 0) {
    dx = f(dx / len);
    dy = f(dy / len);
    dz = f(0 / len);
  }
  return [dx, dy, dz];
}

function resetWindballA(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, 0, 0, 0.5, 0.5);
  v.offset = [0, 0, 0];
  p.scale.set([s.scale, s.scale, 1]);
  p.rot.z = f(h.frand() * TWO_PI);
  v.rotVel = f(0.04);
  const [dx, dy, dz] = randomDir2D(h),
    spd = f(f(h.frand() * f(0.1)) + f(0.2));
  v.vel = [f(dx * spd), f(spd * dy), f(spd * dz)];
  v.mode = 0;
  v.tick = 0;
  v.mark = 0;
  const r0 = h.frand();
  v.d0 = integer(f(f(f(f(r0 * 2) - 1) * 15) + 30));
  v.d1 = 0;
  const r1 = h.frand();
  v.d2 = integer(f(f(f(f(r1 * 2) - 1) * 20) + 60));
  v.total = (v.d0 + v.d1 + v.d2) | 0;
  alpha(p, 0);
}

function resetWindballB(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, 0.5, 0, 0.5, 0.5);
  p.scale.set([s.scale, s.scale, 1]);
  p.rot.z = f(h.frand() * TWO_PI);
  v.rotVel = f(0.005);
  const [dx, dy, dz] = randomDir2D(h);
  let rz = h.acos(f(f(f(dx * 0) - f(dy * 1)) + f(dz * 0)));
  if (f(f(f(dy * 0) - f(dx * 1)) + f(dz * 0)) > 0) rz = f(rz * -1);
  p.rot.z = f(rz + HALF_PI);
  v.offset = [f(f(dx * 200) * s.scale), f(f(dy * 200) * s.scale), 0];
  const spd = f(f(h.frand() * f(0.1)) + f(0.1));
  v.vel = [f(dx * spd), f(spd * dy), f(spd * dz)];
  v.mode = 0;
  v.tick = 0;
  v.mark = 0;
  const r0 = h.frand();
  v.d0 = integer(f(f(f(f(r0 * 2) - 1) * 20) + 40));
  v.d1 = 0;
  const r1 = h.frand();
  v.d2 = integer(f(f(f(f(r1 * 2) - 1) * 40) + 80));
  v.total = (v.d0 + v.d1 + v.d2) | 0;
  alpha(p, 0);
}

function stepWindballGroup(instance, start, end, scaleMult, resetFn, step, offset) {
  const s = instance.state,
    h = instance.host;
  for (let i = start; i < end; i++) {
    const p = instance.particle(i),
      v = s.particles[i];
    if (v.mode === 0) {
      const e = (v.tick - v.mark) | 0;
      v.offset[0] = f(v.vel[0] + v.offset[0]);
      v.offset[1] = f(v.vel[1] + v.offset[1]);
      p.pos.x = f(s.head[0] + v.offset[0]);
      p.pos.y = f(s.head[1] + v.offset[1]);
      p.pos.z = s.head[2];
      const sc = h.LinearInt(s.scale, f(s.scale * scaleMult), 0, f(v.total), f(v.tick));
      p.scale.x = sc;
      p.scale.y = sc;
      const a = h.LinearInt(0, f(s.alpha), 0, f(v.d0), f(e));
      p.rot.z = f(v.rotVel + p.rot.z);
      opacity(p, a);
      if (e > v.d0) {
        v.mode = 1;
        v.mark = v.tick;
      }
    } else if (v.mode === 1) {
      const e = (v.tick - v.mark) | 0;
      v.offset[0] = f(v.vel[0] + v.offset[0]);
      v.offset[1] = f(v.vel[1] + v.offset[1]);
      p.pos.x = f(s.head[0] + v.offset[0]);
      p.pos.y = f(s.head[1] + v.offset[1]);
      p.pos.z = s.head[2];
      p.rot.z = f(v.rotVel + p.rot.z);
      const sc = h.LinearInt(s.scale, f(s.scale * scaleMult), 0, f(v.total), f(v.tick));
      p.scale.x = sc;
      p.scale.y = sc;
      if (e > v.d1) {
        v.mode = 2;
        v.mark = v.tick;
      }
    } else if (v.mode === 2) {
      const e = (v.tick - v.mark) | 0;
      v.offset[0] = f(v.vel[0] + v.offset[0]);
      v.offset[1] = f(v.vel[1] + v.offset[1]);
      p.pos.x = f(s.head[0] + v.offset[0]);
      p.pos.y = f(s.head[1] + v.offset[1]);
      p.pos.z = s.head[2];
      const sc = h.LinearInt(s.scale, f(s.scale * scaleMult), 0, f(v.total), f(v.tick));
      p.scale.x = sc;
      p.scale.y = sc;
      const a = h.LinearInt(f(s.alpha), 0, 0, f(v.d2), f(e));
      p.rot.z = f(v.rotVel + p.rot.z);
      opacity(p, a);
      if (e > v.d2) {
        v.mode = 3;
        v.mark = v.tick;
      }
    } else {
      p.pos.x = s.head[0];
      p.pos.y = s.head[1];
      resetFn(instance, i);
    }
    p.pos.x = f(p.pos.x + offset[0]);
    p.pos.y = f(p.pos.y + offset[1]);
    v.tick = (v.tick + step) | 0;
  }
}

export const windball = {
  name: 'windball-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.start = [r[0], r[1], r[2]];
    s.end = [r[3], r[4], r[5]];
    s.duration = r[6];
    s.alpha = integer(r[7]);
    s.angle = r[8];
    s.radius = r[9];
    s.scale = f(r[10] / 100);
    if (r[11] !== 0) instance.blendMode = 1;
    s.half = instance.count >>> 1;
    s.activeA = 1;
    s.timerA = 0;
    s.timerB = 0;
    s.activeB = 0;
    s.elapsed = 0;
    s.head = [...s.start];
    s.path = makeArcSpline(instance.host, s.start, s.end, s.angle, s.radius, s.duration);
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      d0: 0,
      d1: 0,
      d2: 0,
      total: 0,
      rotVel: 0,
      offset: [0, 0, 0],
      vel: [0, 0, 0],
    }));
    for (let i = 0; i < s.half; i++) resetWindballA(instance, i);
    for (let i = s.half; i < instance.count; i++) resetWindballB(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      step = delta(instance),
      offset = anchorOffset(instance);
    const cur = sampleSpline(s.path, f(s.elapsed));
    s.head = [cur[0], cur[1], cur[2]];
    if (s.timerA > 5) {
      s.activeA = Math.min((s.activeA + 1) | 0, s.half);
      s.timerA = 0;
    }
    stepWindballGroup(instance, 0, s.activeA, 2.5, resetWindballA, step, offset);
    s.timerA = (s.timerA + 1) | 0;
    if (s.timerB > 10) {
      s.activeB = Math.min((s.activeB + 1) | 0, (instance.count - 1) | 0);
      s.timerB = 0;
    }
    stepWindballGroup(instance, s.activeA, instance.count, 1.5, resetWindballB, step, offset);
    s.timerB = (s.timerB + 1) | 0;
    s.elapsed = (s.elapsed + step) | 0;
  },
};

function vortexEase(h, from, to, t, duration) {
  const clamped = t < 1 ? 1 : t;
  if (f(integer(clamped) >>> 0) >= duration) return [...to];
  const ax = h.Deg2Rad(180),
    bx = h.Deg2Rad(0),
    dx = f(f(to[0] - from[0]) * 0.5),
    angX = h.LinearInt(ax, bx, 0, duration, clamped),
    ox = f(f(f(h.cos(angX) - h.cos(ax)) * dx) + from[0]);
  const ay = h.Deg2Rad(90),
    by = h.Deg2Rad(270),
    dy = f(f(to[1] - from[1]) * 0.5),
    angY = h.LinearInt(ay, by, 0, duration, clamped),
    oy = f(from[1] - f(f(h.sin(angY) - h.sin(ay)) * dy));
  const az = h.Deg2Rad(180),
    bz = h.Deg2Rad(0),
    dz = f(f(to[2] - from[2]) * 0.5),
    angZ = h.LinearInt(az, bz, 0, duration, clamped),
    oz = f(f(f(h.cos(angZ) - h.cos(az)) * dz) + from[2]);
  return [ox, oy, oz];
}

function setVortexChildAlphas(p, idx, total, baseAlpha) {
  const aFull = baseAlpha & 255,
    a50 = integer(f(f(baseAlpha) * 0.5)) & 255,
    a20 = integer(f(f(baseAlpha) * f(0.2))) & 255;
  let a0 = aFull,
    a1 = aFull,
    a2 = aFull,
    a3 = aFull;
  if (idx === 0) {
    a0 = 0;
    a1 = a20;
    a2 = 0;
    a3 = a20;
  } else if (idx === 1) {
    a0 = a20;
    a1 = a50;
    a2 = a20;
    a3 = a50;
  } else if (idx === 2) {
    a0 = a50;
    a1 = aFull;
    a2 = a50;
    a3 = aFull;
  }
  if (idx === total - 3) {
    a0 = aFull;
    a1 = a50;
    a2 = aFull;
    a3 = a50;
  }
  if (idx === total - 2) {
    a0 = a50;
    a1 = a20;
    a2 = a50;
    a3 = a20;
  }
  if (idx === total - 1) {
    a0 = a20;
    a1 = 0;
    a2 = a20;
    a3 = 0;
  }
  const alphas = [a0, a1, a2, a3];
  for (let k = 0; k < 4; k++)
    p.vertices[k].color = ((p.vertices[k].color & 0xffffff) | (alphas[k] << 24)) >>> 0;
}

export const vortex = {
  name: 'vortex-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      seg = integer(r[0]) >>> 0;
    s.groupCount = seg !== 0 ? Math.trunc(instance.count / seg) : instance.count;
    s.childCount = seg !== 0 ? (seg - 1) >>> 0 : 0;
    s.center = [r[1], r[2], 0];
    s.scale = [
      Math.max(f(r[3] / 100), f(0.001)),
      Math.max(f(r[4] / 100), f(0.001)),
      Math.max(f(r[5] / 100), f(0.001)),
    ];
    s.alpha = integer(r[6]);
    s.rotPeriod = r[7];
    s.uSpeed = f(r[8] / 1000);
    s.dirFlag = r[9];
    if (r[10] !== 0) instance.blendMode = 1;
    s.d0 = 180;
    s.d1 = 220;
    s.path = spline(20);
    for (const pt of VORTEX_POINTS) addPoint(s.path, [f(pt[0]), f(pt[1]), f(pt[2])]);
    prepareSplineAuto(s.path, f(r[0] - 1));
    s.particles = [];
    for (let g = 0; g < s.groupCount; g++) {
      alpha(instance.particle(g), 0);
      let rotStep = f(TWO_PI / s.rotPeriod);
      if (s.dirFlag === 0) rotStep = f(rotStep * -1);
      const group = {
        pos: [0, 0, 0],
        scale: [...s.scale],
        rotY: f(f(TWO_PI / f(s.groupCount)) * f(g)),
        rotStep,
        tick: 0,
        mark: 0,
        mode: 0,
        children: [],
      };
      for (let c = 0; c < s.childCount; c++) {
        const pIdx = s.groupCount + g * s.childCount + c,
          cp = instance.particle(pIdx);
        const rm =
          s.dirFlag === 0 ? matRotZ(matIdentity(), HALF_PI) : matRotY(matIdentity(), THREE_HALF_PI);
        const p0 = [...sampleSpline(s.path, f(c))],
          p1 = [...sampleSpline(s.path, f((c + 1) >>> 0))];
        let tx = f(p1[0] - p0[0]),
          ty = f(p1[1] - p0[1]),
          tz = f(p1[2] - p0[2]);
        const len = f(Math.sqrt(f(f(f(ty * ty) + f(tx * tx)) + f(tz * tz))));
        if (len > 0) {
          tx = f(tx / len);
          ty = f(ty / len);
          tz = f(tz / len);
        }
        const n = transformVec3(rm, tx, ty, tz),
          nx = f(n[0] * 20),
          ny = f(n[1] * 20),
          nz = f(n[2] * 20);
        const prev = c > 0 ? group.children[c - 1] : null;
        let q0 = prev ? [...prev.q1] : [f(p0[0] - nx), f(p0[1] - ny), f(p0[2] - nz)];
        let q1 = [f(p1[0] - nx), f(p1[1] - ny), f(p1[2] - nz)];
        let q2 = prev ? [...prev.q3] : [f(nx + p0[0]), f(ny + p0[1]), f(nz + p0[2])];
        let q3 = [f(p1[0] + nx), f(p1[1] + ny), f(p1[2] + nz)];
        if (c === 0) {
          const mx = f(f(q0[0] + q2[0]) * 0.5),
            my = f(f(q0[1] + q2[1]) * 0.5),
            mz = f(f(q0[2] + q2[2]) * 0.5);
          q0 = [mx, my, mz];
          q2 = [mx, my, mz];
        }
        if (c === s.childCount - 1) {
          const mx = f(f(q3[0] + q1[0]) * 0.5),
            my = f(f(q3[1] + q1[1]) * 0.5),
            mz = f(f(q3[2] + q1[2]) * 0.5);
          q1 = [mx, my, mz];
          q3 = [mx, my, mz];
        }
        const invN = f(1 / f(s.childCount)),
          u0 = f(1 - f(invN * f(c)));
        cp.vertices[0].u = u0;
        cp.vertices[0].v = 0;
        cp.vertices[1].u = f(invN + u0);
        cp.vertices[1].v = 0;
        cp.vertices[2].u = u0;
        cp.vertices[2].v = 0.5;
        cp.vertices[3].u = f(invN + u0);
        cp.vertices[3].v = 0.5;
        group.children.push({ pIdx, q0, q1, q2, q3, u: u0, tick: 0 });
      }
      s.particles.push(group);
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = f(delta(instance)),
      a105 = [f(1.05), f(0.95), f(1.05)],
      a100 = [1, 1, 1];
    for (let g = 0; g < s.groupCount; g++) {
      const gr = s.particles[g];
      if (gr.mode === 0) {
        gr.rotY = f(gr.rotStep + gr.rotY);
        const e = f(gr.tick - gr.mark);
        gr.pos[0] = s.center[0];
        gr.pos[1] = s.center[1];
        gr.scale = vortexEase(h, a100, a105, e, f(s.d0));
        if (e > f(s.d0)) {
          gr.mode = 1;
          gr.mark = gr.tick;
        }
      } else {
        gr.pos[0] = s.center[0];
        gr.pos[1] = s.center[1];
        if (gr.mode === 1) {
          gr.rotY = f(gr.rotStep + gr.rotY);
          const e = f(gr.tick - gr.mark);
          gr.scale = vortexEase(h, a105, a100, e, f(s.d1));
          if (e > f(s.d1)) {
            gr.mode = 0;
            gr.mark = gr.tick;
          }
        }
      }
      let m = matIdentity();
      m = matScale(m, gr.scale[0], gr.scale[1], gr.scale[2]);
      m = matRotX(m, 0);
      m = matRotY(m, gr.rotY);
      m = matRotZ(m, 0);
      m[12] = f(gr.pos[0] + m[12]);
      m[13] = f(gr.pos[1] + m[13]);
      m[14] = f(gr.pos[2] + m[14]);
      const invN = s.childCount ? f(1 / f(s.childCount)) : 0;
      for (let c = 0; c < s.childCount; c++) {
        const ch = gr.children[c],
          cp = instance.particle(ch.pIdx);
        setVortexChildAlphas(cp, c, s.childCount, s.alpha);
        const cm = matMul(matIdentity(), m),
          qs = [ch.q0, ch.q1, ch.q2, ch.q3];
        for (let k = 0; k < 4; k++) {
          const [wx, wy, wz] = transformVec3(cm, qs[k][0], qs[k][1], qs[k][2]);
          cp.vertices[k].x = wx;
          cp.vertices[k].y = wy;
          cp.vertices[k].z = wz;
        }
        ch.u = f(ch.u + s.uSpeed);
        if (ch.u >= 1) ch.u = 0;
        const u1 = f(ch.u - invN);
        cp.vertices[0].u = ch.u;
        cp.vertices[0].v = 0;
        cp.vertices[1].u = u1;
        cp.vertices[1].v = 0;
        cp.vertices[2].u = ch.u;
        cp.vertices[2].v = 1;
        cp.vertices[3].u = u1;
        cp.vertices[3].v = 1;
        ch.tick = f(ch.tick + step);
      }
      gr.tick = f(step + gr.tick);
    }
  },
};

function resetGroundParticle(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = TILES_2X2[h.rand() & 3];
  uv(p, tu, tv, 0.5, 0.5);
  v.offset = [0, 0, 0];
  p.scale.set([s.scale, s.scale, 1]);
  p.rot.z = f(h.frand() * TWO_PI);
  const r0 = h.frand();
  v.rotVel = f(f(f(r0 * 2) - 1) * f(0.01));
  const r1 = h.frand(),
    s0 = f(f(r1 + r1) - 1);
  let dx = f(f(h.frand() * s0) * s.spreadX),
    dy = f(h.frand() * -1),
    dz = 0;
  const len = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + 0)));
  if (len > 0) {
    dx = f(dx / len);
    dy = f(dy / len);
    dz = f(0 / len);
  }
  const spd = f(f(h.frand() * 0.5) + 1.5);
  v.vel = [f(dx * spd), f(dy * spd), f(dz * spd)];
  v.mode = 0;
  v.tick = 0;
  v.mark = 0;
  const r2 = h.frand();
  v.d0 = integer(f(f(f(f(r2 * 2) - 1) * 15) + 30));
  v.d1 = 120;
  const r3 = h.frand();
  v.d2 = integer(f(f(f(f(r3 * 2) - 1) * 100) + 120));
  v.total = (v.d0 + v.d1 + v.d2) | 0;
  alpha(p, 0);
}

function makeGroundPlugin(name, apiVersion, velLimit) {
  return {
    name,
    apiVersion,
    init(instance) {
      const s = instance.state,
        r = instance.parameters.values;
      s.origin = [r[0], r[1], 0];
      s.spreadX = f(r[2] / 1000);
      s.gravity = f(r[3] / 1000);
      s.alpha = integer(r[4]);
      s.scale = f(r[5] / 100);
      if (r[6] !== 0) instance.blendMode = 1;
      s.active = 1;
      s.spawnTimer = 0;
      s.elapsed = 0;
      s.particles = Array.from({ length: instance.count }, () => ({
        tick: 0,
        mark: 0,
        mode: 0,
        d0: 0,
        d1: 120,
        d2: 0,
        total: 0,
        rotVel: 0,
        offset: [0, 0, 0],
        vel: [0, 0, 0],
      }));
      for (let i = 0; i < instance.count; i++) resetGroundParticle(instance, i);
    },
    exec(instance) {
      const s = instance.state,
        h = instance.host,
        step = delta(instance),
        offset = anchorOffset(instance);
      if (s.spawnTimer > 1) {
        s.active = Math.min((s.active + 1) | 0, instance.count);
        s.spawnTimer = 0;
      }
      for (let i = 0; i < s.active; i++) {
        const p = instance.particle(i),
          v = s.particles[i];
        if (v.mode === 0) {
          const e = (v.tick - v.mark) | 0;
          v.vel[1] = f(s.gravity + v.vel[1]);
          v.offset[0] = f(v.vel[0] + v.offset[0]);
          v.offset[1] = f(v.offset[1] + v.vel[1]);
          p.pos.x = f(s.origin[0] + v.offset[0]);
          p.pos.y = f(s.origin[1] + v.offset[1]);
          p.pos.z = s.origin[2];
          const sc = h.LinearInt(s.scale, f(s.scale * 2), 0, f(v.total), f(v.tick));
          p.scale.x = sc;
          p.scale.y = sc;
          const a = h.LinearInt(0, f(s.alpha), 0, f(v.d0), f(e));
          p.rot.z = f(v.rotVel + p.rot.z);
          opacity(p, a);
          if (e > v.d0) {
            v.mode = 1;
            v.mark = v.tick;
          }
        } else if (v.mode === 1) {
          const e = (v.tick - v.mark) | 0;
          v.vel[1] = f(s.gravity + v.vel[1]);
          v.offset[0] = f(v.vel[0] + v.offset[0]);
          v.offset[1] = f(v.offset[1] + v.vel[1]);
          p.pos.x = f(s.origin[0] + v.offset[0]);
          p.pos.y = f(s.origin[1] + v.offset[1]);
          p.pos.z = s.origin[2];
          p.rot.z = f(v.rotVel + p.rot.z);
          const sc = h.LinearInt(s.scale, f(s.scale * 2), 0, f(v.total), f(v.tick));
          p.scale.x = sc;
          p.scale.y = sc;
          if (e > v.d1) {
            v.mode = 2;
            v.mark = v.tick;
          }
        } else if (v.mode === 2) {
          const e = (v.tick - v.mark) | 0;
          let vy = f(s.gravity + v.vel[1]);
          if (vy < velLimit) vy = f(vy * f(0.8));
          v.vel[1] = vy;
          v.offset[0] = f(v.vel[0] + v.offset[0]);
          v.offset[1] = f(v.offset[1] + v.vel[1]);
          p.pos.x = f(s.origin[0] + v.offset[0]);
          p.pos.y = f(s.origin[1] + v.offset[1]);
          p.pos.z = s.origin[2];
          const sc = h.LinearInt(s.scale, f(s.scale * 2), 0, f(v.total), f(v.tick));
          p.scale.x = sc;
          p.scale.y = sc;
          const a = h.LinearInt(f(s.alpha), 0, 0, f(v.d2), f(e));
          p.rot.z = f(v.rotVel + p.rot.z);
          opacity(p, a);
          if (e > v.d2) {
            v.mode = 3;
            v.mark = v.tick;
          }
        } else {
          resetGroundParticle(instance, i);
        }
        p.pos.x = f(offset[0] + p.pos.x);
        p.pos.y = f(p.pos.y + offset[1]);
        v.tick = (v.tick + step) | 0;
      }
      s.spawnTimer = (s.spawnTimer + 1) | 0;
      s.elapsed = (s.elapsed + step) | 0;
    },
  };
}

export const darkund = makeGroundPlugin('darkund-js', 0x20001, 740);
export const ground = makeGroundPlugin('ground-js', 0x20002, 800);
