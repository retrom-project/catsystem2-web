// SPDX-License-Identifier: MPL-2.0
import { f, delta, uv } from './common.mjs';
import { clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups, trailOpacity } from './trail.mjs';

const turn = (host) => f(f(host.frand() * f(Math.PI)) - f(Math.PI * 0.5));
export const rising4 = {
  name: 'rising4-js',
  apiVersion: 0x20001,
  init(instance) {
    trailGroups(instance, instance.count);
    const { parameters, host, state } = instance,
      values = parameters.values;
    instance.blendMode = 1;
    for (const group of state.groups) {
      const head = instance.particle(group.head),
        node = state.particles[group.head];
      head.base.x = f(parameters.width * 0.5);
      head.base.y = f(parameters.height * 0.5);
      uv(head, 0, 0.5, 0.5, 0.5);
      head.scale.set([f(values[3] / 100), f(values[3] / 100), 1]);
      trailOpacity(head, 255);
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
    const { state, parameters, host } = instance,
      values = parameters.values,
      step = delta(instance);
    for (const group of state.groups) {
      const head = instance.particle(group.head),
        node = state.particles[group.head];
      // This original Init path has no automatic transition out of phase zero.
      if (node.phase === 0) head.rot.z = f(node.spin + head.rot.z);
      else if (node.phase === 1) {
        for (let axis = 0; axis < 3; axis++)
          head.pos[axis] = host.LinearInt(
            values[axis],
            values[axis + 6],
            f(node.mark),
            f(values[5] + f(node.mark)),
            f(node.tick),
          );
        head.rot.z = f(node.spin + head.rot.z);
        if (f(node.tick) > f(f(node.mark) + values[5])) {
          node.phase = 2;
          node.mark = node.tick;
        }
      }
      const emitted =
        node.phase <= 2 ? group.tails.find((n) => !state.particles[n].phase) : undefined;
      if (emitted !== undefined) {
        const tail = instance.particle(emitted),
          tailNode = state.particles[emitted];
        tail.pos.set(head.pos);
        tail.rot.z = head.rot.z;
        clearSpline(tailNode.path);
        tailNode.pathLimit = 20;
        addPoint(tailNode.path, Array.from(head.pos));
        addPoint(
          tailNode.path,
          Array.from(head.pos, (value) => f(f(f(host.frand() * 500) + value) - 250)),
        );
        prepareSpline(tailNode.path, f(group.tails.length), 100);
        tail.base.set(head.base);
        tail.scale.set(head.scale);
        node.spin = turn(host);
        tailNode.phase = 1;
      }
      for (const n of group.tails) {
        const tailNode = state.particles[n];
        if (!tailNode.phase) continue;
        const tail = instance.particle(n);
        tail.scale.x = f(tail.scale.x * f(0.9));
        tail.scale.y = f(tail.scale.y * f(0.9));
        tail.pos.set(sampleSpline(tailNode.path, f(tailNode.tick)));
        tail.rot.z = f(tailNode.spin + tail.rot.z);
        trailOpacity(tail, host.LinearInt(255, 0, 0, f(group.tails.length), f(tailNode.tick)));
        tailNode.tick = (tailNode.tick + step) | 0;
        if (tailNode.tick >= group.tails.length) {
          tailNode.tick = 0;
          tailNode.phase = 0;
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
