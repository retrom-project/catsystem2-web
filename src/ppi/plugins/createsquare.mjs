// SPDX-License-Identifier: MPL-2.0
import { identity, scaling } from '../../motion/matrix.mjs';
import { f, delta, uv } from './common.mjs';
import { rotate, multiply } from './mesh-math.mjs';
import { trailOpacity } from './trail.mjs';

function transform(particle, node, initial = false) {
  const m = node.matrix;
  for (let n = 0; n < 4; n++) {
    const [x, y, z] = node.quad.slice(n * 3, n * 3 + 3),
      vertex = particle.vertices[n];
    vertex.x = f(
      f(
        f(initial ? f(f(x * m[0]) + f(y * m[4])) : f(f(z * m[8]) + f(x * m[0]))) +
          (initial ? f(z * m[8]) : f(y * m[4])),
      ) + m[12],
    );
    vertex.y = f(f(f(f(y * m[5]) + f(x * m[1])) + f(z * m[9])) + m[13]);
    vertex.z = f(f(f(f(x * m[2]) + f(y * m[6])) + f(z * m[10])) + m[14]);
  }
}
export const createsquare = {
  name: 'createsquare-js',
  apiVersion: 0x20001,
  init(instance) {
    const { parameters, state, module } = instance,
      v = parameters.values;
    state.config = [v[0], v[1], f(v[2] / 100), f(v[3] / 100), f(v[4] / 100), v[5], v[6]];
    module.shared.active ??= 1;
    instance.blendMode = 1;
    state.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      phase: 0,
      previous: [0, 0, 0],
      matrix: identity(),
      position: [v[0], v[1], 0],
      scale: state.config[2],
      quad: [
        f(parameters.width * -0.5),
        f(parameters.height * -0.5),
        0,
        f(parameters.width * 0.5),
        f(parameters.height * -0.5),
        0,
        f(parameters.width * -0.5),
        f(parameters.height * 0.5),
        0,
        f(parameters.width * 0.5),
        f(parameters.height * 0.5),
        0,
      ],
    }));
    for (const [n, node] of state.particles.entries()) {
      const particle = instance.particle(n);
      uv(particle, 0.5, 0.5, 0.25, 0.25);
      trailOpacity(particle, 0);
      for (let axis = 0; axis < 3; axis++)
        node.matrix[12 + axis] = f(node.matrix[12 + axis] + node.position[axis]);
      transform(particle, node, true);
    }
  },
  exec(instance) {
    const { state, host, module } = instance,
      config = state.config,
      step = delta(instance);
    module.shared.active = Math.min(module.shared.active + 1, instance.count);
    for (let n = 0; n < module.shared.active; n++) {
      const node = state.particles[n],
        particle = instance.particle(n);
      if (node.phase === 0 || node.phase === 1) {
        const elapsed = f((node.tick - node.mark) | 0);
        trailOpacity(
          particle,
          node.phase === 0
            ? host.LinearInt(0, 255, 0, config[5], f(node.tick))
            : host.LinearInt(255, 0, 0, config[6], elapsed),
        );
        node.matrix = rotate(rotate(identity(), 'x', config[3]), 'y', config[4]);
        for (let axis = 0; axis < 3; axis++)
          node.matrix[12 + axis] = f(node.matrix[12 + axis] + node.position[axis]);
        node.matrix = multiply(scaling(node.scale, node.scale, 1), node.matrix);
        transform(particle, node);
        if (node.phase === 0 ? node.tick > config[5] : elapsed > config[6]) node.phase++;
      }
      node.previous = Array.from(particle.pos);
      node.tick = (node.tick + step) | 0;
    }
  },
  stop() {},
  destruct(instance) {
    instance.state = {};
  },
};
