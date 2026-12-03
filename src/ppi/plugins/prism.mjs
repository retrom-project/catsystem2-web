// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta } from './common.mjs';
import { normalize } from './spline.mjs';
import { trailGroups, trailOpacity } from './trail.mjs';

function reset(instance, group, initial = false) {
  const { host, parameters, state } = instance,
    values = parameters.values,
    head = instance.particle(group.head),
    node = state.particles[group.head];
  head.base.x = f(parameters.width * 0.5);
  head.base.y = f(parameters.height * 0.5);
  const size = f(f(host.frand() * f(0.1)) + f(0.1));
  head.scale.set([size, size, 1]);
  node.tick = 0;
  node.phase = 0;
  node.start = [
    f(((host.rand() % 1400) - 100) >>> 0),
    -100,
    integer(values[3]) ? f(host.rand() % 900) : 0,
  ];
  node.end = [node.start[0], f(f(host.frand() * 300) + 620), 0];
  head.pos.set(node.start);
  head.rot.z = f(host.frand() * f(Math.PI));
  if (initial) {
    if (integer(values[2])) node.tick = integer(f(host.frand() * values[1]));
  } else {
    node.previous = Array.from(head.pos);
    node.direction = node.end.map((value, axis) => f(value - node.start[axis]));
    normalize(node.direction, ...node.direction, true);
  }
  for (const n of group.tails) {
    const tail = instance.particle(n),
      tailNode = state.particles[n];
    tailNode.tick = 0;
    tailNode.phase = 0;
    tail.pos.set(head.pos);
    for (let k = 0; k < 4; k++) {
      tail.vertices[k].color = head.vertices[k].color;
      tail.vertices[k].u = head.vertices[k].u;
      tail.vertices[k].v = head.vertices[k].v;
    }
    tail.base.x = head.base.x;
    tail.base.y = head.base.y;
  }
}
export const prism = {
  name: 'prism-js',
  apiVersion: 0x20001,
  init(instance) {
    trailGroups(instance, integer(instance.parameters.values[0]) >>> 0);
    instance.blendMode = 1;
    for (const node of instance.state.particles) {
      node.start = [0, 0, 0];
      node.end = [0, 0, 0];
      node.direction = [0, 0, 0];
    }
    for (const group of instance.state.groups) reset(instance, group, true);
    instance.state.active = integer(instance.parameters.values[2])
      ? instance.state.groups.length
      : 0;
  },
  exec(instance) {
    const { state, host, parameters } = instance,
      values = parameters.values,
      step = delta(instance),
      rate = Math.max(integer(values[4]), 1),
      groups = state.groups.slice(0, state.active);
    if (rate === 1) {
      for (const group of groups)
        if (state.particles[group.head].phase === 2) reset(instance, group);
    } else if (!(host.rand() % rate)) {
      const group = groups.find((group) => state.particles[group.head].phase === 2);
      if (group) reset(instance, group);
    }
    state.active = Math.min(state.active, state.groups.length);
    for (const group of groups) {
      const head = instance.particle(group.head),
        node = state.particles[group.head];
      if (node.phase < 2) {
        for (let axis = 0; axis < 3; axis++)
          head.pos[axis] = host.LinearInt(
            node.start[axis],
            node.end[axis],
            0,
            values[1],
            f(node.tick),
          );
        if (node.phase === 0) {
          const opacity = (host.rand() % 135) + 120;
          trailOpacity(head, opacity);
          if (node.tick > host.round(f(values[1] * f(0.9)))) {
            node.phase = 1;
            node.mark = opacity;
          }
        } else {
          trailOpacity(
            head,
            host.LinearInt(f(node.mark), 0, f(values[1] * f(0.9)), values[1], f(node.tick)),
          );
          if (node.tick > values[1]) {
            node.phase = 2;
            node.mark = node.tick;
            trailOpacity(head, 0);
          }
        }
      }
      const emitted = group.tails.find((n) => !state.particles[n].phase);
      if (emitted !== undefined) {
        const tail = instance.particle(emitted),
          direction = Array.from(head.pos, (value, axis) => f(value - node.previous[axis])),
          length = host.sqrt(
            f(
              f(f(direction[1] * direction[1]) + f(direction[0] * direction[0])) +
                f(direction[2] * direction[2]),
            ),
          );
        if (length !== 0) {
          host.VecNormalize(direction);
          host.acos(f(f(f(direction[0] * 0) + direction[1]) + f(direction[2] * 0)));
          tail.rot.set(head.rot);
          host.VecGetDistance(Array.from(head.pos), node.previous);
        }
        tail.pos.set(head.pos);
        tail.base.set(head.base);
        tail.scale.set(head.scale);
        state.particles[emitted].phase = 1;
      }
      for (const n of group.tails) {
        const tailNode = state.particles[n];
        if (!tailNode.phase) continue;
        const tail = instance.particle(n);
        tail.pos.set(head.pos);
        trailOpacity(tail, f(f(host.frand() * 128) + 127));
        if (++tailNode.tick > group.tails.length) {
          tailNode.tick = 0;
          tailNode.phase = 0;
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
