// SPDX-License-Identifier: MPL-2.0
import { f } from './common.mjs';
import { addPoint, normalize } from './spline.mjs';

function rotated(host, vector, degrees) {
  return [
    f(
      f(host.cos(host.Deg2Rad(degrees)) * vector[0]) -
        f(host.sin(host.Deg2Rad(degrees)) * vector[1]),
    ),
    f(
      f(host.cos(host.Deg2Rad(degrees)) * vector[1]) +
        f(host.sin(host.Deg2Rad(degrees)) * vector[0]),
    ),
  ];
}
// The reviewed kernels share this fixed-heading random walk. Length draws,
// angular spread and early termination remain the caller's recovered policy.
export function randomWalkPath(
  instance,
  node,
  start,
  direction,
  firstLength,
  nextLength,
  { spread, stop, steps = 12 } = {},
) {
  const { host } = instance,
    path = node.path;
  path.count = 0;
  path.total = 0;
  path.duration = 0;
  node.pathLimit = 20;
  const append = (point) => {
    path.tangents.fill(0, path.count * 3, path.count * 3 + 3);
    if (!path.count) path.lengths[0] = 0;
    addPoint(path, point);
  };
  append(start);
  const point = Array.from(start, (value, axis) => f(value + f(direction[axis] * firstLength)));
  append(point);
  node.direction = normalize(
    [0, 0, 0],
    ...point.map((value, axis) => f(value - start[axis])),
    true,
  );
  for (let k = 0; k < steps; k++) {
    const lo = rotated(host, node.direction, -spread),
      hi = rotated(host, node.direction, spread),
      range = lo.map((value, axis) => host.sqrt(host.pow(f(hi[axis] - value), 2))),
      vector = normalize(
        [0, 0, 0],
        ...range.map((value, axis) =>
          f(node.direction[axis] + f(f(host.frand() * value) - f(value * 0.5))),
        ),
        0,
        true,
      ),
      length = nextLength();
    for (let axis = 0; axis < 3; axis++) point[axis] = f(point[axis] + f(length * vector[axis]));
    append(point);
    if (stop?.()) break;
  }
}
