// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
function reset(instance, index) {
  const s = instance.state,
    v = s.particles[index],
    p = instance.particle(index),
    h = instance.host;
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  p.scale.set([s.size[0], s.size[0], 1]);
  opacity(p, 0);
  p.pos.set([
    f(f(f(f(h.frand() * 2) - 1) * 100) + s.center[0]),
    f(f(f(f(h.frand() * 2) - 1) * 100) + s.center[1]),
    0,
  ]);
  v.tick = 0;
  v.mode = 0;
  v.previous = Array.from(p.pos);
  clearSpline(v.path);
  addPoint(v.path, Array.from(p.pos));
  let x = f(p.pos.x - s.center[0]),
    y = f(p.pos.y - s.center[1]);
  const length = f(Math.sqrt(f(f(f(y * y) + f(x * x)) + 0)));
  if (length > 0) {
    x = f(x / length);
    y = f(y / length);
  }
  addPoint(v.path, [f(s.center[0] + f(x * s.distance)), f(s.center[1] + f(y * s.distance)), 0]);
  v.duration = f(f(h.frand() * f(s.duration * f(0.7))) + f(s.duration * f(0.3)));
  prepareSpline(v.path, v.duration, s.distance);
  for (let j = 0; j < s.tails; j++) {
    const node = s.particles[s.heads + index * s.tails + j],
      tail = instance.particle(s.heads + index * s.tails + j);
    node.tick = 0;
    node.mode = 0;
    tail.pos.set(p.pos);
    opacity(tail, 0);
  }
}
export const radiate = {
  name: 'radiate-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      divisor = integer(r[0]) >>> 0;
    s.heads = divisor ? Math.floor(instance.count / divisor) : instance.count;
    s.tails = divisor ? divisor - 1 : 0;
    s.duration = r[1];
    s.center = [r[2], r[3], 0];
    s.size = [f(r[4] / 1000), f(r[5] / 1000)];
    s.distance = r[6];
    s.active = 0;
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, (_, n) => ({
      tick: 0,
      mark: 0,
      mode: 0,
      ...(n < s.heads && { path: spline(2) }),
    }));
    for (let n = 0; n < s.heads; n++) reset(instance, n);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    s.active = Math.min(s.active + 1, s.heads);
    for (let n = 0; n < s.active; n++) {
      const v = s.particles[n],
        p = instance.particle(n);
      if (v.mode === 0 || v.mode === 1) {
        p.pos.set(sampleSpline(v.path, f(v.tick)));
        if (v.mode === 0) {
          const size = h.LinearInt(s.size[0], s.size[1], 0, v.duration, f(v.tick));
          p.scale.x = size;
          p.scale.y = size;
        }
        if (f(v.tick) > (v.mode === 0 ? v.duration : s.duration)) {
          v.mark = v.tick;
          v.mode = 2;
        }
      } else reset(instance, n);
      if (v.mode === 0)
        for (let j = 0; j < s.tails; j++) {
          const node = s.particles[s.heads + n * s.tails + j],
            tail = instance.particle(s.heads + n * s.tails + j);
          if (node.mode) continue;
          const vector = Array.from(p.pos, (x, a) => f(x - v.previous[a])),
            distance = h.sqrt(
              f(f(f(vector[0] * vector[0]) + f(vector[1] * vector[1])) + f(vector[2] * vector[2])),
            );
          if (distance !== 0) {
            h.VecNormalize(vector);
            const angle = h.acos(f(f(f(vector[0] * 0) + vector[1]) + f(vector[2] * 0)));
            tail.rot.z = f(
              f(f(f(vector[1] * 0) + f(p.pos.x - v.previous[0])) + f(vector[2] * 0)) > 0
                ? -angle
                : angle,
            );
            tail.pos.set(Array.from(p.pos, (x, a) => f(f(x + v.previous[a]) * 0.5)));
            tail.base.set(p.base);
            tail.scale.set(p.scale);
            tail.scale.y = f(
              f(h.VecGetDistance(Array.from(p.pos), v.previous) * f(0.7)) * tail.scale.y,
            );
          } else {
            tail.pos.set(p.pos);
            tail.base.set(p.base);
            tail.scale.set(p.scale);
          }
          node.mode = 1;
          break;
        }
      for (let j = 0; j < s.tails; j++) {
        const node = s.particles[s.heads + n * s.tails + j],
          tail = instance.particle(s.heads + n * s.tails + j);
        if (!node.mode) continue;
        opacity(tail, h.LinearInt(255, 0, 0, f(s.tails), f(node.tick)));
        node.tick = (node.tick + step) | 0;
        if (node.tick >>> 0 >= s.tails) {
          node.tick = 0;
          node.mode = 0;
          opacity(tail, 0);
        }
      }
      v.previous = Array.from(p.pos);
      v.tick = (v.tick + step) | 0;
    }
  },
};
