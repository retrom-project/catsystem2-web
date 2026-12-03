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

export function emitTrailSegment(instance, group, n) {
  const { state, host } = instance,
    node = state.particles[group.head],
    head = instance.particle(group.head),
    tail = instance.particle(n),
    direction = Array.from(head.pos, (value, axis) => f(value - node.previous[axis])),
    length = host.sqrt(
      f(
        f(f(direction[0] * direction[0]) + f(direction[1] * direction[1])) +
          f(direction[2] * direction[2]),
      ),
    );
  tail.base.set(head.base);
  tail.scale.set(head.scale);
  if (length === 0) tail.pos.set(head.pos);
  else {
    const unit = [...direction];
    host.VecNormalize(unit);
    let angle = host.acos(f(f(f(unit[0] * 0) + unit[1]) + f(unit[2] * 0)));
    if (f(f(f(direction[1] * 0) + direction[0]) + f(direction[2] * 0)) > 0) angle = f(-angle);
    tail.rot.z = angle;
    const distance = host.VecGetDistance(Array.from(head.pos), node.previous);
    tail.pos.set(Array.from(head.pos, (value, axis) => f(f(node.previous[axis] + value) * 0.5)));
    tail.scale.y = f(f(distance * f(0.7)) * tail.scale.y);
  }
  state.particles[n].phase = 1;
}
