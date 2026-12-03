// SPDX-License-Identifier: MPL-2.0
import { f, integer } from './common.mjs';
import { identity, rotation } from '../../motion/matrix.mjs';

// These mesh effects multiply row matrices with a float32 store after each
// product and addition, rather than the paired D3DX matrix helper.
export function multiply(left, right) {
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
export function rotate(matrix, axis, angle) {
  return multiply(rotation(axis, f(integer(f(angle * 1000)) / 1000)), matrix);
}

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
