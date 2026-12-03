// SPDX-License-Identifier: MPL-2.0
import { spline, clearSpline, addPoint, prepareSpline, normalize } from './spline.mjs';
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

export function directedTrailPath(instance, node, origin, config, shorten = false) {
  const host = instance.host;
  if (shorten) node.path.count = node.path.total = node.path.duration = 0;
  else clearSpline(node.path);
  node.pathLimit = 20;
  addPoint(node.path, origin);
  const x = f(f(host.frand() * config[7]) - config[6]),
    randomY = f(host.frand() * config[9]),
    y =
      config[8] === 1
        ? f(-f(randomY + f(0.05)))
        : config[8] === 2
          ? f(randomY - f(config[9] * 0.5))
          : f(randomY + f(0.05)),
    direction = [x, y, 0];
  normalize(direction, ...direction, true);
  let length = f(f(host.frand() * config[1]) + config[1]),
    point = direction.map((value, axis) => f(origin[axis] + f(length * value)));
  addPoint(node.path, point);
  node.direction = point.map((value, axis) => f(value - origin[axis]));
  normalize(node.direction, ...node.direction, true);
  for (let k = 0; k < 4; k++) {
    const minus = rotateTrailDirection(host, node.direction, -50),
      plus = rotateTrailDirection(host, node.direction, 50),
      rangeX = host.sqrt(host.pow(f(plus[0] - minus[0]), 2)),
      nextX = f(f(f(host.frand() * rangeX) - f(rangeX * 0.5)) + node.direction[0]),
      rangeY = host.sqrt(host.pow(f(plus[1] - minus[1]), 2)),
      nextY = f(f(f(host.frand() * rangeY) - f(rangeY * 0.5)) + node.direction[1]);
    normalize(direction, nextX, nextY, 0, true);
    length = f(f(host.frand() * config[1]) + config[1]);
    point = direction.map((value, axis) => f(f(length * value) + point[axis]));
    addPoint(node.path, point);
    if (shorten && !(host.rand() % 15)) break;
  }
  prepareSpline(node.path, f((config[2] + config[3] + config[4]) | 0), config[5]);
}
