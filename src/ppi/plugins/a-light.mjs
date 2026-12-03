// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta } from './common.mjs';
import { normalize } from './spline.mjs';
import { trailOpacity } from './trail.mjs';

function reset(instance, n) {
  const { state, host, parameters } = instance,
    config = state.config,
    particle = instance.particle(n),
    node = state.particles[n];
  particle.base.x = f(parameters.width * 0.5);
  particle.base.y = f(parameters.height * 0.5);
  particle.scale.set([config[2], config[2], 1]);
  const direction = [f(f(host.frand() * 100) - 50), f(f(host.frand() * 100) - 50), 0];
  normalize(direction, ...direction, true);
  const length = f(host.frand() * 100),
    x = f(config[0] + f(length * direction[0])),
    y = f(config[1] + f(length * direction[1])),
    dx = f(x - config[0]),
    dy = f(y - config[1]),
    distance = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + f(0 * 0))));
  particle.pos.set([x, y, f(host.frand() * 50)]);
  for (const vertex of particle.vertices) {
    const green = integer(host.LinearInt(150, 40, 0, 80, distance)) & 255;
    vertex.color = (150 << 16) | (green << 8) | 20;
  }
  node.tick = 0;
  node.phase = 0;
  node.previous = Array.from(particle.pos);
}
export const a_light = {
  name: 'a-light-js',
  apiVersion: 0x20001,
  init(instance) {
    const values = instance.parameters.values;
    instance.blendMode = 1;
    instance.state.config = [values[0], values[1], f(values[2] / 100)];
    instance.state.active = 1;
    instance.state.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      phase: 0,
      previous: [0, 0, 0],
    }));
    for (let n = 0; n < instance.count; n++) reset(instance, n);
  },
  exec(instance) {
    const { state, host } = instance,
      step = delta(instance);
    state.active = Math.min(state.active + 2, instance.count);
    for (let n = 0; n < state.active; n++) {
      const node = state.particles[n],
        particle = instance.particle(n);
      if (node.phase === 0) {
        trailOpacity(particle, host.LinearInt(0, 180, 0, 20, f(node.tick)));
        particle.pos.y = f(particle.pos.y - 0.5);
        if (node.tick > 120) {
          node.phase = 1;
          node.mark = node.tick;
        }
      } else if (node.phase === 1) {
        const elapsed = f(node.tick - node.mark);
        trailOpacity(particle, host.LinearInt(180, 0, 0, 30, elapsed));
        particle.pos.y = f(particle.pos.y - f(0.2));
        if (elapsed > 30) {
          node.phase = 2;
          node.mark = node.tick;
        }
      } else reset(instance, n);
      node.previous = Array.from(particle.pos);
      node.tick = (node.tick + step) | 0;
    }
  },
  stop() {},
  destruct(instance) {
    instance.state = {};
  },
};
