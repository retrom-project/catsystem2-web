// SPDX-License-Identifier: MPL-2.0
import { f, integer } from './common.mjs';
import { rotation } from '../../motion/matrix.mjs';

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
