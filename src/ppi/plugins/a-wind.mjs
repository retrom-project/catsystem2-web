// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta } from './common.mjs';
import { multiplyX87Integer } from '../x87.mjs';
import {
  spline,
  clearSpline,
  addPoint,
  prepareSpline,
  sampleSpline,
  normalize,
} from './spline.mjs';
import { trailGroups, trailOpacity, rotateTrailDirection } from './trail.mjs';

function reset(instance, group) {
  const { parameters, state, host } = instance,
    config = state.config,
    node = state.particles[group.head],
    head = instance.particle(group.head);
  head.base.x = f(parameters.width * 0.5);
  head.base.y = f(parameters.height * 0.5);
  const scale = f(f(host.frand() * config[0]) + config[0]);
  head.scale.set([scale, scale, 1]);
  for (const vertex of head.vertices) vertex.color = 0xff0000;
  const origin = Array.from(sampleSpline(state.line, f(host.frand() * 100)));
  head.pos.set(origin);
  head.rot.z = f(host.frand() * f(Math.PI));
  node.tick = integer(multiplyX87Integer((config[2] + config[3]) | 0, host.frand()));
  node.phase = 0;
  node.previous = [...origin];
  clearSpline(node.path);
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
  }
  prepareSpline(node.path, f((config[2] + config[3] + config[4]) | 0), config[5]);
  head.pos.set(sampleSpline(node.path, f(node.tick)));
  for (const n of group.tails) {
    const tail = instance.particle(n),
      tailNode = state.particles[n];
    tailNode.tick = 0;
    tailNode.phase = 0;
    tail.pos.set(head.pos);
    for (const vertex of tail.vertices) vertex.color = 0xff1e1e;
  }
}
function emit(instance, group, n) {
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
export const a_wind = {
  name: 'a-wind-js',
  apiVersion: 0x20001,
  init(instance) {
    const values = instance.parameters.values,
      state = instance.state;
    trailGroups(instance, integer(values[0]) >>> 0);
    state.config = [
      f(values[5] / 100),
      values[6],
      integer(values[7]),
      integer(values[8]),
      integer(values[9]),
      values[10],
      f(values[11] / 100),
      f(values[12] / 100),
      integer(values[13]),
      f(values[14] / 100),
    ];
    state.line = spline();
    addPoint(state.line, [values[1], values[2], 0]);
    addPoint(state.line, [values[3], values[4], 0]);
    prepareSpline(state.line, 100, 1);
    state.active = 1;
    instance.blendMode = 1;
    for (const node of state.particles) {
      node.direction = [0, 0, 0];
      node.emission = 0;
    }
    for (const group of state.groups) reset(instance, group);
  },
  exec(instance) {
    const { host, state } = instance,
      step = delta(instance);
    if (!(host.rand() % 10)) state.active++;
    state.active = Math.min(state.active, state.groups.length);
    for (const group of state.groups.slice(0, state.active)) {
      const node = state.particles[group.head],
        head = instance.particle(group.head);
      if (node.phase === 0) {
        head.pos.set(sampleSpline(node.path, f(node.tick)));
        if (!node.emission && !(host.rand() % 40)) node.emission = 1;
        if (node.tick > node.path.duration) {
          node.phase = 1;
          node.mark = node.tick;
        }
      } else if (node.tick > f(node.path.duration + 60)) reset(instance, group);
      if (node.emission === 1) {
        const n = group.tails.find((n) => !state.particles[n].phase);
        if (n !== undefined) {
          if (n === group.tails.at(-1)) node.emission = 2;
          emit(instance, group, n);
        }
      }
      for (const [index, n] of group.tails.entries()) {
        const tailNode = state.particles[n];
        if (!tailNode.phase) continue;
        const tail = instance.particle(n);
        trailOpacity(tail, host.LinearInt(255, 0, 30, 60, f(tailNode.tick)));
        tailNode.tick = (tailNode.tick + step) | 0;
        if (tailNode.tick >= 60) {
          tailNode.tick = 0;
          tailNode.phase = 0;
          trailOpacity(tail, 0);
          if (!index) node.emission = 0;
        }
      }
      node.previous = Array.from(head.pos);
      node.tick = (node.tick + step) | 0;
    }
  },
  stop() {},
  destruct(instance) {
    instance.state = {};
  },
};
