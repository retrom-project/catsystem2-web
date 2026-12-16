// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv, anchorOffset } from './common.mjs';
import { makeArcSpline, sampleSpline } from './spline.mjs';

const STRIP_4 = [0, 0.25, 0.5, 0.75];
const TWO_PI = f(Math.PI * 2);

function resetVolt(instance, index, fadeIn, fadeOut) {
  const s = instance.state,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  p.scale.set([s.scale, s.scale, 1]);
  opacity(p, 0);
  v.pos = [s.head[0], s.head[1], 0];
  p.pos.set(v.pos);
  v.fadeIn = fadeIn;
  v.fadeOut = fadeOut;
  v.tick = 0;
  v.mode = 0;
}

function resetVolt3(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = instance.parameters.height;
  uv(p, STRIP_4[h.rand() & 3], 0, 0.25, 1);
  p.scale.x = f(s.scale * f(0.3));
  const r0 = h.frand();
  p.scale.y = f(f(f(f(r0 * 2) - 1) * 0.25) + f(s.scale * f(0.2)));
  p.scale.z = 1;
  opacity(p, 0);
  v.pos = [s.head[0], s.head[1], 0];
  p.pos.set(v.pos);
  p.rot.z = f(h.frand() * TWO_PI);
  const r1 = h.frand();
  v.fadeIn = integer(f(f(f(f(r1 * 2) - 1) * 5) + 10));
  const r2 = h.frand();
  v.fadeOut = integer(f(f(f(f(r2 * 2) - 1) * 15) + 20));
  v.tick = 0;
  v.mode = 0;
}

function resetVolt4Particle(instance, index) {
  const s = instance.state,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  p.scale.set([s.scale, s.scale, 1]);
  opacity(p, 0);
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
}

function setQuadVertices(p, v0, v1, mid) {
  p.vertices[0].x = v0[0];
  p.vertices[0].y = v0[1];
  p.vertices[0].z = v0[2];
  p.vertices[1].x = v1[0];
  p.vertices[1].y = v1[1];
  p.vertices[1].z = v1[2];
  p.vertices[2].x = mid[0];
  p.vertices[2].y = mid[1];
  p.vertices[2].z = mid[2];
  p.vertices[3].x = mid[0];
  p.vertices[3].y = mid[1];
  p.vertices[3].z = mid[2];
}

function spawnVolt4Single(instance, index) {
  const s = instance.state,
    p = instance.particle(index);
  resetVolt4Particle(instance, index);
  setQuadVertices(p, s.prevHead, s.head, s.mid);
}

function spawnVolt4Segment(instance, index, seg, total) {
  const s = instance.state,
    p = instance.particle(index);
  resetVolt4Particle(instance, index);
  const dt = f(f((s.elapsed - s.prevElapsed) | 0) / f(total)),
    t0 = f(f(s.prevElapsed) + f(f(seg) * dt)),
    t1 = f(f(s.prevElapsed) + f(f((seg + 1) | 0) * dt)),
    v0 = [...sampleSpline(s.path, t0)],
    v1 = [...sampleSpline(s.path, t1)];
  setQuadVertices(p, v0, v1, s.mid);
}

export const volt = {
  name: 'volt-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.start = [r[0], r[1], r[2]];
    s.end = [r[3], r[4], r[5]];
    s.duration = f(integer(r[6]));
    s.alpha = r[7];
    s.angle = r[8];
    s.radius = r[9];
    s.scale = f(r[10] / 100);
    if (r[11] !== 0) instance.blendMode = 1;
    s.active = 0;
    s.elapsed = 0;
    s.head = [...s.start];
    s.path = makeArcSpline(instance.host, s.start, s.end, s.angle, s.radius, s.duration);
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      fadeIn: 3,
      fadeOut: 30,
      pos: [0, 0, 0],
    }));
    for (let i = 0; i < instance.count; i++) resetVolt(instance, i, 3, 30);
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
      if (v.mode === 0) v.mode = 1;
      if (v.mode === 1) {
        const sc = f(p.scale.x * f(0.98));
        p.pos.set(s.head);
        p.scale.x = sc;
        p.scale.y = sc;
        opacity(p, h.LinearInt(0, s.alpha, 0, f(v.fadeIn), f(v.tick)));
        if (v.tick > v.fadeIn) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const sc = f(p.scale.x * f(0.98));
        p.pos.set(s.head);
        p.scale.x = sc;
        p.scale.y = sc;
        opacity(p, h.LinearInt(s.alpha, 0, 0, f(v.fadeOut), f(v.tick)));
        if (v.tick > v.fadeOut) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetVolt(instance, i, 3, 30);
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
    s.elapsed = (s.elapsed + step) | 0;
  },
};

export const volt2 = {
  name: 'volt2-js',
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
    if (r[12] !== 0) instance.blendMode = 1;
    s.active = 0;
    s.elapsed = 0;
    s.head = [...s.start];
    s.path = makeArcSpline(instance.host, s.start, s.end, s.angle, s.radius, s.duration);
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      fadeIn: 5,
      fadeOut: 20,
      pos: [0, 0, 0],
    }));
    for (let i = 0; i < instance.count; i++) resetVolt(instance, i, 5, 20);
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
        const sc = f(p.scale.x * f(0.9));
        p.pos.set(s.head);
        p.scale.x = sc;
        p.scale.y = sc;
        opacity(p, h.LinearInt(0, f(s.alpha), 0, f(v.fadeIn), f(v.tick)));
        if (v.tick > v.fadeIn) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const sc = f(p.scale.x * f(0.9));
        p.pos.set(s.head);
        p.scale.x = sc;
        p.scale.y = sc;
        opacity(p, h.LinearInt(f(s.alpha), 0, 0, f(v.fadeOut), f(v.tick)));
        if (v.tick > v.fadeOut) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetVolt(instance, i, 5, 20);
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
    s.elapsed = (s.elapsed + step) | 0;
  },
};

export const volt3 = {
  name: 'volt3-js',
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
    if (r[12] !== 0) instance.blendMode = 1;
    s.active = 0;
    s.elapsed = 0;
    s.head = [...s.start];
    s.path = makeArcSpline(instance.host, s.start, s.end, s.angle, s.radius, s.duration);
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      fadeIn: 0,
      fadeOut: 0,
      pos: [0, 0, 0],
    }));
    for (let i = 0; i < instance.count; i++) resetVolt3(instance, i);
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
        p.pos.set(v.pos);
        opacity(p, h.LinearInt(0, f(s.alpha), 0, f(v.fadeIn), f(v.tick)));
        uv(p, STRIP_4[h.rand() & 3], 0, 0.25, 1);
        if (v.tick > v.fadeIn) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        p.pos.set(v.pos);
        opacity(p, h.LinearInt(f(s.alpha), 0, 0, f(v.fadeOut), f(v.tick)));
        uv(p, STRIP_4[h.rand() & 3], 0, 0.25, 1);
        if (v.tick > v.fadeOut) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetVolt3(instance, i);
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
    s.elapsed = (s.elapsed + step) | 0;
  },
};

export const volt4 = {
  name: 'volt4-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.start = [r[0], r[1], r[2]];
    s.end = [r[3], r[4], r[5]];
    s.duration = f(integer(r[6]));
    s.d0 = integer(r[7]);
    s.d1 = integer(r[8]);
    s.d2 = integer(r[9]);
    s.alpha = r[10];
    s.angle = r[11];
    s.radius = r[12];
    s.scale = f(r[13] / 100);
    if (integer(r[14]) !== 0) instance.blendMode = 1;
    s.mid = [
      f(f(s.start[0] + s.end[0]) * 0.5),
      f(f(s.end[1] + s.start[1]) * 0.5),
      f(f(s.start[2] + s.end[2]) * 0.5),
    ];
    s.path = makeArcSpline(instance.host, s.start, s.end, s.angle, s.radius, s.duration);
    s.head = [...s.start];
    s.prevHead = [...s.start];
    s.elapsed = 0;
    s.prevElapsed = 0;
    s.active = 0;
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let i = 0; i < instance.count; i++) resetVolt4Particle(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    const cur = sampleSpline(s.path, f(s.elapsed));
    s.head = [cur[0], cur[1], cur[2]];
    const dx = f(s.head[0] - s.prevHead[0]),
      dy = f(s.head[1] - s.prevHead[1]),
      dz = f(s.head[2] - s.prevHead[2]),
      dist = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + f(dz * dz)))),
      segCount = integer(f(f(integer(dist)) / 10));
    if ((s.active + segCount) >>> 0 < instance.count) {
      if (segCount !== 0) {
        for (let i = 0; i < segCount; i++) spawnVolt4Segment(instance, s.active + i, i, segCount);
        s.active = (s.active + segCount) | 0;
      } else {
        spawnVolt4Single(instance, s.active);
        s.active = (s.active + 1) | 0;
      }
    }
    let idx = 0;
    const bytes = instance.records();
    while (idx < s.active) {
      const p = instance.particle(idx),
        v = s.particles[idx];
      let remove = false;
      if (v.mode === 0) {
        const e = integer(f((v.tick - v.mark) | 0));
        opacity(p, h.LinearInt(0, s.alpha, 0, f(s.d0), f(v.tick)));
        if (e > s.d0) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        if (integer(f((v.tick - v.mark) | 0)) > s.d1) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = integer(f((v.tick - v.mark) | 0));
        opacity(p, h.LinearInt(s.alpha, 0, 0, f(s.d2), f(e)));
        if (e > s.d2) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetVolt4Particle(instance, idx);
        remove = true;
      }
      v.tick = (v.tick + step) | 0;
      if (remove) {
        const last = (s.active - 1) | 0;
        if (idx !== last) {
          bytes.copyWithin(idx * 148, last * 148, (last + 1) * 148);
          s.particles[idx] = { ...s.particles[last] };
          resetVolt4Particle(instance, last);
        }
        s.active = last;
      } else {
        idx++;
      }
    }
    s.prevElapsed = s.elapsed;
    s.elapsed = (s.elapsed + step) | 0;
    s.prevHead = [...s.head];
  },
};
