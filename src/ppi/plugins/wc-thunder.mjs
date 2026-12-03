// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, anchorOffset } from './common.mjs';
function crtRand(shared) {
  shared.crt = (Math.imul(shared.crt ?? 1, 214013) + 2531011) >>> 0;
  return (shared.crt >>> 16) & 0x7fff;
}
export const wc_thunder = {
  name: 'wc-thunder-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      divisor = integer(r[0]) >>> 0;
    s.heads = divisor ? Math.floor(instance.count / divisor) : instance.count;
    s.tails = divisor ? divisor - 1 : 0;
    s.anchor = [r[1], r[2]];
    s.size = Math.max(f(0.001), f(r[3] / 100));
    s.durations = [integer(r[5]), integer(r[6])];
    s.active = 0;
    s.counter = 0;
    s.finished = 0;
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let n = 0; n < s.heads; n++) {
      const p = instance.particle(n),
        tile = crtRand(instance.module.shared) % 4;
      p.base.x = f(instance.parameters.width * 0.5);
      p.base.y = f(instance.parameters.height * 0.5);
      for (const [j, vertex] of p.vertices.entries()) {
        vertex.u = f(tile * 0.25 + (j % 2) * 0.25);
        vertex.v = j < 2 ? 0 : 1;
      }
      p.pos.set([...s.anchor, 0]);
      p.scale.set([
        f(f(f(f(instance.host.frand()) * 0.5) * s.size) + s.size * 0.7),
        f(s.size * 3),
        1,
      ]);
      alpha(p, 0);
      for (let t = 0; t < s.tails; t++) {
        const tail = instance.particle(s.heads + n * s.tails + t);
        tail.base.x = p.base.x;
        tail.base.y = p.base.y;
        for (let j = 0; j < 4; j++) {
          tail.vertices[j].u = p.vertices[j].u;
          tail.vertices[j].v = p.vertices[j].v;
        }
        tail.pos.set([...s.anchor, f(t + 1)]);
        alpha(tail, 0);
      }
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    s.counter = (s.counter + 1) | 0;
    if ((s.counter & 1) === 0) s.active++;
    s.active = Math.min(s.active, s.heads);
    for (let n = 0; n < s.active; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        e = (v.tick - v.mark) | 0;
      p.pos.x = s.anchor[0];
      p.pos.y = s.anchor[1];
      if (v.mode === 0 || v.mode === 1) {
        opacity(
          p,
          h.LinearInt(
            v.mode === 0 ? 0 : 255,
            v.mode === 0 ? 255 : 0,
            0,
            f(s.durations[v.mode]),
            f(e),
          ),
        );
        if (e > s.durations[v.mode]) {
          if (v.mode === 1) s.finished++;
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
        opacity(tail, h.LinearInt(f(s.tails), 0, 0, f(s.tails), f(phase.tick)));
        phase.tick = (phase.tick + 1) | 0;
        if (phase.tick >>> 0 >= s.tails) {
          opacity(tail, 0);
          phase.mode = 0;
        }
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
    if (s.finished >= s.heads) h.Exit();
  },
};
