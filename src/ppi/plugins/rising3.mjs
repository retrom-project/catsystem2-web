// SPDX-License-Identifier: MPL-2.0
import { f, delta, uv } from './common.mjs';
import { clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups, trailOpacity } from './trail.mjs';

const pi = f(Math.PI),
  halfPi = f(pi * 0.5);
const turn = (host) => f(f(host.frand() * pi) - halfPi);
export const rising3 = {
  name: 'rising3-js',
  apiVersion: 0x20001,
  init(instance) {
    trailGroups(instance, instance.count);
    const { parameters, host, state } = instance,
      values = parameters.values;
    for (const group of state.groups) {
      const head = instance.particle(group.head),
        node = state.particles[group.head];
      head.base.x = f(parameters.width * 0.5);
      head.base.y = f(parameters.height * 0.5);
      uv(head, 0, 0.5, 0.5, 0.5);
      trailOpacity(head, 255);
      const scale = f(values[3] / 100);
      head.scale.set([scale, scale, 1]);
      head.pos.set(values.subarray(0, 3));
      node.spin = turn(host);
      node.previous = Array.from(head.pos);
      for (const n of group.tails) {
        const tail = instance.particle(n);
        tail.pos.set(head.pos);
        for (let k = 0; k < 4; k++) {
          tail.vertices[k].color = head.vertices[k].color & 0xffffff;
          tail.vertices[k].u = head.vertices[k].u;
          tail.vertices[k].v = head.vertices[k].v;
        }
        tail.base.set(head.base);
      }
    }
  },
  exec(instance) {
    const { state, host, parameters } = instance,
      values = parameters.values,
      step = delta(instance);
    for (const group of state.groups) {
      const node = state.particles[group.head],
        head = instance.particle(group.head);
      if (node.phase === 0) {
        head.rot.z = f(node.spin + head.rot.z);
        if (node.tick > values[4]) {
          node.phase = 1;
          node.mark = node.tick;
        }
      } else if (node.phase === 1) {
        for (let axis = 0; axis < 3; axis++)
          head.pos[axis] = host.LinearInt(
            values[axis],
            values[axis + 6],
            f(node.mark),
            f(values[5] + f(node.mark)),
            f(node.tick),
          );
        head.rot.z = f(node.spin + head.rot.z);
        if (node.tick > f(f(node.mark) + values[5])) {
          node.phase = 2;
          node.mark = node.tick;
        }
      }
      const emitted = group.tails.find((n) => !state.particles[n].phase);
      if (node.phase <= 2 && emitted !== undefined) {
        const tail = instance.particle(emitted),
          tailState = state.particles[emitted];
        tail.pos.set(head.pos);
        tail.rot.z = head.rot.z;
        clearSpline(tailState.path);
        tailState.pathLimit = 20;
        addPoint(tailState.path, Array.from(head.pos));
        addPoint(
          tailState.path,
          Array.from(head.pos, (value) => f(f(f(host.frand() * 500) + value) - 250)),
        );
        prepareSpline(tailState.path, f(group.tails.length), 100);
        tail.base.set(head.base);
        tail.scale.set(head.scale);
        // The original updates the leader's spin while spawning a trail.
        node.spin = turn(host);
        tailState.phase = 1;
      }
      for (const n of group.tails) {
        const tailState = state.particles[n];
        if (!tailState.phase) continue;
        const tail = instance.particle(n);
        tail.scale.x = f(tail.scale.x * f(0.9));
        tail.scale.y = f(tail.scale.y * f(0.9));
        tail.pos.set(sampleSpline(tailState.path, f(tailState.tick)));
        tail.rot.z = f(tailState.spin + tail.rot.z);
        trailOpacity(tail, host.LinearInt(255, 0, 0, f(group.tails.length), f(tailState.tick)));
        tailState.tick = (tailState.tick + step) | 0;
        if (tailState.tick >= group.tails.length) {
          tailState.tick = 0;
          tailState.phase = 0;
        }
      }
      node.tick = (node.tick + step) | 0;
      node.previous = Array.from(head.pos);
    }
  },
  stop() {},
  destruct(instance) {
    instance.state = {};
  },
};
