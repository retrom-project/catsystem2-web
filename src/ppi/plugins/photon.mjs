// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta } from './common.mjs';
import { clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups, trailOpacity } from './trail.mjs';

function reset(instance, group) {
  const { host, parameters, state } = instance,
    config = state.config,
    particle = instance.particle(group.head),
    node = state.particles[group.head];
  particle.base.x = f(parameters.width * 0.5);
  particle.base.y = f(parameters.height * 0.5);
  const scale = f(f(host.frand() * config[5]) + f(0.1));
  trailOpacity(particle, 0);
  particle.scale.set([scale, scale, 1]);
  const position = config.slice(2, 5).map((range) => f(f(host.frand() * range) - f(range * 0.5)));
  host.VecNormalize(position);
  for (let axis = 0; axis < 3; axis++)
    particle.pos[axis] = f(f(config[axis + 2] * position[axis]) + (axis < 2 ? config[axis] : 0));
  node.tick = 0;
  node.phase = 0;
  node.previous = Array.from(particle.pos);
  clearSpline(node.path);
  node.pathLimit = 20;
  addPoint(node.path, node.previous);
  addPoint(node.path, [config[0], config[1], 0]);
  prepareSpline(node.path, f(config[8] + config[7]), 100);
  node.spin = f(f(host.frand() * f(0.2)) + f(0.6));
}
function createPhoton({ name = 'photon-js', oneshot = false } = {}) {
  return {
    name,
    apiVersion: 0x20001,
    init(instance) {
      const values = instance.parameters.values;
      trailGroups(instance, integer(values[0]) >>> 0);
      instance.blendMode = 1;
      const config = Array.from(values.subarray(1, oneshot ? 12 : 13));
      if (oneshot) config.push(0);
      config[5] = f(config[5] / 100);
      for (let at = 9; at < 12; at++) config[at] = integer(config[at]);
      instance.state.config = config;
      instance.state.active = config[9] > 0 ? config[10] : instance.state.groups.length;
      for (const group of instance.state.groups) reset(instance, group);
    },
    exec(instance) {
      const { host, state } = instance,
        config = state.config,
        step = delta(instance);
      if (state.active < state.groups.length) {
        if (!(host.rand() % (config[9] >>> 0))) state.active += config[10];
      } else state.active = state.groups.length;
      if (state.active > state.groups.length)
        throw new RangeError('Particle activation increment exceeds its group allocation');
      for (const group of state.groups.slice(0, Math.max(0, state.active))) {
        const node = state.particles[group.head],
          particle = instance.particle(group.head);
        if (node.phase === 0) {
          trailOpacity(particle, host.LinearInt(0, 255, 0, config[6], f(node.tick)));
          if (node.tick > config[6]) {
            node.phase = 1;
            node.mark = node.tick;
          }
        } else if (node.phase === 1) {
          const elapsed = f(node.tick - node.mark);
          particle.pos.set(sampleSpline(node.path, elapsed));
          if (elapsed > config[7]) {
            node.phase = 2;
            node.mark = node.tick;
          }
        } else if (node.phase === 2) {
          const elapsed = f(node.tick - node.mark);
          particle.pos.set(sampleSpline(node.path, f(config[7] + elapsed)));
          trailOpacity(particle, host.LinearInt(255, 0, 0, config[8], elapsed));
          if (elapsed > config[8]) {
            node.phase = 3;
            node.mark = node.tick;
            trailOpacity(particle, 0);
          }
        } else if (!oneshot && config[11]) reset(instance, group);
        node.previous = Array.from(particle.pos);
        node.tick = (node.tick + step) | 0;
      }
    },
    stop() {},
    destruct(instance) {
      instance.state = {};
    },
  };
}
export const photon = createPhoton();
export const photon_oneshot = createPhoton({ name: 'photon-oneshot-js', oneshot: true });
