// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta } from './common.mjs';
import { clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups, trailOpacity, emitTrailSegment } from './trail.mjs';

function reset(instance, group, captured) {
  const { parameters, host, state } = instance,
    values = parameters.values,
    config = captured ? state.config : [values[1], 0, values[2], values[3], values[4], values[5]],
    head = instance.particle(group.head),
    node = state.particles[group.head];
  head.base.x = f(parameters.width * 0.5);
  head.base.y = f(parameters.height * 0.5);
  trailOpacity(head, 0);
  const random = host.frand(),
    scale = captured
      ? f(f(f(random * config[1]) * f(0.2)) + f(config[1] * f(0.8)))
      : f(f(random * f(0.05)) + f(0.1));
  head.scale.set([scale, scale, 1]);
  const spanX = Math.trunc(config[4]) >>> 0,
    spanY = Math.trunc(config[5]) >>> 0;
  if (!spanX || !spanY) throw new RangeError('PPI concentration area must have nonzero dimensions');
  head.pos.set([
    captured
      ? f(f(f(host.rand() % spanX) - f(config[4] * 0.5)) + config[2])
      : f(f(f(host.rand() % spanX) + config[2]) - f(config[4] * 0.5)),
    captured
      ? f(f(f(host.rand() % spanY) - f(config[5] * 0.5)) + config[3])
      : f(f(f(host.rand() % spanY) + config[3]) - f(config[5] * 0.5)),
    captured ? 500 : 0,
  ]);
  node.tick = node.phase = 0;
  node.previous = Array.from(head.pos);
  clearSpline(node.path);
  node.pathLimit = 20;
  addPoint(node.path, node.previous);
  addPoint(node.path, [config[2], config[3], captured ? 500 : 0]);
  prepareSpline(node.path, config[0], 100);
  node.cutoff = captured
    ? f(host.frand() * (config[0] * 0.2) + f(config[0] * f(0.6)))
    : f(f(host.frand() * f(0.2)) + f(0.6));
  for (const n of group.tails) {
    const tail = instance.particle(n),
      tailNode = state.particles[n];
    tailNode.tick = tailNode.phase = 0;
    tail.pos.set(head.pos);
    trailOpacity(tail, 0);
  }
}
function concentration(captured) {
  return {
    name: captured ? 'concent-captured-js' : 'concent-js',
    apiVersion: 0x20001,
    init(instance) {
      trailGroups(instance, integer(instance.parameters.values[0]) >>> 0);
      for (const node of instance.state.particles) node.cutoff = 0;
      if (captured) {
        const v = instance.parameters.values;
        instance.state.config = [v[1], f(v[2] / 1000), v[3], v[4], v[5], v[6]];
      }
      instance.module.shared.active ??= 1;
      instance.blendMode = 1;
      for (const group of instance.state.groups) reset(instance, group, captured);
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
              ? captured
                ? f(node.tick) > node.cutoff
                : node.tick > host.round(f(node.cutoff * values[1]))
              : f(node.tick) > (captured ? state.config[0] : values[1])
          ) {
            node.phase = 2;
            node.mark = node.tick;
          }
        } else reset(instance, group, captured);
        const emitted = !node.phase
          ? group.tails.find((n) => !state.particles[n].phase)
          : undefined;
        if (emitted !== undefined) emitTrailSegment(instance, group, emitted);
        for (const n of group.tails) {
          const tailNode = state.particles[n];
          if (!tailNode.phase) continue;
          const tail = instance.particle(n);
          trailOpacity(tail, host.LinearInt(255, 0, 0, f(group.tails.length), f(tailNode.tick)));
          tailNode.tick = (tailNode.tick + step) | 0;
          if ((captured ? tailNode.tick >>> 0 : tailNode.tick) >= group.tails.length) {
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
}
export const concent = concentration(false);
export const concent_captured = concentration(true);
