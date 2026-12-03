// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, uv } from './common.mjs';
import { clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups, trailOpacity } from './trail.mjs';

const turn = (host) => f(f(host.frand() * f(Math.PI)) - f(Math.PI * 0.5));
export const rolling = {
  name: 'rolling-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters, host } = instance,
      values = parameters.values;
    trailGroups(instance, integer(values[0]) >>> 0);
    const config = (state.config = Array.from(values.subarray(1, 11)));
    config[4] = f(config[4] / 100);
    instance.blendMode = 1;
    for (const node of state.particles) {
      node.start = [0, 0, 0];
      node.end = [0, 0, 0];
    }
    for (const [index, group] of state.groups.entries()) {
      const head = instance.particle(group.head),
        node = state.particles[group.head],
        x = f(f(f(config[8] / state.groups.length) * index) + config[0]),
        y = f(f(f(config[9] / state.groups.length) * index) + config[1]);
      node.start = [x, y, 0];
      node.end = [
        f(f(f(config[8] / state.groups.length) * index) + config[2]),
        f(f(index * f(config[9] / state.groups.length)) + config[3]),
        0,
      ];
      head.base.x = f(parameters.width * 0.5);
      head.base.y = f(parameters.height * 0.5);
      uv(head, 0.5, 0, 0.5, 0.5);
      trailOpacity(head, 128);
      head.scale.set([config[4], config[4], 1]);
      head.pos.set(node.start);
      node.spin = turn(host);
      for (const n of group.tails) {
        const tail = instance.particle(n);
        tail.pos.set(head.pos);
        tail.base.set(head.base);
        uv(tail, 0.5, 0.5, 0.5, 0.5);
        for (let k = 0; k < 4; k++) tail.vertices[k].color = head.vertices[k].color & 0xffffff;
      }
    }
  },
  exec(instance) {
    const { state, host } = instance,
      config = state.config,
      step = delta(instance);
    for (const group of state.groups) {
      const node = state.particles[group.head],
        head = instance.particle(group.head);
      if (node.phase === 0) {
        trailOpacity(head, host.LinearInt(0, 128, 0, config[5], f(node.tick)));
        if (node.tick > config[5]) {
          node.phase = 1;
          node.mark = node.tick;
        }
      } else if (node.phase === 1) {
        const elapsed = f(node.tick - node.mark);
        head.pos.x = host.LinearInt(node.start[0], node.end[0], 0, config[6], elapsed);
        head.pos.y = host.LinearInt(node.start[1], node.end[1], 0, config[6], elapsed);
        head.rot.z = f(node.spin + head.rot.z);
        if (elapsed > config[6]) {
          node.phase = 2;
          node.mark = node.tick;
        }
      } else if (node.phase === 2) {
        const elapsed = f(node.tick - node.mark);
        head.rot.z = f(node.spin + head.rot.z);
        trailOpacity(head, host.LinearInt(128, 0, 0, config[7], elapsed));
        if (elapsed > config[7]) {
          node.phase = 3;
          node.mark = node.tick;
          trailOpacity(head, 0);
        }
      }
      const emitted =
        node.phase === 1 ? group.tails.find((n) => !state.particles[n].phase) : undefined;
      if (emitted !== undefined) {
        const tail = instance.particle(emitted),
          tailNode = state.particles[emitted];
        tail.pos.set(head.pos);
        tail.rot.z = head.rot.z;
        clearSpline(tailNode.path);
        tailNode.pathLimit = 20;
        addPoint(tailNode.path, Array.from(tail.pos));
        let x = f(f(f(host.frand() * 60) + head.pos.x) - 30),
          y = f(f(host.frand() * 20) + head.pos.y);
        addPoint(tailNode.path, [x, y, 0]);
        for (let k = 0; k < 2; k++) {
          x = f(f(f(host.frand() * 80) - 40) + x);
          y = f(f(f(host.frand() * 40) - 20) + y);
          addPoint(tailNode.path, [x, y, 0]);
        }
        prepareSpline(tailNode.path, f(group.tails.length), 20);
        tail.base.set(head.base);
        tail.scale.set([f(head.scale.x * f(0.4)), f(head.scale.y * f(0.4)), head.scale.z]);
        node.spin = turn(host);
        tailNode.phase = 1;
      }
      for (const n of group.tails) {
        const tailNode = state.particles[n];
        if (!tailNode.phase) continue;
        const tail = instance.particle(n);
        tail.scale.x = f(tail.scale.x * f(0.999));
        tail.scale.y = f(tail.scale.y * f(0.999));
        tail.pos.set(sampleSpline(tailNode.path, f(tailNode.tick)));
        tail.rot.z = f(tailNode.spin + tail.rot.z);
        trailOpacity(tail, host.LinearInt(128, 0, 0, f(group.tails.length), f(tailNode.tick)));
        tailNode.tick = (tailNode.tick + step) | 0;
        if (tailNode.tick >= group.tails.length) {
          tailNode.tick = 0;
          tailNode.phase = 0;
          trailOpacity(tail, 0);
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
