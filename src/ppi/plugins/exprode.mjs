// SPDX-License-Identifier: MPL-2.0
import { f, delta, uv } from './common.mjs';
import { trailOpacity } from './trail.mjs';

const cells = [0, f(0.2), f(0.4), f(0.6), f(0.8)];
export const exprode = {
  name: 'exprode-js',
  apiVersion: 0x20001,
  init(instance) {
    const { parameters, host, state } = instance,
      config = Array.from(parameters.values.subarray(0, 7));
    config[3] = f(config[3] / 100);
    for (let at = 4; at < 7; at++) if (config[at] < 1) config[at] = 1;
    state.config = config;
    state.total = f(f(config[5] + config[4]) + config[6]);
    instance.module.shared.active ??= 1;
    state.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      phase: 0,
      size: 0,
      cell: 0,
    }));
    for (const [n, node] of state.particles.entries()) {
      const particle = instance.particle(n);
      particle.base.x = f(parameters.width * 0.5);
      particle.base.y = f(parameters.height * 0.5);
      uv(particle, 0, 0, f(0.2), f(0.2));
      node.size = f(f(host.frand() * config[3]) + config[3]);
      particle.scale.set([node.size, node.size, 1]);
      trailOpacity(particle, 0);
      particle.pos.x = f(f(f(host.frand() * config[2]) - f(config[2] * 0.5)) + config[0]);
      particle.pos.y = f(f(f(host.frand() * config[2]) - f(config[2] * 0.5)) + config[1]);
      particle.pos.z = 0;
    }
  },
  exec(instance) {
    const { state, module, host } = instance,
      config = state.config,
      step = delta(instance);
    module.shared.active = Math.min(module.shared.active + 10, instance.count);
    for (let n = 0; n < module.shared.active; n++) {
      const node = state.particles[n],
        particle = instance.particle(n);
      if (node.phase <= 2) {
        const elapsed = f(node.tick - node.mark),
          duration = config[node.phase + 4];
        if (node.phase === 2) {
          particle.pos.y = f(particle.pos.y - f(f(host.frand() * 300) / duration));
          particle.rot.z = f(f(host.frand() * f(0.3)) + particle.rot.z);
          const size = host.LinearInt(node.size, f(node.size / 10), 0, duration, elapsed);
          particle.scale.x = size;
          particle.scale.y = size;
          trailOpacity(particle, host.LinearInt(255, 0, 0, duration, elapsed));
        } else {
          particle.pos.y = f(particle.pos.y - f(host.frand() * f(5 / duration)));
          if (node.phase === 0)
            trailOpacity(particle, host.LinearInt(0, 255, 0, duration, f(node.tick)));
        }
        node.cell = host.round(host.LinearInt(0, 24, 0, state.total, f(node.tick)));
        uv(particle, cells[node.cell % 5], cells[Math.floor(node.cell / 5)], f(0.2), f(0.2));
        if ((node.phase ? elapsed : node.tick) > duration) {
          node.phase = node.phase === 2 ? 10 : node.phase + 1;
          node.mark = node.tick;
          if (node.phase === 10) trailOpacity(particle, 0);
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
