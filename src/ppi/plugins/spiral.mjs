// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta } from './common.mjs';
import { clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups, trailOpacity } from './trail.mjs';

function reset(instance, group) {
  const { parameters, host, state } = instance,
    values = parameters.values;
  const head = instance.particle(group.head),
    node = state.particles[group.head];
  head.base.x = f(parameters.width * 0.5);
  head.base.y = f(parameters.height * 0.5);
  trailOpacity(head, 0);
  const scale = f(f(host.frand() * f(0.05)) + f(0.1));
  head.scale.set([scale, scale, 1]);
  clearSpline(node.path);
  node.pathLimit = 20;
  let degrees = f(host.frand() * 360);
  for (let k = 0; k < 5; k++) {
    const radians = f(integer(f(host.Deg2Rad(degrees) * 1000)) / 1000);
    const x = f(f(host.sin(radians) * f(values[3] - f(f(values[3] / 5) * k))) + values[1]);
    const y = f(f(host.cos(radians) * f(values[4] - f(f(values[4] / 5) * k))) + values[2]);
    addPoint(node.path, [x, y, 0]);
    degrees = f(values[5] + degrees);
    if (!k) head.pos.set([x, y, 0]);
  }
  prepareSpline(node.path, values[6], values[7]);
  node.tick = 0;
  node.phase = 0;
  node.previous = Array.from(head.pos);
  for (const n of group.tails) {
    const tail = instance.particle(n),
      tailState = state.particles[n];
    tailState.tick = 0;
    tailState.phase = 0;
    tail.pos.set(head.pos);
    trailOpacity(tail, 0);
    tail.base.x = head.base.x;
    tail.base.y = head.base.y;
  }
}

export const spiral = {
  name: 'spiral-js',
  apiVersion: 0x20001,
  init(instance) {
    trailGroups(instance, integer(instance.parameters.values[0]) >>> 0);
    instance.module.shared.active ??= 1;
    for (const group of instance.state.groups) reset(instance, group);
  },
  exec(instance) {
    const { state, host, parameters } = instance,
      values = parameters.values,
      shared = instance.module.shared;
    if (!(host.rand() & 1)) shared.active++;
    shared.active = Math.min(shared.active, state.groups.length);
    const step = delta(instance),
      once = Math.min(integer(values[8]), 1);
    for (const group of state.groups.slice(0, shared.active)) {
      const head = instance.particle(group.head),
        node = state.particles[group.head];
      if (node.phase === 0) {
        trailOpacity(head, host.LinearInt(0, 255, 0, f(values[6] * 0.5), f(node.tick)));
        head.pos.set(sampleSpline(node.path, f(node.tick)));
        if (node.tick >= f(values[6] * 0.5)) node.phase = 1;
      } else if (node.phase === 1) {
        trailOpacity(head, 255);
        head.pos.set(sampleSpline(node.path, f(node.tick)));
        if (node.tick >= f(values[6] * f(0.7))) node.phase = 2;
      } else if (node.phase === 2) {
        trailOpacity(head, host.LinearInt(255, 0, f(values[6] * f(0.7)), values[6], f(node.tick)));
        head.pos.set(sampleSpline(node.path, f(node.tick)));
        if (node.tick >= values[6]) {
          node.phase = 3;
          trailOpacity(head, 0);
        }
      } else if (!once) reset(instance, group);

      for (const n of group.tails) {
        const tailState = state.particles[n];
        if (tailState.phase === 3) break;
        if (tailState.phase) continue;
        const tail = instance.particle(n),
          previous = node.previous;
        const direction = Array.from(head.pos, (value, axis) => f(value - previous[axis]));
        const length = host.sqrt(
          f(
            f(f(direction[0] * direction[0]) + f(direction[1] * direction[1])) +
              f(direction[2] * direction[2]),
          ),
        );
        if (length === 0) {
          tail.pos.set(head.pos);
          tail.base.set(head.base);
          tail.scale.set(head.scale);
        } else {
          const unit = [...direction];
          host.VecNormalize(unit);
          const dot = f(f(f(unit[0] * 0) + unit[1]) + f(unit[2] * 0));
          let rotation = host.acos(dot);
          const side = f(f(f(direction[1] * 0) + direction[0]) + f(direction[2] * 0));
          if (side > 0) rotation = f(-rotation);
          tail.rot.z = rotation;
          const distance = host.VecGetDistance(Array.from(head.pos), previous);
          tail.pos.set(Array.from(head.pos, (value, axis) => f(f(value + previous[axis]) * 0.5)));
          tail.base.set(head.base);
          tail.scale.set(head.scale);
          tail.scale.y = f(f(distance * f(0.7)) * tail.scale.y);
        }
        tailState.phase = 1;
        break;
      }
      for (const n of group.tails) {
        const tailState = state.particles[n];
        if (!tailState.phase) continue;
        const tail = instance.particle(n);
        tail.scale.x = f(tail.scale.x * f(0.99));
        tail.scale.y = f(tail.scale.y * f(0.99));
        trailOpacity(
          tail,
          host.LinearInt(
            head.vertices[0].color >>> 24,
            0,
            0,
            f(group.tails.length),
            f(tailState.tick),
          ),
        );
        tailState.tick = (tailState.tick + step) | 0;
        if (tailState.tick >= group.tails.length) {
          tailState.tick = 0;
          tailState.phase = 0;
          trailOpacity(tail, 0);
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
