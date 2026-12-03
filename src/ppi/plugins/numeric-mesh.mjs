// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv } from './common.mjs';
import { identity, scaling } from '../../motion/matrix.mjs';
import { rotate } from './mesh-math.mjs';

function reset(instance, index) {
  const s = instance.state,
    v = s.particles[index],
    p = instance.particle(index),
    q = instance.parameters;
  uv(p, (index & 1) * 0.5, (index >> 1) * 0.5, 0.5, 0.5);
  alpha(p, 0);
  const halfWidth = f(q.width * 0.5),
    halfHeight = f(q.height * 0.5);
  v.shape = [
    [-halfWidth, -halfHeight, 0],
    [halfWidth, -halfHeight, 0],
    [-halfWidth, halfHeight, 0],
    [halfWidth, halfHeight, 0],
  ];
  v.tick = 0;
  v.angle = 0;
  v.size = s.size;
  const m = identity();
  m[12] = s.anchor[0];
  m[13] = s.anchor[1];
  for (let n = 0; n < 4; n++)
    for (let a = 0; a < 3; a++)
      p.vertices[n][['x', 'y', 'z'][a]] = f(
        f(f(f(v.shape[n][1] * m[a + 4]) + f(v.shape[n][0] * m[a])) + f(m[a + 8] * v.shape[n][2])) +
          m[a + 12],
      );
}
export const s_080103 = {
  name: 's-080103-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1], 0];
    s.size = f(r[2] / 100);
    s.alpha = r[3];
    s.rot = [instance.host.Deg2Rad(r[4]), instance.host.Deg2Rad(r[5])];
    s.spin = f(r[6] / 100);
    s.fade = r[7];
    const additive = integer(r[8]) !== 0;
    instance.blendMode = Number(additive);
    const order = additive ? [0, 1, 2, 3] : [2, 0, 3, 1];
    for (let n = 0; n < 4; n++) instance.host.SetZShift(order[n], f(n * (additive ? 0.01 : 0.001)));
    s.particles = Array.from({ length: instance.count }, () => ({}));
    for (let n = 0; n < instance.count; n++) reset(instance, n);
  },
  exec(instance) {
    const s = instance.state,
      step = delta(instance);
    for (let n = 0; n < instance.count; n++) {
      const p = instance.particle(n),
        v = s.particles[n];
      opacity(p, instance.host.LinearInt(0, s.alpha, 0, s.fade, f(v.tick)));
      if (n === 0) v.angle = f(f(s.spin + s.spin) + v.angle);
      else if (n === 1) v.angle = f(s.spin + v.angle);
      else if (n === 2) v.angle = f(v.angle - f(s.spin + s.spin));
      else if (n === 3) v.angle = f(v.angle - s.spin);
      let matrix = scaling(v.size, v.size, 1);
      matrix = rotate(matrix, 'x', s.rot[0]);
      matrix = rotate(matrix, 'y', s.rot[1]);
      matrix = rotate(matrix, 'z', v.angle);
      for (let a = 0; a < 3; a++) matrix[12 + a] = f(matrix[12 + a] + s.anchor[a]);
      for (let k = 0; k < 4; k++) {
        const [x, y, z] = v.shape[k],
          vertex = p.vertices[k];
        vertex.x = f(f(f(f(matrix[8] * z) + f(matrix[0] * x)) + f(matrix[4] * y)) + matrix[12]);
        vertex.y = f(f(f(f(matrix[5] * y) + f(matrix[1] * x)) + f(matrix[9] * z)) + matrix[13]);
        vertex.z = f(f(f(f(x * matrix[2]) + f(y * matrix[6])) + f(z * matrix[10])) + matrix[14]);
      }
      v.tick = (v.tick + step) | 0;
    }
  },
};
