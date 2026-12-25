// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv, anchorOffset } from './common.mjs';
import {
  matIdentity,
  matMul,
  matScale,
  matRotX,
  matRotY,
  matRotZ,
  transformVec3,
} from './wind-vortex.mjs';

const TWO_PI = f(Math.PI * 2);
const TILES_2X2 = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];
const LIGHT_SPARK_TILES = [
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];

function resetDamage(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index],
    w = instance.parameters.width,
    col = index % 16,
    row = Math.trunc(index / 16),
    half = f(w * 0.5),
    cell = f(w * 0.0625),
    halfMinusCell = f(half - cell);
  v.verts = [
    [f(f(f(col) * cell) - half), f(f(f(row) * cell) - half), 0],
    [f(f(f(col) * cell) - halfMinusCell), f(f(f(row) * cell) - half), 0],
    [f(f(f(col) * cell) - half), f(f(f(row) * cell) - halfMinusCell), 0],
    [f(f(f(col) * cell) - halfMinusCell), f(f(f(row) * cell) - halfMinusCell), 0],
  ];
  const u0 = f(f(col) * 0.0625),
    v0 = f(f(row) * 0.0625);
  uv(p, u0, v0, 0.0625, 0.0625);
  for (const vertex of p.vertices) vertex.color = 0x001e1e1e;
  v.vel = [
    f(f(f(h.frand() * 2) - 1) * f(0.1)),
    f(f(f(h.frand() * 2) - 1) * f(0.1)),
    f(f(f(h.frand() * 2) - 1) * f(0.1)),
  ];
  v.maxAlpha = 255;
  v.d0 = integer(f(f(h.frand() * 10) + 10));
  v.d1 = 0;
  v.d2 = integer(f(f(h.frand() * 20) + 20));
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
}

export const damage = {
  name: 'damage-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.pos = [r[0], r[1], 0];
    s.scale = [f(r[2] / 100), f(r[3] / 100), 1];
    s.rot = [0, 0, 0];
    s.elapsed = 0;
    s.spawnTimer = 0;
    s.active = 1;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      maxAlpha: 255,
      d0: 0,
      d1: 0,
      d2: 0,
      vel: [0, 0, 0],
      verts: [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
    }));
    for (let i = 0; i < instance.count; i++) resetDamage(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance),
      r = instance.parameters.values;
    if (s.spawnTimer > 1) {
      s.active = Math.min((s.active + 16) | 0, instance.count);
      s.spawnTimer = 0;
    }
    s.pos[0] = f(r[0] + offset[0]);
    s.pos[1] = f(r[1] + offset[1]);
    let m = matIdentity();
    m = matScale(m, s.scale[0], s.scale[1], s.scale[2]);
    m = matRotX(m, s.rot[0]);
    m = matRotY(m, s.rot[1]);
    m = matRotZ(m, s.rot[2]);
    m[12] = f(s.pos[0] + m[12]);
    m[13] = f(s.pos[1] + m[13]);
    m[14] = f(s.pos[2] + m[14]);
    let curA = 255;
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        const e = (v.tick - v.mark) | 0;
        curA = integer(h.LinearInt(0, f(v.maxAlpha), 0, f(v.d0), f(e))) & 255;
        if (f(e) > f(v.d0)) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = (v.tick - v.mark) | 0;
        curA = v.maxAlpha & 255;
        if (f(e) > f(v.d1)) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = (v.tick - v.mark) | 0;
        curA = integer(h.LinearInt(f(v.maxAlpha), 0, 0, f(v.d2), f(e))) & 255;
        if (f(e) > f(v.d2)) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else if (v.mode === 3) {
        curA = 0;
      }
      const pm = matMul(matIdentity(), m),
        cb = integer(f(f(h.frand() * 100) + 155)) & 255,
        cg = integer(f(f(h.frand() * 100) + 155)) & 255,
        cr = integer(f(f(h.frand() * 100) + 155)) & 255,
        color = (((curA & 255) << 24) | (cr << 16) | (cg << 8) | cb) >>> 0;
      for (let k = 0; k < 4; k++) {
        v.verts[k][0] = f(v.verts[k][0] + v.vel[0]);
        v.verts[k][1] = f(v.vel[1] + v.verts[k][1]);
        v.verts[k][2] = f(v.verts[k][2] + v.vel[2]);
        const [wx, wy, wz] = transformVec3(pm, v.verts[k][0], v.verts[k][1], v.verts[k][2]);
        p.vertices[k].x = wx;
        p.vertices[k].y = wy;
        p.vertices[k].z = wz;
        p.vertices[k].color = color;
      }
      v.tick = (v.tick + step) | 0;
    }
    s.spawnTimer = (s.spawnTimer + 1) | 0;
    s.elapsed = f(f(step) + s.elapsed);
  },
};

function resetLightCore(instance) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(0),
    v = s.particles[0];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, 0, 0, 0.5, 0.5);
  p.scale.set([s.scale, s.scale, 1]);
  alpha(p, 0);
  const idx = (h.rand() >>> 0) % instance.count;
  h.Deg2Rad(f(f(idx) * f(360 / f(instance.count))));
  v.pos = [s.origin[0], s.origin[1], 0];
  p.pos.set(v.pos);
  v.fadeFlag = 0;
  v.tick = 0;
  v.mode = 0;
}

function resetLightSpark(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = LIGHT_SPARK_TILES[(h.rand() >>> 0) % 3];
  uv(p, tu, tv, 0.5, 0.5);
  p.scale.set([f(s.scale * 0.5), f(s.scale * f(0.4)), 1]);
  alpha(p, 0);
  const idx = (h.rand() >>> 0) % instance.count,
    rad = h.Deg2Rad(f(f(idx) * f(360 / f(instance.count)))),
    ang = f(integer(f(rad * 1000)) / 1000),
    px = f(f(f(h.sin(ang) * 40) * s.speed) + s.origin[0]),
    py = f(f(f(h.cos(ang) * 40) * s.speed) + s.origin[1]),
    pz = f(h.frand() * 50);
  v.pos = [px, py, pz];
  p.pos.set(v.pos);
  let dx = f(px - s.origin[0]),
    dy = f(py - s.origin[1]),
    dz = 0;
  const len = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + 0)));
  if (len > 0) {
    dx = f(dx / len);
    dy = f(dy / len);
    dz = f(0 / len);
  }
  v.dir = [dx, dy, dz];
  let rz = h.acos(f(f(f(dx * 0) - f(dy * 1)) + f(dz * 0)));
  if (f(f(f(dy * 0) - f(dx * 1)) + f(dz * 0)) > 0) rz = f(rz * -1);
  p.rot.z = rz;
  v.fadeFlag = 0;
  v.tick = 0;
  v.mode = 0;
}

function decayRgbAlpha(p, a, factor) {
  const byteA = integer(a) & 255;
  for (const vertex of p.vertices) {
    const c = vertex.color >>> 0,
      b = integer(f(f(c & 255) * factor)) & 255,
      g = integer(f(f((c >>> 8) & 255) * factor)) & 255,
      r = integer(f(f((c >>> 16) & 255) * factor)) & 255;
    vertex.color = ((byteA << 24) | (r << 16) | (g << 8) | b) >>> 0;
  }
}

export const light = {
  name: 'light-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    instance.blendMode = 1;
    s.origin = [r[0], r[1]];
    s.scale = f(r[2] / 100);
    s.speed = f(r[3] / 100);
    s.d0 = integer(r[4]);
    s.d1 = integer(r[5]);
    s.d2 = integer(r[6]);
    s.d3 = integer(r[7]);
    s.active = 1;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      fadeFlag: 0,
      savedAlpha: 0,
      savedScale: 0,
      pos: [0, 0, 0],
      dir: [0, 0, 0],
    }));
    if (instance.count > 0) resetLightCore(instance);
    for (let i = 1; i < instance.count; i++) resetLightSpark(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance),
      cmd = integer(instance.parameters.values[8]);
    s.active = Math.min((s.active + 2) | 0, instance.count);
    if (instance.count > 0) {
      const p = instance.particle(0),
        v = s.particles[0];
      if (cmd !== v.fadeFlag) {
        v.mode = 3;
        v.savedAlpha = (p.vertices[0].color >>> 24) & 255;
        v.savedScale = p.scale.x;
        v.fadeFlag = cmd;
      }
      if (v.mode === 0) {
        const e = integer(f((v.tick - v.mark) | 0));
        opacity(p, h.LinearInt(0, 230, 0, f(s.d0), f(e)));
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        const sc = h.LinearInt(s.scale, f(s.scale * f(1.2)), 0, f(s.d0), f(e));
        p.scale.x = sc;
        p.scale.y = sc;
        if (e > s.d0) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = integer(f((v.tick - v.mark) | 0));
        opacity(p, h.LinearInt(230, 160, 0, f(s.d1), f(e)));
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        const sc = h.LinearInt(f(s.scale * f(1.2)), f(s.scale * f(1.1)), 0, f(s.d1), f(e));
        p.scale.x = sc;
        p.scale.y = sc;
        if (e > s.d1) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = integer(f((v.tick - v.mark) | 0));
        opacity(p, h.LinearInt(160, 230, 0, f(s.d2), f(e)));
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        const sc = h.LinearInt(f(s.scale * f(1.1)), f(s.scale * f(1.2)), 0, f(s.d2), f(e));
        p.scale.x = sc;
        p.scale.y = sc;
        if (e > s.d2) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 3) {
        const e = integer(f((v.tick - v.mark) | 0));
        opacity(p, h.LinearInt(f(v.savedAlpha), 0, 0, f(s.d3), f(e)));
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        const sc = h.LinearInt(v.savedScale, f(s.scale * f(0.1)), 0, f(s.d3), f(e));
        p.scale.x = sc;
        p.scale.y = sc;
      } else {
        resetLightCore(instance);
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
    for (let i = 1; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (cmd !== v.fadeFlag) {
        v.mode = 3;
        v.savedAlpha = (p.vertices[0].color >>> 24) & 255;
        v.savedScale = p.scale.x;
        v.fadeFlag = cmd;
      }
      if (v.mode === 0) {
        decayRgbAlpha(p, h.LinearInt(0, 64, 0, 10, f(v.tick)), f(0.985));
        v.pos[0] = f(f(v.dir[0] * s.speed) + v.pos[0]);
        v.pos[1] = f(f(v.dir[1] * s.speed) + v.pos[1]);
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        p.scale.x = h.LinearInt(f(s.scale * 0.5), f(s.scale * f(0.3)), 0, 30, f(v.tick));
        p.scale.y = h.LinearInt(f(s.scale * f(0.4)), f(s.scale * f(0.2)), 0, 30, f(v.tick));
        if (v.tick > 30) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = integer(f((v.tick - v.mark) | 0));
        opacity(p, h.LinearInt(64, 0, 0, 60, f(e)));
        v.pos[0] = f(f(v.dir[0] * s.speed) + v.pos[0]);
        v.pos[1] = f(f(v.dir[1] * s.speed) + v.pos[1]);
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        p.scale.x = h.LinearInt(f(s.scale * f(0.3)), f(s.scale * f(0.1)), 0, 60, f(e));
        p.scale.y = h.LinearInt(f(s.scale * f(0.2)), f(s.scale * f(0.1)), 0, 60, f(e));
        if (e > 60) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 3) {
        const e = integer(f((v.tick - v.mark) | 0));
        opacity(p, h.LinearInt(f(v.savedAlpha), 0, 0, f(s.d3), f(e)));
        v.pos[0] = f(f(v.dir[0] * s.speed) + v.pos[0]);
        v.pos[1] = f(f(v.dir[1] * s.speed) + v.pos[1]);
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        p.scale.x = h.LinearInt(v.savedScale, f(s.scale * f(0.1)), 0, f(s.d3), f(e));
        p.scale.y = h.LinearInt(v.savedScale, f(s.scale * f(0.1)), 0, f(s.d3), f(e));
      } else {
        resetLightSpark(instance, i);
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
  },
};

function resetPond(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index],
    w = instance.parameters.width,
    ht = instance.parameters.height;
  p.base.x = f(w * 0.5);
  p.base.y = f(ht * 0.5);
  const [tu, tv] = TILES_2X2[h.rand() & 3];
  uv(p, tu, tv, 0.5, 0.5);
  v.scale = [s.scale, s.scale, 1];
  alpha(p, 0);
  v.verts = [
    [0, 0, 0],
    [w, 0, 0],
    [0, ht, 0],
    [w, ht, 0],
  ];
  const ang = f(h.frand() * TWO_PI),
    sx = h.sin(ang),
    r0 = h.frand(),
    px = f(f(f(sx * r0) * 150) + f(f(1 - v.scale[0]) * f(w * 0.5))),
    cx = h.cos(ang),
    r1 = h.frand(),
    py = f(f(f(cx * r1) * 150) + f(f(1 - v.scale[1]) * f(ht * 0.5)));
  v.pos = [px, py, 0];
  v.d0 = integer(f(f(f(h.frand() - 0.5) * f(s.d0)) + f(s.d0)));
  v.d1 = integer(f(f(f(h.frand() - 0.5) * f(s.d1)) + f(s.d1)));
  v.d2 = integer(f(f(f(h.frand() - 0.5) * f(s.d2)) + f(s.d2)));
  const r2 = h.frand(),
    sign = f(f(r2 + r2) - 1);
  v.rotVel = f(f(h.frand() * f(0.0015)) * sign);
  v.scaleDecay = f(1 - f(h.frand() * f(0.003)));
  v.tick = 0;
  v.mode = 0;
}

export const pond = {
  name: 'pond-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      h = instance.host,
      r = instance.parameters.values;
    for (let i = 0; i < instance.count; i++) h.SetZShift(i, f(f(i) * f(0.00048)));
    s.center = [r[0], r[1], r[2]];
    s.rot = [h.Deg2Rad(r[3]), h.Deg2Rad(r[4]), h.Deg2Rad(r[5])];
    s.alpha = r[6];
    s.scale = f(r[7] / 100);
    if (r[8] !== 0) instance.blendMode = 1;
    s.active = 0;
    s.elapsed = 0;
    s.d0 = 60;
    s.d1 = 20;
    s.d2 = 60;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      rot: [0, 0, 0],
      rotVel: 0,
      scaleDecay: 1,
      d0: 60,
      d1: 20,
      d2: 60,
      verts: [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
    }));
    for (let i = 0; i < instance.count; i++) resetPond(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    s.active = Math.min((s.active + 1) | 0, instance.count);
    let parent = matIdentity();
    parent = matScale(parent, 1, 1, 1);
    parent = matRotX(parent, s.rot[0]);
    parent = matRotY(parent, s.rot[1]);
    parent = matRotZ(parent, s.rot[2]);
    parent[12] = f(parent[12] + s.center[0]);
    parent[13] = f(parent[13] + s.center[1]);
    parent[14] = f(parent[14] + s.center[2]);
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        v.rot[2] = f(v.rotVel + v.rot[2]);
        v.scale[1] = f(v.scaleDecay * v.scale[1]);
        opacity(p, h.LinearInt(0, 100, 0, f(v.d0), f(v.tick)));
        if (v.tick > v.d0) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        v.rot[2] = f(v.rotVel + v.rot[2]);
        v.scale[1] = f(v.scaleDecay * v.scale[1]);
        if (v.tick > v.d1) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = integer(f((v.tick - v.mark) | 0));
        v.rot[2] = f(v.rotVel + v.rot[2]);
        v.scale[1] = f(v.scaleDecay * v.scale[1]);
        opacity(p, h.LinearInt(100, 0, 0, f(v.d2), f(e)));
        if (e > v.d2) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetPond(instance, i);
      }
      let local = matIdentity();
      local = matScale(local, v.scale[0], v.scale[1], v.scale[2]);
      local = matRotX(local, v.rot[0]);
      local = matRotY(local, v.rot[1]);
      local = matRotZ(local, v.rot[2]);
      local[12] = f(local[12] + v.pos[0]);
      local[13] = f(local[13] + v.pos[1]);
      local[14] = f(local[14] + v.pos[2]);
      const world = matMul(parent, local);
      for (let k = 0; k < 4; k++) {
        const [wx, wy, wz] = transformVec3(world, v.verts[k][0], v.verts[k][1], v.verts[k][2]);
        p.vertices[k].x = wx;
        p.vertices[k].y = wy;
        p.vertices[k].z = wz;
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
    s.elapsed = (s.elapsed + step) | 0;
  },
};

function resetMessage(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index],
    w = instance.parameters.width,
    ht = instance.parameters.height,
    row = Math.max(0, Math.min(31, s.rowIndex)),
    stripH = f(ht * 0.03125);
  uv(p, 0, f(row * 0.03125), 1, 0.03125);
  v.verts = [
    [0, 0, 0],
    [w, 0, 0],
    [0, stripH, 0],
    [w, stripH, 0],
  ];
  v.pos = [s.localStart[0], s.localStart[1], 0];
  v.scale = [1, 1, 1];
  v.rot = [0, 0, 0];
  v.vel = [f(-s.scrollSpeed), 0, 0];
  p.pos.set([0, 0, 0]);
  v.d0 = integer(f(f(h.frand() * 10) + 10));
  v.d2 = integer(f(f(h.frand() * 20) + 20));
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
}

export const message = {
  name: 'message-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      h = instance.host,
      r = instance.parameters.values;
    s.center = [r[0], r[1], 0];
    s.scale = [f(r[2] / 100), f(r[3] / 100), 1];
    s.rot = [h.Deg2Rad(r[4]), h.Deg2Rad(r[5]), h.Deg2Rad(r[6])];
    s.localStart = [r[7], r[8], 0];
    s.scrollSpeed = f(r[9] / 100);
    s.rowIndex = integer(r[10]);
    if (integer(r[11]) !== 0) instance.blendMode = 1;
    s.minX = f(-f(instance.parameters.screenWidth + instance.parameters.width));
    s.elapsed = 0;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      d0: 0,
      d2: 0,
      pos: [0, 0, 0],
      scale: [1, 1, 1],
      rot: [0, 0, 0],
      vel: [0, 0, 0],
      verts: [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
    }));
    for (let i = 0; i < instance.count; i++) resetMessage(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      dt = f((instance.frame - instance.before) >>> 0),
      step = integer(dt),
      offset = anchorOffset(instance);
    s.center[0] = f(r[0] + offset[0]);
    s.center[1] = f(r[1] + offset[1]);
    let parent = matIdentity();
    parent = matScale(parent, s.scale[0], s.scale[1], s.scale[2]);
    parent = matRotX(parent, s.rot[0]);
    parent = matRotY(parent, s.rot[1]);
    parent = matRotZ(parent, s.rot[2]);
    parent[12] = f(s.center[0] + parent[12]);
    parent[13] = f(s.center[1] + parent[13]);
    parent[14] = f(s.center[2] + parent[14]);
    for (let i = 0; i < instance.count; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        v.pos[0] = f(v.pos[0] + v.vel[0]);
        if (v.pos[0] < s.minX) {
          v.mode = 3;
          v.mark = v.tick;
        }
      }
      let local = matIdentity();
      local = matScale(local, v.scale[0], v.scale[1], v.scale[2]);
      local = matRotX(local, v.rot[0]);
      local = matRotY(local, v.rot[1]);
      local = matRotZ(local, v.rot[2]);
      local[12] = f(v.pos[0] + local[12]);
      local[13] = f(v.pos[1] + local[13]);
      local[14] = f(v.pos[2] + local[14]);
      const world = matMul(parent, local);
      for (let k = 0; k < 4; k++) {
        const [wx, wy, wz] = transformVec3(world, v.verts[k][0], v.verts[k][1], v.verts[k][2]);
        p.vertices[k].x = wx;
        p.vertices[k].y = wy;
        p.vertices[k].z = wz;
      }
      v.tick = (v.tick + step) | 0;
    }
    s.elapsed = f(s.elapsed + dt);
  },
  stop() {},
};
