// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity } from './common.mjs';
import { scaling } from '../../motion/matrix.mjs';
import { rotate, normalize } from './mesh-math.mjs';

const faces = [
  [-100, -100, 100, 100, -100, 100, -100, 100, 100, 100, 100, 100],
  [-100, -100, -100, -100, -100, 100, -100, 100, -100, -100, 100, 100],
  [100, -100, -100, -100, -100, -100, 100, 100, -100, -100, 100, -100],
  [100, -100, 100, 100, -100, -100, 100, 100, 100, 100, 100, -100],
  [-100, -100, -100, 100, -100, -100, -100, -100, 100, 100, -100, 100],
  [-100, 100, 100, 100, 100, 100, -100, 100, -100, 100, 100, -100],
];
export const o_150101 = {
  name: 'o-150101-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.groups = Array.from({ length: 3 }, (_, n) => {
      const j = n * 7,
        start = [r[j], r[j + 1], 0],
        end = [r[j + 2], r[j + 3], 0];
      return {
        start,
        end,
        pos: [...start],
        size: f(r[j + 4] / 1000),
        rot: [f(0.62831855), f(1.5707964), 0],
        spin: f(r[j + 5] / 100),
        duration: integer(r[j + 6]),
        elapsed: 0,
      };
    });
    for (const [n, z] of [0.07, 0.03, 0.02, 0.04, 0.05, 0.06].entries())
      instance.host.SetZShift(n, f(z));
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let n = 0; n < instance.count; n++) {
      const p = instance.particle(n),
        shape = faces[n % 6];
      alpha(p, 0);
      for (let k = 0; k < 4; k++)
        for (let a = 0; a < 3; a++) p.vertices[k][['x', 'y', 'z'][a]] = shape[k * 3 + a];
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    for (let n = 0; n < 3; n++) {
      const g = s.groups[n],
        factor = f(h.sin(h.LinearInt(f(1.5707964), 0, 0, f(g.duration), g.elapsed))),
        dir = normalize(g.end.map((x, a) => f(x - g.start[a])));
      for (let a = 0; a < 2; a++) g.pos[a] = f(f(f(dir[a] * 12) * factor) + g.pos[a]);
      g.rot[1] = f(f(g.spin + g.spin) + g.rot[1]);
      g.rot[2] = f(g.rot[2] + g.spin);
      let m = scaling(g.size, g.size, g.size);
      for (let a = 0; a < 3; a++) m = rotate(m, ['x', 'y', 'z'][a], g.rot[a]);
      for (let a = 0; a < 3; a++) m[12 + a] = f(m[12 + a] + g.pos[a]);
      for (let j = 0; j < 6 && n * 6 + j < instance.count; j++) {
        const p = instance.particle(n * 6 + j),
          v = s.particles[n * 6 + j],
          elapsed = f((v.tick - v.mark) | 0),
          shape = faces[j];
        if (v.mode === 0) {
          opacity(p, h.LinearInt(0, 255, 0, 5, f(v.tick)));
          if (v.tick > 5) {
            v.mode = 1;
            v.mark = v.tick;
          }
        } else if (v.mode === 1) {
          opacity(p, 255);
          if (elapsed > f(g.duration)) {
            v.mode = 2;
            v.mark = v.tick;
          }
        } else if (v.mode === 2) {
          opacity(p, 255);
          if (elapsed > 10) {
            v.mode = 3;
            v.mark = v.tick;
          }
        } else if (v.mode === 3) {
          opacity(p, h.LinearInt(255, 10, 0, 10, elapsed));
          if (elapsed > 10) {
            v.mode = 4;
            v.mark = v.tick;
          }
        }
        for (let k = 0; k < 4; k++) {
          const x = shape[k * 3],
            y = shape[k * 3 + 1],
            z = shape[k * 3 + 2],
            out = p.vertices[k];
          out.x = f(f(f(f(m[4] * y) + f(x * m[0])) + f(m[8] * z)) + m[12]);
          out.y = f(f(f(f(m[5] * y) + f(m[1] * x)) + f(m[9] * z)) + m[13]);
          out.z = f(f(f(f(x * m[2]) + f(y * m[6])) + f(z * m[10])) + m[14]);
        }
        const a = p.vertices[0],
          b = p.vertices[1],
          c = p.vertices[2],
          u = [f(b.x - a.x), f(b.y - a.y), f(b.z - a.z)],
          w = [f(c.x - a.x), f(c.y - a.y), f(c.z - a.z)];
        const normal = normalize([
          f(f(w[2] * u[1]) - f(w[1] * u[2])),
          f(f(u[2] * w[0]) - f(w[2] * u[0])),
          f(f(u[0] * w[1]) - f(w[0] * u[1])),
        ]);
        const color =
          integer(h.LinearInt(255, 60, -1, 1, f(f(normal[1] + normal[0]) - normal[2]))) & 255;
        for (const vertex of p.vertices)
          vertex.color = ((vertex.color & 0xff000000) | (color * 0x010101)) >>> 0;
        const view = normalize([f(640 - g.pos[0]), f(360 - g.pos[1]), f(970 - g.pos[2])]);
        if (f(f(f(view[1] * normal[1]) + f(view[0] * normal[0])) + f(view[2] * normal[2])) <= 0)
          opacity(p, 0);
        v.tick = (v.tick + step) | 0;
      }
      g.elapsed = f(g.elapsed + f(step));
    }
  },
};
