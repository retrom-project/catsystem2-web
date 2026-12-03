// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, anchorOffset } from './common.mjs';
import { spline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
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
