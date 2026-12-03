// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity } from './common.mjs';
import { identity, scaling } from '../../motion/matrix.mjs';
import { multiply, rotate } from './mesh-math.mjs';
// The original per-face mask keeps an asymmetric seam in the middle-right cell.
const grid = Array.from({ length: 25 }, (_, n) =>
  Array.from({ length: 4 }, (_, k) => {
    const x = (n % 5) + (k % 2),
      y = Math.floor(n / 5) + (k >> 1),
      edge = x === 0 || x === 5 || y === 0 || y === 5,
      corner = (x === 1 || x === 4) && (y === 1 || y === 4),
      center = x >= 2 && x <= 3 && y >= 2 && y <= 3;
    return {
      point: [x * 100 - 250, y * 100 - 250, -25 * Math.max(0, Math.abs(x - 2.5) - 0.5)],
      uv: [f(x / 5), f(y / 5)],
      alpha:
        n === 13 && k === 1
          ? 255
          : n === 13 && k === 2
            ? 128
            : edge
              ? 0
              : corner
                ? 32
                : center
                  ? 255
                  : 128,
    };
  }),
);
function shift(h, start, time) {
  time = Math.max(1, time);
  if (f(time >>> 0) >= 65) return 0;
  const a = h.Deg2Rad(90),
    b = h.Deg2Rad(0),
    angle = h.LinearInt(a, b, 0, 65, time);
  return f(f(f(h.cos(angle) - h.cos(a)) * f(0 - start)) + start);
}
export const protect = {
  name: 'protect-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1], 0];
    s.size = Math.max(f(0.001), f(r[2] / 100));
    s.shift = [f(r[3] / 10000), f(r[4] / 10000)];
    if (integer(r[5])) instance.blendMode = 1;
    s.particles = Array.from({ length: Math.floor(instance.count / 26) }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      alpha: 0,
      uv: Array.from({ length: 25 }, (_, n) => [...grid[n][0].uv]),
    }));
    for (let n = 0; n < s.particles.length; n++) {
      opacity(instance.particle(n), 0);
      for (let j = 0; j < 25; j++) {
        const p = instance.particle(s.particles.length + n * 25 + j);
        for (let k = 0; k < 4; k++) {
          const v = p.vertices[k],
            cell = grid[j][k];
          v.x = 0;
          v.y = 0;
          v.z = 0;
          v.u = cell.uv[0];
          v.v = cell.uv[1];
          v.color = ((cell.alpha << 24) | 0xffffff) >>> 0;
        }
      }
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = f(delta(instance));
    h.SetSamplerState(1, 1);
    h.SetSamplerState(2, 1);
    let global = scaling(s.size, s.size, 1);
    for (const axis of ['x', 'y', 'z']) global = rotate(global, axis, 0);
    for (let a = 0; a < 3; a++) global[12 + a] = f(global[12 + a] + s.anchor[a]);
    let local = identity();
    for (const axis of ['x', 'y', 'z']) local = rotate(local, axis, 0);
    local[13] = f(local[13] + -0);
    const m = multiply(local, global);
    for (let n = 0; n < s.particles.length; n++) {
      const g = s.particles[n],
        elapsed = f(g.tick - g.mark);
      if (g.mode === 0) {
        g.alpha = integer(h.LinearInt(0, 255, 0, 60, elapsed));
        if (elapsed > 60) {
          g.mode = 1;
          g.mark = g.tick;
        }
      } else if (g.mode === 1) {
        if (elapsed > 5) {
          g.mode = 2;
          g.mark = g.tick;
          instance.blendMode = 1;
        }
      } else if (g.mode === 2) {
        instance.blendMode = 1;
        g.alpha = integer(h.LinearInt(255, 0, 0, 60, elapsed));
        if (elapsed > 60) {
          g.mode = 9;
          g.mark = g.tick;
        }
      }
      for (let j = 0; j < 25; j++) {
        const p = instance.particle(s.particles.length + n * 25 + j),
          texture = g.uv[j];
        for (let k = 0; k < 4; k++) {
          const [x, y, z] = grid[j][k].point,
            v = p.vertices[k];
          v.x = f(f(f(f(m[0] * x) + f(m[4] * y)) + f(m[8] * z)) + m[12]);
          v.y = f(f(f(f(m[5] * y) + f(m[1] * x)) + f(m[9] * z)) + m[13]);
          v.z = f(f(f(f(m[6] * y) + f(m[2] * x)) + f(m[10] * z)) + m[14]);
        }
        const a = p.vertices[0],
          b = p.vertices[1],
          c = p.vertices[2],
          u = [f(b.x - a.x), f(b.y - a.y), f(b.z - a.z)],
          w = [f(c.x - a.x), f(c.y - a.y), f(c.z - a.z)];
        let normal = [
          f(f(w[2] * u[1]) - f(w[1] * u[2])),
          f(f(w[0] * u[2]) - f(w[2] * u[0])),
          f(f(w[1] * u[0]) - f(w[0] * u[1])),
        ];
        const length = f(
          Math.sqrt(
            f(f(f(normal[0] * normal[0]) + f(normal[1] * normal[1])) + f(normal[2] * normal[2])),
          ),
        );
        if (length > 0) normal = normal.map((x) => f(x / length));
        const color =
          integer(h.LinearInt(255, 60, -1, 1, f(f(normal[1] + normal[0]) - f(normal[2] * 1)))) &
          255;
        texture[0] = f(texture[0] + shift(h, s.shift[0], g.tick));
        texture[1] = f(texture[1] + shift(h, s.shift[1], g.tick));
        for (let k = 0; k < 4; k++) {
          const v = p.vertices[k],
            alpha = integer(f(f(f(g.alpha) / 255) * grid[j][k].alpha)) & 255;
          v.color = ((alpha << 24) | (color * 0x010101)) >>> 0;
          v.u = k % 2 ? f(texture[0] + f(0.2)) : texture[0];
          v.v = k >> 1 ? f(texture[1] + f(0.2)) : texture[1];
        }
      }
      g.tick = f(g.tick + step);
    }
  },
};
