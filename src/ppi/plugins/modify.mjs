// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta } from './common.mjs';

const palette = [0x3c3cff, 0x3cff3c, 0xff3c3c, 0xe6e6e6, 0xffff3c];
const phases = [0, f(1.26), f(2.52), f(3.78), f(5.04)];
const tau = f(Math.PI * 2);
const opacity = (particle, value) => {
  for (const vertex of particle.vertices)
    vertex.color = ((vertex.color & 0xffffff) | ((integer(value) & 255) << 24)) >>> 0;
};
function position(particle, state, host) {
  particle.pos.set([
    f(f(host.sin(state.angle) * state.radiusX) + 640),
    f(f(host.cos(state.angle) * state.radiusY) + 360),
    0,
  ]);
}
function angle(state, increment) {
  state.angle = f(state.angle + increment);
  if (state.angle > tau) state.angle = f(state.angle - tau);
}

export const modify = {
  name: 'modify-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters } = instance,
      values = parameters.values,
      size = integer(values[0]) >>> 0,
      heads = size ? Math.floor(instance.count / size) : instance.count;
    if (heads > palette.length)
      throw new RangeError('PPI modify leader count exceeds its native colour table');
    state.wait = integer(values[1]);
    state.transition = integer(values[2]);
    state.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      angle: 0,
      radiusX: 0,
      radiusY: 0,
      phase: 0,
      life: 0,
    }));
    state.groups = [];
    let cursor = heads;
    for (let n = 0; n < heads; n++) {
      const head = instance.particle(n),
        node = state.particles[n],
        tails = [];
      Object.assign(node, { angle: phases[n], radiusX: 350, radiusY: 175, life: 30 });
      head.base.x = f(parameters.width * 0.5);
      head.base.y = f(parameters.height * 0.5);
      head.scale.set([0.5, 0.5, 10]);
      for (const vertex of head.vertices) vertex.color = (0xff000000 | palette[n]) >>> 0;
      position(head, node, instance.host);
      for (let k = 0; k < (size ? size - 1 : 0); k++, cursor++) {
        const tail = instance.particle(cursor);
        tails.push(cursor);
        tail.base.x = head.base.x;
        tail.base.y = head.base.y;
        tail.pos.set(head.pos);
        tail.scale.set(head.scale);
        for (const vertex of tail.vertices) vertex.color = palette[n];
        state.particles[cursor].life = size - 2;
      }
      state.groups.push({ head: n, tails });
    }
  },
  exec(instance) {
    const { state, host } = instance,
      step = delta(instance);
    for (const group of state.groups) {
      const node = state.particles[group.head],
        head = instance.particle(group.head);
      if (node.phase === 0) {
        angle(node, 1);
        node.radiusX = 30;
        node.radiusY = 15;
        position(head, node, host);
        if (node.tick > state.wait) {
          node.mark = node.tick;
          node.phase = 1;
        }
      } else if (node.phase === 1) {
        const elapsed = f((node.tick - node.mark) | 0);
        angle(node, host.LinearInt(1, f(0.01), 0, f(state.transition), elapsed));
        node.radiusX = host.LinearInt(25, 350, 0, f(state.transition), elapsed);
        node.radiusY = f(node.radiusX * 0.5);
        head.scale.x = f(head.scale.x * f(1.015));
        head.scale.y = f(head.scale.y * f(1.015));
        position(head, node, host);
        if (((node.tick - node.mark) | 0) > state.transition) {
          node.mark = node.tick;
          node.phase = 2;
        }
      } else if (node.phase === 2) {
        angle(node, f(0.01));
        position(head, node, host);
      }
      if (node.phase !== 2) {
        const index = group.tails.find((n) => !state.particles[n].phase);
        if (index !== undefined) {
          const tail = instance.particle(index);
          tail.pos.set(head.pos);
          tail.scale.set([f(head.scale.x * 0.5), f(head.scale.y * 0.5), 0]);
          state.particles[index].phase = 1;
        }
      }
      for (const index of group.tails) {
        const tailState = state.particles[index];
        if (!tailState.phase) continue;
        const tail = instance.particle(index);
        tail.scale.x = f(tail.scale.x * f(0.97));
        tail.scale.y = f(tail.scale.y * f(0.97));
        opacity(tail, host.LinearInt(120, 0, 0, f(tailState.life), f(tailState.tick)));
        tailState.tick = (tailState.tick + step) | 0;
        if (tailState.tick > tailState.life) {
          tailState.tick = 0;
          tailState.phase = 0;
          opacity(tail, 0);
        }
      }
      node.tick = (node.tick + step) | 0;
    }
  },
  stop() {},
  destruct(instance) {
    instance.state = {};
  },
};
