// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, uv } from './common.mjs';
import { clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups, trailOpacity } from './trail.mjs';

const cells = [
  [0, 0.5],
  [0.25, 0.5],
  [0, 0.75],
  [0.25, 0.75],
];

export const s_arrow = {
  name: 's-arrow-js',
  apiVersion: 0x20001,
  init(instance) {
    const { parameters, host, state } = instance,
      values = parameters.values;
    trailGroups(instance, integer(values[0]) >>> 0);
    const config = (state.config = Array.from(values.subarray(1, 7)));
    config[4] = f(config[4] / 100);
    config[5] = integer(config[5]);
    instance.blendMode = 1;
    instance.module.shared.active ??= 1;
    for (const group of state.groups) {
      const head = instance.particle(group.head);
      uv(head, 0, 0, 1, 0.5);
      head.base.x = f(parameters.width * 0.5);
      head.base.y = f(parameters.height * 0.5);
      head.scale.set([f(config[4] + config[4]), f(config[4] * f(0.1)), 1]);
      trailOpacity(head, 128);
      head.pos.set([config[0], config[1], 0]);
      const direction = [f(config[2] - config[0]), f(config[3] - config[1]), 0],
        unit = [...direction];
      host.VecNormalize(unit);
      let angle = host.acos(f(f(f(unit[0] * 0) + unit[1]) + f(unit[2] * 0)));
      if (f(f(f(direction[1] * 0) + direction[0]) + f(direction[2] * 0)) > 0) angle = f(-angle);
      head.rot.z = f(angle + f(Math.PI * 0.5));
      for (const n of group.tails) {
        const tail = instance.particle(n);
        uv(tail, ...cells[host.rand() & 3], 0.25, 0.25);
        tail.base.set(head.base);
        for (const vertex of tail.vertices) vertex.color = 0xffffff;
      }
    }
  },
  exec(instance) {
    const { state, host, module } = instance,
      config = state.config,
      step = delta(instance);
    if (!(host.rand() % 10)) module.shared.active++;
    module.shared.active = Math.min(module.shared.active, state.groups.length);
    for (const group of state.groups.slice(0, module.shared.active)) {
      const node = state.particles[group.head],
        head = instance.particle(group.head);
      if (node.phase === 0) {
        head.pos.x = host.LinearInt(config[0], config[2], 0, f(config[5]), f(node.tick));
        head.pos.y = host.LinearInt(config[1], config[3], 0, f(config[5]), f(node.tick));
        head.pos.z = 0;
        if (node.tick > config[5]) {
          node.phase = 1;
          node.mark = node.tick;
        }
      } else if (node.phase === 1 && node.tick > 60) {
        node.phase = 2;
        node.mark = node.tick;
      }
      if (node.phase === 0)
        for (const n of group.tails) {
          const tailNode = state.particles[n];
          if (tailNode.phase) continue;
          const tail = instance.particle(n);
          tail.pos.set(head.pos);
          clearSpline(tailNode.path);
          tailNode.pathLimit = 20;
          addPoint(tailNode.path, Array.from(tail.pos));
          let x = f(f(host.frand() * 60) + head.pos.x),
            y = f(f(host.frand() * 20) + head.pos.y);
          addPoint(tailNode.path, [x, y, 0]);
          for (let k = 0; k < 2; k++) {
            x = f(f(host.frand() * 80) + x);
            y = f(f(host.frand() * 80) + y);
            addPoint(tailNode.path, [x, y, 0]);
          }
          prepareSpline(tailNode.path, f(group.tails.length), 20);
          tail.base.set(head.base);
          tail.scale.x = f(config[4] * f(0.1));
          tail.scale.y = f(config[4] * f(0.1));
          node.spin = f(f(host.frand() * f(Math.PI)) - f(Math.PI * 0.5));
          tailNode.phase = 1;
          if (!(host.rand() % 5)) break;
        }
      for (const n of group.tails) {
        const tailNode = state.particles[n];
        if (!tailNode.phase) continue;
        const tail = instance.particle(n);
        tail.pos.set(sampleSpline(tailNode.path, f(tailNode.tick)));
        tail.scale.x = f(tail.scale.x * f(0.99));
        tail.scale.y = f(tail.scale.y * f(0.99));
        trailOpacity(tail, host.LinearInt(255, 0, 0, f(group.tails.length), f(tailNode.tick)));
        tailNode.tick = (tailNode.tick + step) | 0;
        if (tailNode.tick >= group.tails.length) {
          tailNode.tick = 0;
          tailNode.phase = 0;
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
