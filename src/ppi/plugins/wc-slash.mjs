// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity } from './common.mjs';
import { spline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';

function emit(instance, index, start, end) {
  const s = instance.state,
    p = instance.particle(index);
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  p.scale.set([s.size, s.size, 1]);
  opacity(p, 0);
  for (let k = 0; k < 4; k++)
    for (let a = 0; a < 3; a++)
      p.vertices[k][['x', 'y', 'z'][a]] = (k === 0 ? start : k === 1 ? end : s.tip)[a];
  s.particles[index] = { tick: 0, mark: 0, mode: 0 };
}
export const wc_slash = {
  name: 'wc-slash-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.path = spline();
    for (let n = 0; n < 3; n++) addPoint(s.path, r.slice(n * 3, n * 3 + 3));
    prepareSpline(s.path, f(integer(r[9])), f(s.path.total / 2));
    s.tip = Array.from({ length: 3 }, (_, a) => {
      const middle = f(f(r[6 + a] + r[a]) * 0.5);
      return f(middle + f(f(middle - r[3 + a]) * 0.5));
    });
    s.size = f(r[13] / 100);
    s.alpha = integer(r[14]);
    s.durations = [integer(r[10]), integer(r[11]), integer(r[12])];
    s.active = 0;
    s.tick = 0;
    s.before = 0;
    s.previous = r.slice(0, 3);
    if (integer(r[15])) instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let n = 0; n < instance.count; n++) {
      const p = instance.particle(n);
      p.base.x = f(instance.parameters.width * 0.5);
      p.base.y = f(instance.parameters.height * 0.5);
      p.scale.set([s.size, s.size, 1]);
      opacity(p, 0);
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      position = Array.from(sampleSpline(s.path, f(s.tick))),
      d = position.map((x, a) => f(s.previous[a] - x));
    const distance = f(Math.sqrt(f(f(f(d[1] * d[1]) + f(d[0] * d[0])) + f(d[2] * d[2])))),
      segments = integer(f(f(integer(distance)) / 40));
    if ((s.active + segments) >>> 0 < instance.count) {
      if (!segments) emit(instance, s.active++, s.previous, position);
      else if (segments > 0) {
        const interval = f(f((s.tick - s.before) | 0) / f(segments));
        for (let n = 0; n < segments; n++)
          emit(
            instance,
            s.active + n,
            Array.from(sampleSpline(s.path, f(f(f(n) * interval) + f(s.before)))),
            Array.from(sampleSpline(s.path, f(f(f(n + 1) * interval) + f(s.before)))),
          );
        s.active += segments;
      }
    }
    for (let n = 0; n < s.active; n++) {
      const v = s.particles[n],
        p = instance.particle(n),
        elapsed = integer(f((v.tick - v.mark) | 0));
      if (v.mode === 0) {
        opacity(p, h.LinearInt(0, f(s.alpha), 0, f(s.durations[0]), f(v.tick)));
        if (elapsed > s.durations[0]) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        if (elapsed > s.durations[1]) {
          v.mode = s.durations[2] < 0 ? 3 : 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        opacity(p, h.LinearInt(f(s.alpha), 0, 0, f(s.durations[2]), f(elapsed)));
        if (elapsed > s.durations[2]) {
          v.mode = 3;
          v.mark = v.tick;
        }
      }
      v.tick = (v.tick + step) | 0;
    }
    s.before = s.tick;
    s.tick = (s.tick + step) | 0;
    s.previous = position;
  },
};
