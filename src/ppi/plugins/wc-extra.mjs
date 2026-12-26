// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv, anchorOffset } from './common.mjs';

const TILES_2X2 = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];

const HEART_X_OFF = [-5, -3, 1, 5, -3, 5, 4, 2, 0, -2, -1, -4, 0, -1, -2];

export function easeOut(host, start, end, t, dur) {
  let time = f(t);
  if (time < 1) time = 1;
  if (f(Math.trunc(time) >>> 0) >= f(dur)) return [end[0], end[1], end[2]];
  const out = [0, 0, 0];
  {
    const a0 = host.Deg2Rad(90),
      a1 = host.Deg2Rad(0),
      dx = f(end[0] - start[0]),
      ang = host.LinearInt(a0, a1, 0, f(dur), time);
    out[0] = f(f(f(f(host.cos(ang) - host.cos(a0)) * dx) + start[0]) + out[0]);
  }
  {
    const a0 = host.Deg2Rad(180),
      a1 = host.Deg2Rad(270),
      dy = f(end[1] - start[1]),
      ang = host.LinearInt(a0, a1, 0, f(dur), time);
    out[1] = f(f(start[1] - f(f(host.sin(ang) - host.sin(a0)) * dy)) + out[1]);
  }
  {
    const a0 = host.Deg2Rad(90),
      a1 = host.Deg2Rad(0),
      dz = f(end[2] - start[2]),
      ang = host.LinearInt(a0, a1, 0, f(dur), time);
    out[2] = f(f(f(f(host.cos(ang) - host.cos(a0)) * dz) + start[2]) + out[2]);
  }
  return out;
}

export function easeIn(host, start, end, t, dur) {
  let time = f(t);
  if (time < 1) time = 1;
  if (f(Math.trunc(time) >>> 0) >= f(dur)) return [end[0], end[1], end[2]];
  const out = [0, 0, 0];
  {
    const a0 = host.Deg2Rad(180),
      a1 = host.Deg2Rad(90),
      dx = f(end[0] - start[0]),
      ang = host.LinearInt(a0, a1, 0, f(dur), time);
    out[0] = f(f(f(f(host.cos(ang) - host.cos(a0)) * dx) + start[0]) + out[0]);
  }
  {
    const a0 = host.Deg2Rad(90),
      a1 = host.Deg2Rad(180),
      dy = f(end[1] - start[1]),
      ang = host.LinearInt(a0, a1, 0, f(dur), time);
    out[1] = f(f(start[1] - f(f(host.sin(ang) - host.sin(a0)) * dy)) + out[1]);
  }
  {
    const a0 = host.Deg2Rad(180),
      a1 = host.Deg2Rad(90),
      dz = f(end[2] - start[2]),
      ang = host.LinearInt(a0, a1, 0, f(dur), time);
    out[2] = f(f(f(f(host.cos(ang) - host.cos(a0)) * dz) + start[2]) + out[2]);
  }
  return out;
}

const sym = (host, base, amp) => f(f(f(f(host.frand() * 2) - 1) * amp) + base);

export const rotbg = {
  name: 'rotbg-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      w = instance.parameters.width,
      ht = instance.parameters.height;
    s.pos = [r[1], r[2], 0];
    let sc = f(r[3] / 100);
    if (sc < f(0.001)) sc = f(0.01);
    s.scale = sc;
    s.mode = 0;
    s.rotSpeed = f(r[4] / 10000);
    s.particles = Array.from({ length: instance.count }, (_, i) => {
      const p = instance.particle(i);
      p.base.x = f(w * 0.5);
      p.base.y = f(ht * 0.5);
      p.pos.set([s.pos[0], s.pos[1], 0]);
      p.scale.set([s.scale, s.scale, 1]);
      for (const vtx of p.vertices) vtx.color = 0xffffffff;
      return { tick: 0, mark: 0, mode: 0 };
    });
  },
  exec(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      step = delta(instance);
    if (r[0] !== f(s.mode)) {
      s.mode = integer(r[0]);
      s.rotSpeed = f(r[4] / 10000);
    }
    for (let i = 0; i < instance.count; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (s.mode === 0) {
        if (v.mode === 0) p.rot.z = f(s.rotSpeed + p.rot.z);
        else {
          p.pos.x = s.pos[0];
          p.pos.y = s.pos[1];
        }
      } else if (s.mode === 1) {
        if (v.mode !== 0) {
          p.pos.x = s.pos[0];
          p.pos.y = s.pos[1];
        }
      }
      v.tick = (v.tick + step) | 0;
    }
  },
  stop() {},
};

function resetFall(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = TILES_2X2[h.rand() & 3];
  uv(p, tu, tv, 0.5, 0.5);
  alpha(p, 0);
  v.start = [f(h.frand() * s.rangeX), -50, f(h.frand() * s.rangeZ)];
  p.pos.set(v.start);
  p.scale.set([s.scaleX, s.scaleY, 1]);
  v.d0 = s.d0;
  v.end = [v.start[0], f(v.start[1] + 850), v.start[2]];
  v.tick = 0;
  v.mode = 0;
}

export const fall = {
  name: 'fall-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.rangeX = r[0];
    s.rangeZ = r[2];
    s.scaleX = f(r[3] / 100);
    s.scaleY = f(r[4] / 100);
    s.d0 = integer(r[5]);
    s.spawnCounter = 0;
    s.active = 1;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      d0: 0,
      start: [0, 0, 0],
      end: [0, 0, 0],
    }));
    for (let i = 0; i < instance.count; i++) resetFall(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if (s.spawnCounter > 2) {
      s.active = Math.min(instance.count, (s.active + 1) | 0);
      s.spawnCounter = 0;
    }
    const active = Math.min(s.active, instance.count);
    for (let i = 0; i < active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        const e = (v.tick - v.mark) | 0;
        p.pos.set(easeIn(h, v.start, v.end, f(e), f(v.d0)));
        opacity(p, 255);
        if (e > v.d0) {
          v.mode = 5;
          v.mark = v.tick;
        }
      } else {
        resetFall(instance, i);
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
    s.spawnCounter = (s.spawnCounter + 1) | 0;
  },
  stop() {},
};

function resetInvisi(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, 0, 0, 0.5, 0.5);
  const sc = f(f(f(h.frand() * s.scale) * f(0.2)) + f(s.scale * f(0.8)));
  p.scale.set([sc, sc, 1]);
  p.rot.set([0, 0, f(h.frand() * f(Math.PI))]);
  alpha(p, 0);
  let dx = f(h.frand() - 0.5),
    dy = f(h.frand() - 0.5);
  const len = f(Math.sqrt(f(f(dy * dy) + f(dx * dx))));
  if (len > 0) {
    dx = f(dx / len);
    dy = f(dy / len);
  }
  const px = f(
      f(f(f(h.frand() * f(1 - s.innerRatioX)) + s.innerRatioX) * f(s.radiusX * dx)) + s.center[0],
    ),
    py = f(
      f(f(f(h.frand() * f(1 - s.innerRatioY)) + s.innerRatioY) * f(s.radiusY * dy)) + s.center[1],
    );
  v.pos = [px, py, sc];
  p.pos.set(v.pos);
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
}

export const invisi = {
  name: 'invisi-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.center = [r[0], r[1], 0];
    s.scale = f(r[2] / 100);
    s.radiusX = r[3];
    s.radiusY = r[4];
    s.innerRatioX = f(r[5] / 100);
    s.innerRatioY = f(r[6] / 100);
    s.d0 = integer(r[7]);
    s.d1 = integer(r[8]);
    s.active = 1;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      pos: [0, 0, 0],
    }));
    for (let i = 0; i < instance.count; i++) resetInvisi(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if ((h.rand() >>> 0) % 1 === 0) s.active = Math.min(instance.count, (s.active + 1) | 0);
    const active = Math.min(s.active, instance.count);
    for (let i = 0; i < active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        const e = (v.tick - v.mark) | 0;
        p.pos.set(v.pos);
        p.scale.x = f(p.scale.x * f(1.001));
        p.scale.y = f(p.scale.y * f(1.001));
        opacity(p, h.LinearInt(0, 255, 0, f(s.d0), f(e)));
        if (v.tick > s.d0) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = (v.tick - v.mark) | 0;
        p.pos.set(v.pos);
        p.scale.x = f(p.scale.x * f(1.001));
        p.scale.y = f(p.scale.y * f(1.001));
        opacity(p, h.LinearInt(255, 0, 0, f(s.d1), f(e)));
        if (e > s.d1) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else {
        resetInvisi(instance, i);
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
  },
  stop() {},
};

function resetBubble(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = TILES_2X2[h.rand() & 3];
  uv(p, tu, tv, 0.5, 0.5);
  const sc = f(f(h.frand() * s.scaleVar) + s.scaleBase);
  p.scale.set([sc, sc, 1]);
  const b = (((h.rand() >>> 0) % 31) + 225) & 255,
    g = (((h.rand() >>> 0) % 31) + 225) & 255,
    rCh = (((h.rand() >>> 0) % 31) + 225) & 255,
    color = ((rCh << 16) | (g << 8) | b) >>> 0;
  for (const vtx of p.vertices) vtx.color = color;
  v.pos = [sym(h, s.emitter[0], s.spreadX), sym(h, s.emitter[1], s.spreadY), f(h.frand() * 5)];
  p.pos.set(v.pos);
  let vx = h.frand();
  if ((h.rand() & 1) === 0) vx = f(-vx);
  let vy = h.frand();
  if ((h.rand() & 1) === 0) vy = f(-vy);
  const len = f(Math.sqrt(f(f(vy * vy) + f(vx * vx))));
  if (len > 0) {
    vx = f(vx / len);
    vy = f(vy / len);
  }
  const spd = sym(h, s.speedBase, s.speedVar);
  v.vel = [f(vx * spd), f(vy * spd), 0];
  let a = sym(h, f(s.alphaBase), f(s.alphaBase));
  if (a < 0) a = 0;
  if (a > 255) a = 255;
  v.maxAlpha = integer(a);
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
  v.life = sym(h, f(s.lifeBase), f(s.lifeBase));
}

export const bubble = {
  name: 'bubble-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.startEmitter = [r[0], r[1], 0];
    s.endEmitter = [r[2], r[3], 0];
    s.emitterDur = integer(r[4]);
    s.speedBase = f(r[5] / 100);
    s.speedVar = f(r[6] / 100);
    s.scaleBase = f(r[7] / 1000);
    s.scaleVar = f(r[8] / 1000);
    s.spreadX = r[9];
    s.spreadY = r[10];
    s.lifeBase = integer(r[11]);
    s.alphaBase = integer(r[12]);
    if (r[13] !== 0) instance.blendMode = 1;
    s.emitter = [...s.startEmitter];
    s.elapsed = 0;
    s.active = 0;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      pos: [0, 0, 0],
      vel: [0, 0, 0],
      maxAlpha: 0,
      life: 0,
    }));
    for (let i = 0; i < instance.count; i++) resetBubble(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      dt = f((instance.frame - instance.before) >>> 0),
      step = integer(dt),
      offset = anchorOffset(instance);
    s.emitter = easeOut(h, s.startEmitter, s.endEmitter, s.elapsed, f(s.emitterDur));
    s.active = Math.min(instance.count, (s.active + 4) | 0);
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        resetBubble(instance, i);
        v.mode = 1;
      }
      if (v.mode === 1) {
        const e = (v.tick - v.mark) | 0;
        v.pos[0] = f(v.pos[0] + v.vel[0]);
        v.pos[1] = f(v.pos[1] + f(v.vel[1] - f(f(e) * f(0.02))));
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        opacity(p, h.LinearInt(f(v.maxAlpha), 0, 0, v.life, f(e)));
        if (f(e) > v.life) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        if (f(s.emitterDur) > s.elapsed) resetBubble(instance, i);
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
    s.elapsed = f(s.elapsed + dt);
  },
  stop() {},
};

function resetHeart(instance, index) {
  const s = instance.state,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const tile = index + 1 > 15 ? 0 : index + 1;
  uv(p, f((tile & 3) * 0.25), f((tile >>> 2) * 0.25), 0.25, 0.25);
  alpha(p, 0);
  v.start = [s.center[0], s.center[1], f(f(index) * f(0.1))];
  p.pos.set(v.start);
  p.scale.set([f(0.3), f(0.3), 1]);
  v.d0 = (s.d0 - index + 15) | 0;
  v.d1 = s.d1;
  v.d2 = s.d2;
  const xOff = index < 15 ? HEART_X_OFF[index] : 0;
  v.end = [f(v.start[0] - f(xOff * 0.5)), f(f(v.start[1] + 30) + f(2 * index)), v.start[2]];
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
}

export const heart = {
  name: 'heart-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    instance.blendMode = 1;
    s.center = [r[0], r[1], 0];
    s.d0 = integer(r[2]);
    s.d1 = integer(r[3]);
    s.d2 = integer(r[4]);
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      d0: 0,
      d1: 0,
      d2: 0,
      start: [0, 0, 0],
      end: [0, 0, 0],
    }));
    for (let i = 0; i < instance.count; i++) resetHeart(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    for (let i = 0; i < instance.count; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        const e = (v.tick - v.mark) | 0,
          sc = h.LinearInt(f(0.3), f(0.25), 0, f(v.d0), f(e));
        p.scale.x = p.scale.y = sc;
        opacity(p, h.LinearInt(0, 255, 0, f(v.d0), f(e)));
        if (e > v.d0) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        if (((v.tick - v.mark) | 0) > v.d1) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = (v.tick - v.mark) | 0;
        if (i < 15) {
          p.pos.set(easeIn(h, v.start, v.end, f(e), f(v.d2)));
          opacity(p, h.LinearInt(255, 0, 0, f(v.d2), f(e)));
          if (e > v.d2) {
            v.mode = 3;
            v.mark = v.tick;
          }
        } else {
          const sc = h.LinearInt(f(0.25), f(0.3), 0, 30, f(e));
          p.scale.x = p.scale.y = sc;
          opacity(p, h.LinearInt(255, 0, 0, 30, f(e)));
          if (e > 30) {
            v.mode = 3;
            v.mark = v.tick;
          }
        }
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
  },
  stop() {},
};
