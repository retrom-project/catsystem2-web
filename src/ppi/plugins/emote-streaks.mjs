// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, anchorOffset } from './common.mjs';
function opacity(p, value) {
  const a = integer(value) & 255;
  for (const vertex of p.vertices) vertex.color = ((vertex.color & 0xffffff) | (a << 24)) >>> 0;
}
function atlas(p, column, width, height) {
  for (const [n, v] of p.vertices.entries()) {
    v.u = f(column + (n % 2) * width);
    v.v = n < 2 ? 0 : height;
  }
}
export const em_down = {
  name: 'em-down-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      S = Math.max(f(0.001), f(r[2] / 100));
    s.anchor = [r[0], r[1]];
    s.size = S;
    s.durations = Array.from({ length: 6 }, (_, n) => integer(r[n + 5]));
    s.active = 1;
    s.counter = 0;
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let n = 0; n < instance.count; n++) {
      const p = instance.particle(n),
        v = s.particles[n];
      p.base.x = f(instance.parameters.width * 0.5);
      p.base.y = n === 0 ? f(instance.parameters.height * 0.5) : 0;
      if (n === 0) {
        atlas(p, 0.25, 0.75, 0.5);
        v.pos = [f(r[3] + r[0]), f(r[4] + r[1])];
        p.pos.set([...v.pos, 0]);
        p.scale.set([S, S, 1]);
      } else {
        atlas(p, 0, 0.25, 1);
        v.pos = [f(f(f(50 * n) * S) + r[0]), f(instance.host.frand() * f(S * 20) + r[1])];
        p.pos.set([...v.pos, f(n)]);
        v.height = f(f(f(f(instance.host.frand()) * f(0.3)) + f(0.8)) * S);
        p.scale.set([f(S * f(0.025)), f(S * f(0.1)), 1]);
      }
      alpha(p, 0);
    }
  },
  exec(instance) {
    if (!instance.count) return;
    const s = instance.state,
      S = s.size,
      d = s.durations,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if (s.counter > 5) {
      s.active = Math.min(s.active + 1, instance.count);
      s.counter = 0;
    }
    for (let n = 0; n < s.active; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        e = (v.tick - v.mark) | 0;
      p.pos.x = v.pos[0];
      p.pos.y = v.pos[1];
      if (n === 0) {
        if (v.mode < 2) {
          p.scale.x = h.LinearInt(f(S * f(0.01)), f(S * 2.5), 0, f((d[0] + d[1]) | 0), f(v.tick));
          p.scale.y = h.LinearInt(
            f(S * f(0.01)),
            f(S * f(1.8)),
            0,
            f((d[0] + d[1]) | 0),
            f(v.tick),
          );
          opacity(p, h.LinearInt(0, 128, 0, f((d[0] + d[1]) | 0), f(v.tick)));
          if (v.tick > d[v.mode]) {
            v.mode++;
            v.mark = v.tick;
          }
        }
      } else if (v.mode === 0) {
        p.scale.x = h.LinearInt(f(S * f(0.025)), f(S * 0.25), 0, f(d[0]), f(e));
        p.scale.y = h.LinearInt(f(S * f(0.1)), f(v.height * f(1.2)), 0, f(d[0]), f(e));
        opacity(p, h.LinearInt(0, 255, 0, f(d[0]), f(e)));
        if (e > d[0]) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        p.scale.y = h.LinearInt(f(S * f(1.2)), v.height, 0, f(d[1]), f(e));
        if (e > d[1]) {
          v.mode = 2;
          v.mark = v.tick;
        }
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
    s.counter++;
  },
};
