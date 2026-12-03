// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv } from './common.mjs';
import { spline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';

export const energy = {
  name: 'energy-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      h = instance.host;
    s.start = [r[0], r[1], 0];
    s.end = [r[2], r[3], 0];
    s.size = Math.max(f(0.001), f(r[4] / 100));
    s.spread = Math.max(f(0.001), f(r[5] / 100));
    s.extent = r[6];
    s.range = r[7];
    s.durations = Array.from({ length: 5 }, (_, n) => Math.max(0, integer(r[8 + n])));
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, () => ({ path: spline(3) }));
    for (let n = 0; n < instance.count; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        tile = h.rand() % 3;
      p.base.x = f(instance.parameters.width * 0.5);
      p.base.y = f(instance.parameters.height * 0.5);
      uv(p, tile === 2 ? 0.5 : 0, tile === 1 ? 0.5 : 0, 0.5, 0.5);
      p.pos.set(s.start);
      const size = f(f(f(f(h.frand() * 2) - 1) * s.spread) + s.size);
      p.scale.set([size, size, 1]);
      alpha(p, 0);
      let x = f(f(h.frand() * 2) - 1),
        y = f(f(h.frand() * 2) - 1);
      const length = f(Math.sqrt(f(f(f(y * y) + f(x * x)) + 0)));
      if (length > 0) {
        x = f(x / length);
        y = f(y / length);
      }
      const dx = f(f(f(h.frand() * s.extent) + s.extent) * x),
        dy = f(f(f(h.frand() * s.extent) + f(s.extent * 0.5)) * y);
      addPoint(v.path, s.start);
      addPoint(v.path, [f(s.start[0] + dx), f(s.start[1] + dy), 0]);
      addPoint(v.path, s.end);
      prepareSpline(
        v.path,
        f((s.durations[0] + s.durations[1] + s.durations[2]) | 0),
        f(v.path.total * 0.5),
      );
      v.tick = s.durations[0];
      v.mode = 0;
      v.mark = 0;
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    for (let n = 0; n < instance.count; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        elapsed = (v.tick - v.mark) | 0;
      if (v.mode > 2) continue;
      p.pos.set(sampleSpline(v.path, f(v.tick)));
      if (v.mode === 1) opacity(p, h.LinearInt(0, 255, 0, f(s.durations[1]), f(elapsed)));
      if (v.mode === 2) {
        p.scale.x = f(p.scale.x * f(0.997));
        p.scale.y = f(p.scale.y * f(0.997));
        p.scale.z = 1;
        opacity(p, h.LinearInt(255, 0, 0, f(s.durations[2]), f(elapsed)));
      }
      for (const vertex of p.vertices) {
        const r = (h.rand() % 200) + 56,
          g = (h.rand() % 200) + 56,
          b = (h.rand() % 200) + 56;
        vertex.color = ((vertex.color & 0xff000000) | (b << 16) | (g << 8) | r) >>> 0;
      }
      if ((v.mode === 0 ? v.tick : elapsed) > s.durations[v.mode]) {
        v.mode++;
        v.mark = v.tick;
      }
      v.tick = (v.tick + step) | 0;
    }
  },
};
