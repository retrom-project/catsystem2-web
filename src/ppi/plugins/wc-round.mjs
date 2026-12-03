// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity } from './common.mjs';
import { identity, rotation, scaling } from '../../motion/matrix.mjs';

// These mesh effects multiply row matrices with a float32 store after each
// product and addition, rather than the paired D3DX matrix helper.
function multiply(left, right) {
  return Array.from({ length: 16 }, (_, i) => {
    const row = (i >> 2) * 4,
      col = i & 3;
    return f(
      f(
        f(f(left[row] * right[col]) + f(left[row + 1] * right[col + 4])) +
          f(left[row + 2] * right[col + 8]),
      ) + f(left[row + 3] * right[col + 12]),
    );
  });
}
function rotate(matrix, axis, angle) {
  return multiply(rotation(axis, f(integer(f(angle * 1000)) / 1000)), matrix);
}
const shapes = {
  y: [
    [-100, 45, -51, 100, 45, -51, -100, 50, -33, 100, 50, -33],
    [-100, 50, -33, 100, 50, -33, -100, 52, 0, 100, 52, 0],
    [-100, 52, 0, 100, 52, 0, -100, 50, 33, 100, 50, 33],
    [-100, 50, 33, 100, 50, 33, -100, 45, 51, 100, 45, 51],
  ],
  z: [
    [-125, 5, 0, -75, -15, 0, -115, 55, 0, -75, 35, 0],
    [-75, -15, 0, -25, -25, 0, -75, 35, 0, -25, 25, 0],
    [-25, -25, 0, 25, -25, 0, -25, 25, 0, 25, 25, 0],
    [25, -25, 0, 75, -15, 0, 25, 25, 0, 75, 35, 0],
    [75, -15, 0, 125, 5, 0, 75, 35, 0, 115, 55, 0],
  ],
};
const uvBands = [0.05, 0.25, 0.5, 0.75, 0.95].map(f);
function reset(instance, index, axis) {
  const s = instance.state,
    v = s.particles[index],
    h = instance.host;
  opacity(instance.particle(index), 0);
  const angle = f(h.frand()),
    radius = f(f(h.frand()) * 100),
    ratio = f(radius / 100);
  v.angle = f(f(angle * f(Math.PI)) + f(angle * f(Math.PI)));
  v.pos = axis === 'y' ? [f(ratio * 100), f(-radius), 0] : [0, f(-radius), f(ratio * 100)];
  const size = f(f(ratio * f(0.3)) + f(0.7));
  v.scale = axis === 'y' ? [size, size, size] : [f(0.6), 1, 1];
  v.rot = axis === 'y' ? [f(-0.1), f(Math.PI), f(1.0707963705062866)] : [f(-Math.PI * 0.5), 0, 0];
  v.spin = f(f(f(f(h.frand()) * f(axis === 'y' ? 0.1 : 0.05)) + f(0.01)) * f(f(ratio * 0.5) + 0.5));
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
  v.durations = [10, 5, 40].map((n) => integer(f(f(f(f(h.frand()) - 0.5) * n) + n)));
  v.alpha ??= 0;
  v.matrix = identity();
  v.tails ??= Array.from({ length: shapes[axis].length }, () => Array(16).fill(0));
  for (let j = 0; j < shapes[axis].length; j++) {
    const p = instance.particle(s.particles.length + index * shapes[axis].length + j),
      old = v.tails[j];
    for (let k = 0; k < 4; k++) {
      const vertex = p.vertices[k];
      vertex.x = old[12];
      vertex.y = old[13];
      vertex.z = old[14];
      vertex.u = axis === 'y' ? f(k % 2 ? 0.8 : 0.2) : f((j + (k % 2)) / 5);
      vertex.v = axis === 'y' ? uvBands[j + (k >> 1)] : k >> 1;
    }
  }
}
function round(axis) {
  return {
    name: 'wc-round-' + axis + '-js',
    apiVersion: 0x20001,
    init(instance) {
      const s = instance.state,
        r = instance.parameters.values;
      s.anchor = [r[0], r[1], 0];
      s.scale = Math.max(f(0.001), f(r[2] / 100));
      s.particles = Array.from(
        { length: Math.floor(instance.count / (shapes[axis].length + 1)) },
        () => ({}),
      );
      instance.blendMode = 1;
      for (let n = 0; n < s.particles.length; n++) reset(instance, n, axis);
    },
    exec(instance) {
      const s = instance.state,
        h = instance.host,
        step = delta(instance),
        maximum = axis === 'y' ? 100 : 200;
      for (let n = 0; n < s.particles.length; n++) {
        const v = s.particles[n],
          elapsed = f(v.tick - v.mark);
        if (v.mode === 0 || v.mode === 1) {
          v.pos[0] = f(v.pos[0] * f(1.001));
          v.pos[1] = f(v.pos[1] * f(1.005));
          v.angle = f(v.angle + v.spin);
          if (!v.mode) v.alpha = integer(h.LinearInt(0, maximum, 0, f(v.durations[0]), elapsed));
          if (elapsed > f(v.durations[v.mode])) {
            v.mode++;
            v.mark = v.tick;
          }
        } else if (v.mode === 2) {
          v.pos[0] = f(v.pos[0] * f(1.005));
          v.pos[1] = f(v.pos[1] * f(1.001));
          v.alpha = integer(h.LinearInt(maximum, 0, 0, f(v.durations[2]), elapsed));
          v.spin = f(v.spin * f(0.98));
          v.angle = f(v.angle + v.spin);
          if (elapsed > f(v.durations[2])) {
            v.mode = 9;
            v.mark = v.tick;
          }
        } else reset(instance, n, axis);
        let global = scaling(s.scale, s.scale, 1);
        global = rotate(global, 'x', 0);
        global = rotate(global, 'y', v.angle);
        global = rotate(global, 'z', 0);
        for (let j = 0; j < 3; j++) global[12 + j] = f(global[12 + j] + s.anchor[j]);
        let matrix = scaling(...v.scale);
        for (let j = 0; j < 3; j++) matrix = rotate(matrix, ['x', 'y', 'z'][j], v.rot[j]);
        for (let j = 0; j < 3; j++) matrix[12 + j] = f(matrix[12 + j] + v.pos[j]);
        v.matrix = matrix;
        for (let j = 0; j < shapes[axis].length; j++) {
          const p = instance.particle(s.particles.length + n * shapes[axis].length + j),
            m = multiply(matrix, global),
            shape = shapes[axis][j];
          v.tails[j] = m;
          opacity(p, v.alpha);
          for (let k = 0; k < 4; k++)
            for (let a = 0; a < 3; a++)
              p.vertices[k][['x', 'y', 'z'][a]] = f(
                f(
                  f(f(shape[k * 3] * m[a]) + f(shape[k * 3 + 1] * m[a + 4])) +
                    f(shape[k * 3 + 2] * m[a + 8]),
                ) + m[a + 12],
              );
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
              f(f(f(normal[1] * normal[1]) + f(normal[0] * normal[0])) + f(normal[2] * normal[2])),
            ),
          );
          if (length > 0) normal = normal.map((x) => f(x / length));
          const color =
            integer(h.LinearInt(255, 60, -1, 1, f(f(normal[1] + normal[0]) - f(normal[2] * 1)))) &
            255;
          for (const vertex of p.vertices)
            vertex.color = ((vertex.color & 0xff000000) | (color * 0x010101)) >>> 0;
        }
        v.tick = f(v.tick + f(step));
      }
    },
  };
}
export const wc_roundy = round('y'),
  wc_roundz = round('z');
