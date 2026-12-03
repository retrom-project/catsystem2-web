// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, anchorOffset } from './common.mjs';
import { trailGroups, trailOpacity } from './trail.mjs';

function reset(instance, group) {
  const { state, parameters } = instance,
    head = instance.particle(group.head),
    node = state.particles[group.head],
    config = state.config;
  head.base.x = f(parameters.width * 0.5);
  head.base.y = f(parameters.height * 0.5);
  head.pos.set([config[0], config[1], 0]);
  head.scale.set([config[2], config[2], 1]);
  for (const vertex of head.vertices) vertex.color = 0xffffff;
  node.tick = node.mark = node.phase = 0;
  for (const [index, n] of group.tails.entries()) {
    const tail = instance.particle(n),
      tailNode = state.particles[n];
    tailNode.tick = tailNode.phase = 0;
    tail.base.set(head.base);
    tail.pos.set([head.pos.x, head.pos.y, f(index + 1)]);
    for (const vertex of tail.vertices) vertex.color = 0xffffff;
  }
}

export const hadou = {
  name: 'hadou-js',
  apiVersion: 0x20001,
  init(instance) {
    const values = instance.parameters.values,
      state = instance.state;
    trailGroups(instance, integer(values[0]) >>> 0);
    state.config = [
      values[1],
      values[2],
      f(values[3] / 100),
      f(values[4] / 100),
      Math.max(1, integer(values[5])),
      integer(values[6]),
      integer(values[7]),
      integer(values[8]),
      integer(values[9]),
    ];
    // A zero activation divisor faults in the original callback as well.
    if (integer(values[5]) === 0) throw new RangeError('PPI activation interval must be nonzero');
    for (const index of [2, 3]) if (state.config[index] < 0.001) state.config[index] = f(0.001);
    state.active = state.callbacks = 0;
    state.offset ??= [0, 0];
    instance.blendMode = 1;
    for (const group of state.groups) reset(instance, group);
  },
  exec(instance) {
    const { state, host } = instance,
      config = state.config,
      step = delta(instance);
    if (!(state.callbacks++ % config[4])) state.active++;
    state.active = Math.min(state.active, state.groups.length);
    state.offset = anchorOffset(instance);
    for (const group of state.groups.slice(0, state.active)) {
      const node = state.particles[group.head],
        head = instance.particle(group.head),
        elapsed = (node.tick - node.mark) | 0;
      if (node.phase === 0 || node.phase === 1) {
        head.pos.x = config[0];
        head.pos.y = config[1];
        head.scale.y = host.LinearInt(
          config[2],
          config[3],
          0,
          f((config[6] + config[7]) | 0),
          f(node.tick),
        );
        head.scale.x = f(head.scale.y * f(1.1));
        trailOpacity(
          head,
          node.phase === 0
            ? host.LinearInt(0, f(config[5]), 0, f(config[6]), f(elapsed))
            : host.LinearInt(f(config[5]), 0, 0, f(config[7]), f(elapsed)),
        );
        if (elapsed > config[node.phase === 0 ? 6 : 7]) {
          node.phase++;
          node.mark = node.tick;
        }
      } else if (node.phase === 2) {
        if (elapsed > config[8]) {
          node.phase = 9;
          node.mark = node.tick;
        }
      } else reset(instance, group);
      const emitted =
        node.phase <= 3 ? group.tails.find((n) => !state.particles[n].phase) : undefined;
      if (emitted !== undefined) {
        const tail = instance.particle(emitted),
          tailNode = state.particles[emitted];
        tail.base.set(head.base);
        tail.pos.x = head.pos.x;
        tail.pos.y = head.pos.y;
        tail.scale.set(head.scale);
        trailOpacity(tail, 0);
        tailNode.phase = 1;
        tailNode.tick = tailNode.mark = 0;
      }
      for (const n of group.tails) {
        const tailNode = state.particles[n];
        if (!tailNode.phase) continue;
        const tail = instance.particle(n);
        tail.pos.x = head.pos.x;
        tail.pos.y = head.pos.y;
        trailOpacity(tail, host.LinearInt(10, 0, 0, 40, f(tailNode.tick)));
        if (++tailNode.tick >= 40) trailOpacity(tail, 0);
      }
      head.pos.x = f(head.pos.x + state.offset[0]);
      head.pos.y = f(state.offset[1] + head.pos.y);
      node.tick = (node.tick + step) | 0;
    }
  },
  stop() {},
  destruct(instance) {
    instance.state = {};
  },
};
