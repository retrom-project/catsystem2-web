// SPDX-License-Identifier: MPL-2.0
import { rotation } from '../motion/matrix.mjs';
import { truncateFloat32 } from './numeric.mjs';
const f = Math.fround;

// The reviewed PPI mesh kernels store every scalar product and addition as
// float32, independently of the paired D3DX helpers used elsewhere.
export function multiplyFloat32(left, right) {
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
export function rotateFloat32(matrix, axis, angle) {
  return multiplyFloat32(rotation(axis, f(truncateFloat32(f(angle * 1000)) / 1000)), matrix);
}
export function transformFloat32(point, matrix) {
  return [0, 1, 2].map((axis) =>
    f(
      f(
        f(f(point[0] * matrix[axis]) + f(point[1] * matrix[axis + 4])) +
          f(point[2] * matrix[axis + 8]),
      ) + matrix[axis + 12],
    ),
  );
}
