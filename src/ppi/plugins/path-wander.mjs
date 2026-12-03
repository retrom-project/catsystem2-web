// SPDX-License-Identifier: MPL-2.0
import { f } from './common.mjs';
import { addPoint } from './spline.mjs';
import { normalize } from './mesh-math.mjs';

export function appendWander(host, path, previous, direction, distance, degrees) {
  const negative = host.Deg2Rad(-degrees),
    positive = host.Deg2Rad(degrees),
    minus = [
      f(f(host.cos(negative) * direction[0]) - f(host.sin(negative) * direction[1])),
      f(f(host.sin(negative) * direction[0]) + f(host.cos(negative) * direction[1])),
    ],
    plus = [
      f(f(host.cos(positive) * direction[0]) - f(host.sin(positive) * direction[1])),
      f(f(host.sin(positive) * direction[0]) + f(host.cos(positive) * direction[1])),
    ];
  for (let k = 0; k < 4; k++) {
    const widthX = host.sqrt(host.pow(f(plus[0] - minus[0]), 2)),
      widthY = host.sqrt(host.pow(f(plus[1] - minus[1]), 2));
    const next = normalize([
        f(direction[0] + f(f(host.frand() * widthX) - f(widthX * 0.5))),
        f(f(f(host.frand() * widthY) - f(widthY * 0.5)) + direction[1]),
        0,
      ]),
      speed = f(f(host.frand() * distance) + distance);
    previous = next.map((x, a) => f(f(speed * x) + previous[a]));
    addPoint(path, previous);
    if (host.rand() % 15 === 0) break;
  }
}
