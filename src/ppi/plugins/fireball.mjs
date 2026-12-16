// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, uv, anchorOffset } from './common.mjs';
import { makeArcSpline, sampleSpline } from './spline.mjs';

const TILES_2X2 = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];
const SPARK_TILES = [
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];

function decayColor(p, a, factor) {
  const byteA = integer(a) & 255;
  for (const vertex of p.vertices) {
    const c = vertex.color >>> 0,
      b = integer(f(f(c & 255) * factor)) & 255,
      g = integer(f(f((c >>> 8) & 255) * factor)) & 255,
      r = integer(f(f((c >>> 16) & 255) * factor)) & 255;
    vertex.color = ((byteA << 24) | (r << 16) | (g << 8) | b) >>> 0;
  }
}

function setRgbAlpha(p, rgb, a = 0) {
  const word = (((a & 255) << 24) | (rgb & 0xffffff)) >>> 0;
  for (const vertex of p.vertices) vertex.color = word;
}

function resetWizFireball(instance, index, smoke) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  if (smoke) {
    const [tu, tv] = TILES_2X2[h.rand() & 3];
    uv(p, tu, tv, 0.5, 0.5);
    const sc = f(s.scale * 0.5);
    p.scale.set([sc, sc, 1]);
    setRgbAlpha(p, 0x323232, 0);
  } else {
    const tile = h.rand() & 15;
    uv(p, f((tile & 3) * 0.25), f((tile >>> 2) * 0.25), 0.25, 0.25);
    p.scale.set([f(s.scale * 0.5), f(s.scale * f(0.4)), 1]);
    alpha(p, 0);
  }
  const idx = (h.rand() >>> 0) % instance.count,
    rad = h.Deg2Rad(f(f(idx) * f(360 / f(instance.count)))),
    ang = f(integer(f(rad * 1000)) / 1000),
    px = f(h.sin(ang) + s.head[0]),
    py = f(h.cos(ang) + s.head[1]),
    pz = f(h.frand() * 50);
  v.pos = [px, py, pz];
  p.pos.set(v.pos);
  let dx = f(px - s.head[0]),
    dy = f(py - s.head[1]),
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
  v.tick = 0;
  v.mode = 0;
}

export const fireball = {
  name: 'fireball-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    if (r[0] !== 0) instance.blendMode = 1;
    s.start = [r[1], r[2], r[3]];
    s.end = [r[4], r[5], r[6]];
    s.duration = r[7];
    s.alpha = integer(r[8]);
    s.angle = r[9];
    s.radius = r[10];
    s.scale = f(r[11] / 100);
    s.speed = f(r[12] / 10);
    s.active = 1;
    s.elapsed = 0;
    s.head = [...s.start];
    s.prevHead = [...s.start];
    s.path = makeArcSpline(instance.host, s.start, s.end, s.angle, s.radius, s.duration);
    s.fadeIn = 8;
    s.fadeOut = 14;
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let i = 0; i < instance.count; i++) resetWizFireball(instance, i, false);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    s.active = Math.min((s.active + 2) | 0, instance.count);
    const cur = sampleSpline(s.path, f(s.elapsed));
    s.head = [cur[0], cur[1], cur[2]];
    let hx = f(s.head[0] - s.prevHead[0]),
      hy = f(s.head[1] - s.prevHead[1]),
      hz = f(s.head[2] - s.prevHead[2]);
    const hlen = f(Math.sqrt(f(f(f(hy * hy) + f(hx * hx)) + f(hz * hz))));
    if (hlen > 0) {
      hx = f(hx / hlen);
      hy = f(hy / hlen);
    }
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        v.pos = [...s.head];
        v.mode = 1;
      }
      if (v.mode === 1) {
        decayColor(p, h.LinearInt(0, f(s.alpha), 0, f(s.fadeIn), f(v.tick)), f(0.975));
        v.pos[0] = f(f(f(f(s.speed * hx) * 0.5) + f(v.dir[0] * s.speed)) + v.pos[0]);
        v.pos[1] = f(f(f(f(s.speed * hy) * 0.5) + f(v.dir[1] * s.speed)) + v.pos[1]);
        p.pos.set(v.pos);
        p.scale.x = h.LinearInt(f(s.scale * 0.5), f(s.scale * f(0.3)), 0, f(s.fadeIn), f(v.tick));
        p.scale.y = h.LinearInt(
          f(s.scale * f(0.4)),
          f(s.scale * f(0.2)),
          0,
          f(s.fadeIn),
          f(v.tick),
        );
        if (v.tick > s.fadeIn) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = integer(f((v.tick - v.mark) | 0));
        decayColor(p, h.LinearInt(f(s.alpha), 0, 0, f(s.fadeOut), f(e)), f(0.95));
        v.pos[0] = f(f(f(f(s.speed * hx) * 0.5) + f(v.dir[0] * s.speed)) + v.pos[0]);
        v.pos[1] = f(f(f(f(s.speed * hy) * 0.5) + f(v.dir[1] * s.speed)) + v.pos[1]);
        p.pos.set(v.pos);
        p.scale.x = h.LinearInt(f(s.scale * f(0.3)), f(s.scale * f(0.01)), 0, f(s.fadeOut), f(e));
        if (e > s.fadeOut) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetWizFireball(instance, i, false);
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
    s.elapsed = (s.elapsed + step) | 0;
    s.prevHead = [...s.head];
  },
};

export const fireball2 = {
  name: 'fireball2-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    if (r[0] !== 0) instance.blendMode = 1;
    s.start = [r[1], r[2], r[3]];
    s.end = [r[4], r[5], r[6]];
    s.duration = r[7];
    s.angle = r[8];
    s.radius = r[9];
    s.scale = f(r[10] / 100);
    s.speed = f(r[11] / 10);
    s.active = 1;
    s.elapsed = 0;
    s.head = [0, 0, 0];
    s.path = makeArcSpline(instance.host, s.start, s.end, s.angle, s.radius, s.duration);
    s.fadeIn = 5;
    s.fadeOut = 30;
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let i = 0; i < instance.count; i++) resetWizFireball(instance, i, true);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    s.active = Math.min((s.active + 1) | 0, instance.count);
    const cur = sampleSpline(s.path, f(s.elapsed));
    s.head = [cur[0], cur[1], cur[2]];
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        v.pos = [...s.head];
        v.mode = 1;
      }
      if (v.mode === 1) {
        decayColor(p, h.LinearInt(0, 40, 0, f(s.fadeIn), f(v.tick)), f(0.975));
        v.pos[0] = f(f(v.dir[0] * s.speed) + v.pos[0]);
        v.pos[1] = f(f(v.dir[1] * s.speed) + v.pos[1]);
        p.pos.set(v.pos);
        if (v.tick > s.fadeIn) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = integer(f((v.tick - v.mark) | 0));
        decayColor(p, h.LinearInt(40, 0, 0, f(s.fadeOut), f(e)), f(0.9));
        v.pos[0] = f(f(v.dir[0] * s.speed) + v.pos[0]);
        v.pos[1] = f(f(f(v.dir[1] * s.speed) + v.pos[1]) - f(f(v.tick) * f(0.04)));
        p.pos.set(v.pos);
        if (e > s.fadeOut) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetWizFireball(instance, i, true);
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
    s.elapsed = (s.elapsed + step) | 0;
  },
};

function resetUnluckyFireball(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const [tu, tv] = SPARK_TILES[(h.rand() >>> 0) % 3];
  uv(p, tu, tv, 0.5, 0.5);
  p.scale.set([f(s.scale * 0.5), f(s.scale * f(0.4)), 1]);
  alpha(p, 0);
  const idx = (h.rand() >>> 0) % instance.count,
    rad = h.Deg2Rad(f(f(idx) * f(360 / f(instance.count)))),
    ang = f(integer(f(rad * 1000)) / 1000),
    px = f(f(h.sin(ang) * 40) + s.anchor[0]),
    py = f(f(h.cos(ang) * 40) + s.anchor[1]),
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
  let rz = h.acos(f(f(f(dx * 0) - f(dy * 1)) + f(dz * 0)));
  if (f(f(f(dy * 0) - f(dx * 1)) + f(dz * 0)) > 0) rz = f(rz * -1);
  p.rot.z = rz;
  v.tick = 0;
  v.mode = 0;
}

export const fireball_21 = {
  name: 'fireball-2.1-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1]];
    s.scale = f(r[2] / 100);
    s.speed = f(r[3] / 10);
    s.active = 1;
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let i = 0; i < instance.count; i++) resetUnluckyFireball(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    s.active = Math.min((s.active + 2) | 0, instance.count);
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        decayColor(p, h.LinearInt(0, 255, 0, 10, f(v.tick)), f(0.985));
        v.pos[0] = f(f(v.dir[0] * s.speed) + v.pos[0]);
        v.pos[1] = f(f(v.dir[1] * s.speed) + v.pos[1]);
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        p.scale.x = h.LinearInt(f(s.scale * 0.5), f(s.scale * f(0.3)), 0, 60, f(v.tick));
        p.scale.y = h.LinearInt(f(s.scale * f(0.4)), f(s.scale * f(0.2)), 0, 60, f(v.tick));
        if (v.tick > 60) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = integer(f((v.tick - v.mark) | 0));
        decayColor(p, h.LinearInt(255, 0, 0, 30, f(e)), f(0.95));
        v.pos[0] = f(f(v.dir[0] * s.speed) + v.pos[0]);
        v.pos[1] = f(f(v.dir[1] * s.speed) + v.pos[1]);
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        p.scale.x = h.LinearInt(f(s.scale * f(0.3)), f(s.scale * f(0.01)), 0, 30, f(e));
        if (e > 30) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else {
        resetUnluckyFireball(instance, i);
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
  },
};

function resetUnluckyFireball2(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, 0, 0, 0.5, 0.5);
  p.scale.set([s.scale, s.scale, 1]);
  let dx = f(f(h.frand() * 100) - 50),
    dy = f(f(h.frand() * 100) - 50),
    dz = 0;
  const len = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + 0)));
  if (len > 0) {
    dx = f(dx / len);
    dy = f(dy / len);
    dz = f(0 / len);
  }
  const dist = f(h.frand() * s.spread),
    px = f(s.anchor[0] + f(dist * dx)),
    py = f(s.anchor[1] + f(dist * dy)),
    pz = f(h.frand() * 50);
  v.pos = [px, py, pz];
  p.pos.set(v.pos);
  const ox = f(px - s.anchor[0]),
    oy = f(py - s.anchor[1]),
    oz = f(f(f(dist * dz) + 0) - 0),
    d = f(Math.sqrt(f(f(f(oy * oy) + f(ox * ox)) + f(oz * oz)))),
    g = integer(h.LinearInt(150, 40, 0, 80, d)) & 255;
  for (const vertex of p.vertices) vertex.color = ((0 << 24) | (150 << 16) | (g << 8) | 20) >>> 0;
  v.tick = 0;
  v.mode = 0;
}

export const fireball2_21 = {
  name: 'fireball2-2.1-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    instance.blendMode = 1;
    s.anchor = [r[0], r[1]];
    s.scale = f(r[2] / 100);
    s.spread = r[3];
    s.rise = f(r[4] / 100);
    s.fadeIn = integer(r[5]);
    s.hold = integer(r[6]);
    s.fadeOut = integer(r[7]);
    s.active = 1;
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let i = 0; i < instance.count; i++) resetUnluckyFireball2(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    s.active = Math.min((s.active + 2) | 0, instance.count);
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        const a = integer(h.LinearInt(0, 150, 0, f(s.fadeIn), f(v.tick))) & 255;
        for (const vertex of p.vertices)
          vertex.color = ((vertex.color & 0xffffff) | (a << 24)) >>> 0;
        v.pos[1] = f(v.pos[1] - s.rise);
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        if (v.tick > s.hold) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = (v.tick - v.mark) | 0,
          a = integer(h.LinearInt(150, 0, 0, f(s.fadeOut), f(e))) & 255;
        for (const vertex of p.vertices)
          vertex.color = ((vertex.color & 0xffffff) | (a << 24)) >>> 0;
        v.pos[1] = f(v.pos[1] - f(s.rise * f(0.4)));
        p.pos.x = v.pos[0];
        p.pos.y = v.pos[1];
        if (f(e) > f(s.fadeOut)) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else {
        resetUnluckyFireball2(instance, i);
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
  },
};
