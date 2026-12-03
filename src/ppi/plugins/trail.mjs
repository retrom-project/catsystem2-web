// SPDX-License-Identifier: MPL-2.0
import { spline } from './spline.mjs';
import { f, integer } from './common.mjs';

export function rotateTrailDirection(host, direction, degrees) {
  return [
    f(
      f(host.cos(host.Deg2Rad(degrees)) * direction[0]) -
        f(host.sin(host.Deg2Rad(degrees)) * direction[1]),
    ),
    f(
      f(host.cos(host.Deg2Rad(degrees)) * direction[1]) +
        f(host.sin(host.Deg2Rad(degrees)) * direction[0]),
    ),
  ];
}

export function trailGroups(instance, size) {
  const heads = size ? Math.floor(instance.count / size) : instance.count;
  instance.state.particles = Array.from({ length: instance.count }, () => ({
    tick: 0,
    mark: 0,
    phase: 0,
    path: spline(),
    pathLimit: 0,
    previous: [0, 0, 0],
    spin: 0,
  }));
  let cursor = heads;
  instance.state.groups = Array.from({ length: heads }, (_, head) => ({
    head,
    tails: Array.from({ length: size ? size - 1 : 0 }, () => cursor++),
  }));
}
export function trailOpacity(particle, value) {
  for (const vertex of particle.vertices)
    vertex.color = ((vertex.color & 0xffffff) | ((integer(value) & 255) << 24)) >>> 0;
}
