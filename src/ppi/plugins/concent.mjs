// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta } from './common.mjs';
import { clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups, trailOpacity, emitTrailSegment } from './trail.mjs';

function reset(instance, group) {
  const { parameters, host, state } = instance,
    values = parameters.values,
    head = instance.particle(group.head),
    node = state.particles[group.head];
  head.base.x = f(parameters.width * 0.5);
  head.base.y = f(parameters.height * 0.5);
  trailOpacity(head, 0);
  const scale = f(f(host.frand() * f(0.05)) + f(0.1));
  head.scale.set([scale, scale, 1]);
  const spanX = Math.trunc(values[4]) >>> 0,
    spanY = Math.trunc(values[5]) >>> 0;
  if (!spanX || !spanY) throw new RangeError('PPI concentration area must have nonzero dimensions');
  head.pos.set([
    f(f(f(host.rand() % spanX) + values[2]) - f(values[4] * 0.5)),
    f(f(f(host.rand() % spanY) + values[3]) - f(values[5] * 0.5)),
    0,
  ]);
  node.tick = node.phase = 0;
  node.previous = Array.from(head.pos);
  clearSpline(node.path);
  node.pathLimit = 20;
  addPoint(node.path, node.previous);
  addPoint(node.path, [values[2], values[3], 0]);
  prepareSpline(node.path, values[1], 100);
  node.cutoff = f(f(host.frand() * f(0.2)) + f(0.6));
  for (const n of group.tails) {
    const tail = instance.particle(n),
      tailNode = state.particles[n];
    tailNode.tick = tailNode.phase = 0;
    tail.pos.set(head.pos);
    trailOpacity(tail, 0);
  }
}
export const concent = {
  name: 'concent-js',
  apiVersion: 0x20001,
  init(instance) {
    trailGroups(instance, integer(instance.parameters.values[0]) >>> 0);
    for (const node of instance.state.particles) node.cutoff = 0;
    instance.module.shared.active ??= 1;
    instance.blendMode = 1;
    for (const group of instance.state.groups) reset(instance, group);
  },
  exec(instance) {
    const { state, parameters, host, module } = instance,
      values = parameters.values,
      step = delta(instance);
    if (!(host.rand() % 10)) module.shared.active += 10;
    module.shared.active = Math.min(module.shared.active, state.groups.length);
    for (const group of state.groups.slice(0, module.shared.active)) {
      const node = state.particles[group.head],
        head = instance.particle(group.head);
      if (node.phase === 0 || node.phase === 1) {
        head.pos.set(sampleSpline(node.path, f(node.tick)));
        if (
          node.phase === 0
            ? node.tick > host.round(f(node.cutoff * values[1]))
            : node.tick > values[1]
        ) {
          node.phase = 2;
          node.mark = node.tick;
        }
      } else reset(instance, group);
      const emitted = !node.phase ? group.tails.find((n) => !state.particles[n].phase) : undefined;
      if (emitted !== undefined) emitTrailSegment(instance, group, emitted);
      for (const n of group.tails) {
        const tailNode = state.particles[n];
        if (!tailNode.phase) continue;
        const tail = instance.particle(n);
        trailOpacity(tail, host.LinearInt(255, 0, 0, f(group.tails.length), f(tailNode.tick)));
        tailNode.tick = (tailNode.tick + step) | 0;
        if (tailNode.tick >= group.tails.length) {
          tailNode.tick = tailNode.phase = 0;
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
