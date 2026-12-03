// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, anchorOffset } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { randomWedge } from './emote-bursts.mjs';
function opacity(p, value) {
  const a = integer(value) & 255;
  for (const vertex of p.vertices) vertex.color = ((vertex.color & 0xffffff) | (a << 24)) >>> 0;
}
function halfAtlas(p, column, flipped) {
  for (const [n, v] of p.vertices.entries()) {
    v.u = f(column + ((n % 2 === 0) === flipped ? 0.5 : 0));
    v.v = n < 2 ? 0 : 0.5;
  }
}
function rotatedUp(angle, length) {
  const quantized = f(integer(f(angle * 1000)) / 1000);
  return [f(f(Math.sin(quantized)) * length), f(f(-f(Math.cos(quantized))) * length), 0];
}
export const em_sigh = {
  name: 'em-sigh-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1]];
    s.orientation = integer(r[2]);
    s.size = Math.max(f(0.001), f(r[3] / 100));
    s.durations = [integer(r[4]), integer(r[5])];
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      pos: [0, 0, 0],
    }));
    if (!instance.count) return;
    const p = instance.particle(0),
      angle = f(s.orientation ? 2.2 : -2.2),
      length = f(s.size * 100),
      first = rotatedUp(angle, length).map((value, n) => f(value + (n < 2 ? s.anchor[n] : 0))),
      second = rotatedUp(f(angle * f(0.85)), length).map((value, n) =>
        f(f(value / f(0.99)) + first[n]),
      );
    p.base.x = f(instance.parameters.width * 0.5);
    p.base.y = f(instance.parameters.height * 0.5);
    p.pos.set([...s.anchor, 0]);
    p.scale.set([s.size, s.size, 1]);
    halfAtlas(p, 0, s.orientation !== 0);
    alpha(p, 0);
    s.path = spline();
    addPoint(s.path, [...s.anchor, 0]);
    addPoint(s.path, first);
    addPoint(s.path, second);
    prepareSpline(s.path, f((s.durations[0] + s.durations[1]) | 0), 25);
    for (let n = 1; n < instance.count; n++) {
      const tail = instance.particle(n);
      tail.base.set(p.base);
      tail.pos.set(p.pos);
      tail.scale.set(p.scale);
      halfAtlas(tail, 0.5, s.orientation !== 0);
      alpha(tail, 0);
    }
  },
  exec(instance) {
    if (!instance.count) return;
    const s = instance.state,
      h = instance.host,
      p = instance.particle(0),
      v = s.particles[0],
      step = delta(instance),
      offset = anchorOffset(instance),
      e = (v.tick - v.mark) | 0,
      point = sampleSpline(s.path, f(v.tick));
    p.pos.x = point[0];
    p.pos.y = point[1];
    if (v.mode < 2) {
      if (v.mode === 0) opacity(p, h.LinearInt(0, 255, 0, f(s.durations[0]), f(e)));
      const vector = point.map((value, n) => f(value - (n < 2 ? s.anchor[n] : 0))),
        length = f(
          Math.sqrt(
            f(f(f(vector[0] * vector[0]) + f(vector[1] * vector[1])) + f(vector[2] * vector[2])),
          ),
        );
      if (length > 0) for (let n = 0; n < 3; n++) vector[n] = f(vector[n] / length);
      let angle = h.acos(f(f(f(vector[0] * 0) + vector[1]) + f(vector[2] * 0)));
      if (f(f(f(vector[1] * 0) + vector[0]) + f(vector[2] * 0)) > 0) angle = f(-angle);
      p.rot.z = f(angle + (s.orientation ? f(0.8) : f(-0.8)));
      if (e > s.durations[v.mode]) {
        v.mode = v.mode === 0 ? 1 : 10;
        v.mark = v.tick;
      }
    }
    if (v.mode !== 10)
      for (let n = 1; n < instance.count; n++)
        if (s.particles[n].mode === 0) {
          const tail = instance.particle(n),
            phase = s.particles[n];
          phase.pos = Array.from(p.pos);
          tail.pos.set(p.pos);
          tail.pos.z = f(tail.pos.z - 1);
          tail.rot.set(p.rot);
          tail.scale.set(p.scale);
          phase.mode = 1;
          break;
        }
    for (let n = 1; n < instance.count; n++) {
      const tail = instance.particle(n),
        phase = s.particles[n];
      if (!phase.mode) continue;
      tail.pos.x = phase.pos[0];
      tail.pos.y = phase.pos[1];
      opacity(tail, h.LinearInt(30, 0, 0, 20, f(phase.tick)));
      tail.scale.x = f(tail.scale.x * f(1.005));
      tail.scale.y = tail.scale.x;
      phase.tick = (phase.tick + step) | 0;
      if (phase.tick > 20) {
        opacity(tail, 0);
        phase.tick = 0;
        phase.mode = 0;
      }
      tail.pos.x = f(tail.pos.x + offset[0]);
      tail.pos.y = f(tail.pos.y + offset[1]);
    }
    p.pos.x = f(p.pos.x + offset[0]);
    p.pos.y = f(p.pos.y + offset[1]);
    v.tick = (v.tick + step) | 0;
  },
};

function easedSpark(host, from, to, time, duration) {
  time = Math.max(1, time);
  if (time >>> 0 >= duration) return to;
  const start = host.Deg2Rad(90),
    end = host.Deg2Rad(0),
    angle = host.LinearInt(start, end, 0, duration, time),
    x = f(f(f(host.cos(angle) - host.cos(start)) * f(to[0] - from[0])) + from[0]),
    yStart = host.Deg2Rad(180),
    yEnd = host.Deg2Rad(270),
    yAngle = host.LinearInt(yStart, yEnd, 0, duration, time),
    y = f(from[1] - f(f(host.sin(yAngle) - host.sin(yStart)) * f(to[1] - from[1])));
  return [x, y, 0];
}
export const em_kyupin = {
  name: 'em-kyupin-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1]];
    s.size = Math.max(f(0.001), f(r[3] / 100));
    s.durations = Array.from({ length: 6 }, (_, n) => integer(r[n + 4]));
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    if (!instance.count) return;
    const p = instance.particle(0);
    p.base.x = f(instance.parameters.width * 0.5);
    p.base.y = f(instance.parameters.height * 0.5);
    p.pos.set([...s.anchor, 0]);
    p.scale.set([f(s.size * f(0.1)), f(s.size * f(0.1)), 1]);
    alpha(p, 0);
    for (let n = 1; n < instance.count; n++) {
      const tail = instance.particle(n);
      tail.pos.set(p.pos);
      tail.base.x = p.base.x;
      tail.base.y = p.base.y;
      alpha(tail, 0);
    }
  },
  exec(instance) {
    if (!instance.count) return;
    const s = instance.state,
      h = instance.host,
      p = instance.particle(0),
      v = s.particles[0],
      step = delta(instance),
      offset = anchorOffset(instance),
      e = (v.tick - v.mark) | 0,
      S = s.size,
      d = s.durations;
    p.pos.x = s.anchor[0];
    p.pos.y = s.anchor[1];
    if (v.mode === 0 || v.mode === 1 || v.mode === 3 || v.mode === 4) {
      const mode = v.mode,
        from =
          mode === 0 ? f(S * f(0.1)) : mode === 1 ? f(S * f(1.1)) : mode === 3 ? S : f(S * f(1.05)),
        to = mode === 0 ? f(S * f(1.1)) : mode === 3 ? f(S * f(1.05)) : S;
      p.scale.x = p.scale.y = h.LinearInt(from, to, 0, f(d[mode === 0 ? 0 : 1]), f(e));
      if (mode === 0) opacity(p, h.LinearInt(0, 255, 0, f(d[0]), f(e)));
      if (e > d[mode]) {
        if (mode === 0) p.rot.z = 0;
        v.mode = mode === 4 ? 2 : mode + 1;
        v.mark = v.tick;
      }
    } else if (v.mode === 2 && e > d[2]) {
      v.mode = 3;
      v.mark = v.tick;
    }
    const tailCount = instance.count - 1;
    for (let n = 1; n < instance.count; n++)
      if (s.particles[n].mode === 0 && h.rand() % 300 === 0) {
        const tail = instance.particle(n),
          phase = s.particles[n],
          vector = [f(h.frand()), f(h.frand()), 0],
          length = f(Math.sqrt(f(f(vector[0] * vector[0]) + f(vector[1] * vector[1]))));
        if (length > 0) for (let k = 0; k < 3; k++) vector[k] = f(vector[k] / length);
        vector[0] = f(vector[0] * (h.rand() & 1 ? 1 : -1));
        vector[1] = f(vector[1] * (h.rand() & 1 ? 1 : -1));
        const first = f(f(h.frand() * 30) + 30);
        phase.from = vector.map((value, k) =>
          f(f(f(value * first) * p.scale.x) + (k < 2 ? s.anchor[k] : 0)),
        );
        const second = f(f(h.frand() * 30) + 30);
        phase.to = vector.map((value, k) => f(f(f(value * second) * p.scale.x) + phase.from[k]));
        tail.base.set(p.base);
        tail.pos.set(p.pos);
        tail.scale.x = tail.scale.y = f(S * f(0.1));
        phase.mode = 1;
        break;
      }
    for (let n = 1; n < instance.count; n++) {
      const tail = instance.particle(n),
        phase = s.particles[n];
      if (!phase.mode) continue;
      const position = easedSpark(h, phase.from, phase.to, f(phase.tick), f(tailCount));
      tail.pos.x = position[0];
      tail.pos.y = position[1];
      opacity(tail, h.LinearInt(255, 0, 0, f(tailCount), f(phase.tick)));
      phase.tick = (phase.tick + step) | 0;
      if (phase.tick >= tailCount) {
        phase.tick = 0;
        phase.mode = 0;
        opacity(tail, 0);
      }
      tail.pos.x = f(tail.pos.x + offset[0]);
      tail.pos.y = f(tail.pos.y + offset[1]);
    }
    p.pos.x = f(p.pos.x + offset[0]);
    p.pos.y = f(p.pos.y + offset[1]);
    v.tick = (v.tick + step) | 0;
  },
};

function resetKirakira(instance, index) {
  const s = instance.state,
    h = instance.host,
    v = s.particles[index],
    p = instance.particle(index);
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  halfAtlas(p, 0, false);
  for (const vertex of p.vertices) vertex.v = f(vertex.v + 0.5);
  p.pos.set([...s.anchor, 0]);
  v.size = f(f(h.frand() * s.size) + f(s.size * f(0.01)));
  p.scale.set([v.size, v.size, 1]);
  alpha(p, 0);
  const direction = randomWedge(h, s.angle, h.rand() & 1 ? -1 : 1),
    distance = f(f(h.frand() * s.distance) + s.distance);
  clearSpline(v.path);
  addPoint(v.path, [...s.anchor, 0]);
  addPoint(
    v.path,
    direction.map((value, n) => f(f(value * distance) + (n < 2 ? s.anchor[n] : 0))),
  );
  prepareSpline(v.path, f((s.durations[0] + s.durations[1] + s.durations[2]) | 0), 1);
  const tail = instance.particle(s.heads + index),
    phase = s.particles[s.heads + index];
  phase.tick = 0;
  phase.mode = 0;
  tail.pos.set(p.pos);
  tail.pos.z = f(tail.pos.z + 1);
  alpha(tail, 0);
  v.tick = s.durations[0];
  v.mark = 0;
  v.mode = 0;
}
export const kirakira = {
  name: 'kirakira-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1]];
    s.size = Math.max(f(0.001), f(r[2] / 100));
    s.distance = r[3];
    s.angle = r[4];
    s.durations = [r[5], r[6], r[7]].map((x) => Math.max(0, integer(x)));
    s.heads = instance.count >>> 1;
    s.active = 1;
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      path: spline(),
    }));
    for (let n = 0; n < s.heads; n++) resetKirakira(instance, n);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if (h.rand() % 2 === 0) s.active++;
    s.active = Math.min(s.active, s.heads);
    for (let n = 0; n < s.active; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        e = (v.tick - v.mark) | 0;
      if (v.mode < 3) {
        p.pos.set(sampleSpline(v.path, f(v.tick)));
        if (v.mode !== 0) {
          p.scale.x = f(f(h.TriWave(f(v.tick), 30) / 20) + v.size);
          p.scale.y = f(v.size - f(h.TriWave(f(v.tick), 30) / 40));
          p.scale.z = 1;
          opacity(
            p,
            h.LinearInt(
              v.mode === 1 ? 0 : 255,
              v.mode === 1 ? 255 : 0,
              0,
              f(s.durations[v.mode]),
              f(e),
            ),
          );
        }
        if ((v.mode === 0 ? v.tick : e) > s.durations[v.mode]) {
          v.mode++;
          v.mark = v.tick;
        }
      } else resetKirakira(instance, n);
      const tail = instance.particle(s.heads + n),
        phase = s.particles[s.heads + n];
      if (phase.mode === 0) {
        tail.base.set(p.base);
        tail.pos.x = p.pos.x;
        tail.pos.y = p.pos.y;
        opacity(tail, 0);
        halfAtlas(tail, 0.5, false);
        tail.scale.set(p.scale);
        phase.mode = 1;
      }
      tail.pos.x = p.pos.x;
      tail.pos.y = p.pos.y;
      opacity(tail, (p.vertices[0].color >>> 24) >>> 1);
      tail.scale.set(p.scale);
      phase.tick = (phase.tick + 1) | 0;
      if (v.mode === 1) opacity(tail, p.vertices[3].color >>> 24);
      tail.pos.x = f(tail.pos.x + offset[0]);
      tail.pos.y = f(tail.pos.y + offset[1]);
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
  },
};
