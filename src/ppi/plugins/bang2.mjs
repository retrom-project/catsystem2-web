// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, uv } from './common.mjs';
import { trailOpacity } from './trail.mjs';

const cells = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];
export const bang2 = {
  name: 'bang2-js',
  apiVersion: 0x20001,
  init(instance) {
    const { host, parameters } = instance,
      values = parameters.values,
      cellCount = integer(values[5]) >>> 0;
    if (cellCount > cells.length)
      throw new RangeError('Particle cell selector exceeds its fixed atlas');
    if (values[4] < 1) instance.blendMode = 1;
    instance.state.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      phase: 0,
      velocity: [0, 0, 0],
      spin: 0,
    }));
    for (let n = 0; n < instance.count; n++) {
      const particle = instance.particle(n),
        node = instance.state.particles[n];
      uv(
        particle,
        ...cells[cellCount ? host.rand() % cellCount : 0],
        cellCount ? 0.5 : 1,
        cellCount ? 0.5 : 1,
      );
      particle.pos.set([values[0], values[1], 0]);
      const size = f(values[2] / 100),
        scale = f(f(host.frand() * size) + size);
      particle.scale.set([scale, scale, 1]);
      particle.rot.z = f(host.frand() * f(Math.PI));
      trailOpacity(particle, 0);
      particle.base.x = f(parameters.width * 0.5);
      particle.base.y = f(parameters.height * 0.5);
      const degrees = f(f(360 / instance.count) * n),
        radians = f(integer(f(host.Deg2Rad(degrees) * 100)) / 100),
        cosine = host.cos(radians),
        sine = host.sin(radians);
      node.velocity = [f(f(cosine * 0) - sine), f(cosine + f(sine * 0)), 0];
      host.VecNormalize(node.velocity);
      const speed = f(f(host.frand() * values[3]) + f(values[3] * 0.5));
      node.velocity[0] = f(node.velocity[0] * speed);
      node.velocity[1] = f(node.velocity[1] * speed);
      node.spin = f(host.frand() / 5);
      if (host.rand() & 1) node.spin = f(-node.spin);
      particle.pos.x = f(f(node.velocity[0] * 10) + particle.pos.x);
      particle.pos.y = f(f(node.velocity[1] * 10) + particle.pos.y);
    }
  },
  exec(instance) {
    const values = instance.parameters.values,
      step = delta(instance);
    for (const [n, node] of instance.state.particles.entries()) {
      const particle = instance.particle(n);
      if (node.phase < 3) {
        const factor = node.phase ? f(0.3) : 1;
        for (let axis = 0; axis < 3; axis++)
          particle.pos[axis] = f(f(node.velocity[axis] * factor) + particle.pos[axis]);
        particle.rot.z = f(
          f(node.spin / (node.phase === 2 ? 10 : node.phase ? 5 : 1)) + particle.rot.z,
        );
        if (node.phase === 2) {
          trailOpacity(
            particle,
            instance.host.LinearInt(f(node.mark), 0, values[7], values[8], f(node.tick)),
          );
          if (node.tick > values[8]) {
            node.phase = 3;
            node.mark = node.tick;
            trailOpacity(particle, 0);
          }
        } else {
          trailOpacity(particle, f(f(64 * values[4]) + 191));
          if (node.tick > values[node.phase ? 7 : 6]) {
            node.phase++;
            node.mark = particle.vertices[0].color >>> 24;
          }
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
