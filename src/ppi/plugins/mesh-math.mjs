// SPDX-License-Identifier: MPL-2.0
import { f } from './common.mjs';
import { identity } from '../../motion/matrix.mjs';

import { multiplyFloat32 as multiply, rotateFloat32 as rotate } from '../matrix.mjs';
export { multiply, rotate };

export function normalize(v) {
  const length = f(Math.sqrt(f(f(f(v[1] * v[1]) + f(v[0] * v[0])) + f(v[2] * v[2]))));
  return length > 0 ? v.map((x) => f(x / length)) : v;
}
export function turnZ(v, angle) {
  const m = rotate(identity(), 'z', angle),
    [x, y, z] = v;
  return [
    f(f(f(f(m[8] * z) + f(m[0] * x)) + f(m[4] * y)) + m[12]),
    f(f(f(f(m[5] * y) + f(m[1] * x)) + f(m[9] * z)) + m[13]),
    f(f(f(f(x * m[2]) + f(y * m[6])) + f(z * m[10])) + m[14]),
  ];
}
