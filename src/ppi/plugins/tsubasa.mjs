// SPDX-License-Identifier: MPL-2.0
import { f, delta, opacity, anchorOffset } from './common.mjs';

export const tsubasa = {
  name: 'tsubasa-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.scale = f(r[1] / 100);
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    if (instance.count >= 1) {
      const p = instance.particle(0);
      p.base.x = instance.parameters.width;
      p.base.y = f(instance.parameters.height * 0.5);
      p.scale.set([s.scale, s.scale, 1]);
      opacity(p, 255);
      s.particles[0].pos = [600, 460, 0];
    }
    if (instance.count >= 2) {
      const p = instance.particle(1);
      p.base.x = 0;
      p.base.y = f(instance.parameters.height * 0.5);
      p.vertices[0].u = 1;
      p.vertices[0].v = 0;
      p.vertices[1].u = 0;
      p.vertices[1].v = 0;
      p.vertices[2].u = 1;
      p.vertices[2].v = 1;
      p.vertices[3].u = 0;
      p.vertices[3].v = 1;
      p.scale.set([s.scale, s.scale, 1]);
      opacity(p, 255);
      s.particles[1].pos = [710, 460, 0];
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    for (let i = 0; i < Math.min(2, instance.count); i++) {
      const p = instance.particle(i),
        v = s.particles[i],
        sign = i === 0 ? 1 : -1,
        e = (v.tick - v.mark) | 0;
      if (v.mode === 0) {
        p.pos.set(v.pos);
        p.rot.z = f(h.LinearInt(0, f(10 * sign), 0, 12, f(e)) / 100);
        if (e > 12) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        p.pos.set(v.pos);
        p.rot.z = f(h.LinearInt(f(10 * sign), f(-10 * sign), 0, 15, f(e)) / 100);
        if (e > 15) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        p.pos.set(v.pos);
        p.rot.z = f(h.LinearInt(f(-10 * sign), f(10 * sign), 0, 25, f(e)) / 100);
        if (e > 25) {
          v.mode = 1;
          v.mark = v.tick;
        }
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
  },
};
