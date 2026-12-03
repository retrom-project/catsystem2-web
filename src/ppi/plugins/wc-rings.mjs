// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, anchorOffset } from './common.mjs';
export const ring = {
  name: 'ring-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      divisor = integer(r[0]) >>> 0;
    s.heads = divisor ? Math.floor(instance.count / divisor) : instance.count;
    s.tails = divisor ? divisor - 1 : 0;
    s.anchor = [r[1], r[2]];
    s.size = Math.max(f(0.001), f(r[3] / 100));
    s.endSize = Math.max(f(0.001), f(r[4] / 100));
    const interval = integer(r[5]);
    s.interval = interval < 0 ? 1 : interval;
    s.durations = [integer(r[6]), integer(r[7])];
    s.active = 0;
    s.counter = 0;
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let n = 0; n < s.heads; n++) {
      const p = instance.particle(n);
      p.base.x = f(instance.parameters.width * 0.5);
      p.base.y = f(instance.parameters.height * 0.5);
      p.pos.set([...s.anchor, 0]);
      p.scale.set([s.size, s.size, 1]);
      alpha(p, 0);
      for (let t = 0; t < s.tails; t++) {
        const tail = instance.particle(s.heads + n * s.tails + t);
        tail.base.x = p.base.x;
        tail.base.y = p.base.y;
        tail.pos.set(p.pos);
        tail.pos.z = f(t + 1);
        alpha(tail, 0);
      }
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if (!s.interval) throw new RangeError('PPI ring emission interval divides by zero');
    if (s.counter % s.interval === 0) s.active++;
    s.counter = (s.counter + 1) | 0;
    s.active = Math.min(s.active, s.heads);
    for (let n = 0; n < s.active; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        e = (v.tick - v.mark) | 0;
      p.pos.x = s.anchor[0];
      p.pos.y = s.anchor[1];
      if (v.mode < 2) {
        p.scale.x = p.scale.y = h.LinearInt(
          s.size,
          s.endSize,
          0,
          f((s.durations[0] + s.durations[1]) | 0),
          f(v.tick),
        );
        opacity(
          p,
          h.LinearInt(
            v.mode === 0 ? 0 : 200,
            v.mode === 0 ? 200 : 0,
            0,
            f(s.durations[v.mode]),
            f(e),
          ),
        );
        if (e > s.durations[v.mode]) {
          v.mode = v.mode === 0 ? 1 : 9;
          v.mark = v.tick;
        }
      }
      if (v.mode <= 3)
        for (let t = 0; t < s.tails; t++) {
          const index = s.heads + n * s.tails + t,
            phase = s.particles[index];
          if (phase.mode) continue;
          const tail = instance.particle(index);
          tail.base.set(p.base);
          tail.pos.x = p.pos.x;
          tail.pos.y = p.pos.y;
          tail.scale.set(p.scale);
          opacity(tail, 0);
          phase.mode = 1;
          phase.tick = 0;
          phase.mark = 0;
          break;
        }
      for (let t = 0; t < s.tails; t++) {
        const index = s.heads + n * s.tails + t,
          phase = s.particles[index];
        if (!phase.mode) continue;
        const tail = instance.particle(index);
        tail.pos.x = p.pos.x;
        tail.pos.y = p.pos.y;
        opacity(tail, h.LinearInt(10, 0, 0, 40, f(phase.tick)));
        phase.tick = (phase.tick + 1) | 0;
        if (phase.tick >= 40) opacity(tail, 0);
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
  },
};
export const wc_aoi = ring;
