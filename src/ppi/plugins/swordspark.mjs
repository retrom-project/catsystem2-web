// SPDX-License-Identifier: MPL-2.0
import { identity, scaling } from '../../motion/matrix.mjs';
import { f, integer, delta, uv } from './common.mjs';
import { rotate, multiply } from './mesh-math.mjs';
import { trailOpacity } from './trail.mjs';

const cells = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];
function transform(particle, node, initial = false) {
  const m = node.matrix;
  for (let n = 0; n < 4; n++) {
    const [x, y, z] = node.quad.slice(n * 3, n * 3 + 3),
      vertex = particle.vertices[n];
    vertex.x = f(
      f(
        f(initial ? f(f(y * m[4]) + f(x * m[0])) : f(f(z * m[8]) + f(x * m[0]))) +
          (initial ? f(z * m[8]) : f(y * m[4])),
      ) + m[12],
    );
    vertex.y = f(f(f(f(y * m[5]) + f(x * m[1])) + f(z * m[9])) + m[13]);
    vertex.z = f(f(f(f(x * m[2]) + f(y * m[6])) + f(z * m[10])) + m[14]);
  }
}
function lighting(instance, particle) {
  const a = particle.vertices[0],
    b = particle.vertices[1],
    c = particle.vertices[2],
    first = [f(b.x - a.x), f(b.y - a.y), f(b.z - a.z)],
    second = [f(c.x - a.x), f(c.y - a.y), f(c.z - a.z)],
    normal = [
      f(f(second[2] * first[1]) - f(second[1] * first[2])),
      f(f(first[2] * second[0]) - f(second[2] * first[0])),
      f(f(first[0] * second[1]) - f(second[0] * first[1])),
    ],
    length = f(
      Math.sqrt(
        f(f(f(normal[2] * normal[2]) + f(normal[1] * normal[1])) + f(normal[0] * normal[0])),
      ),
    );
  if (length > 0) for (let n = 0; n < 3; n++) normal[n] = f(normal[n] / length);
  const dot = f(f(normal[1] + normal[0]) - f(normal[2] * 1)),
    value = integer(instance.host.LinearInt(255, 128, -1, 1, dot)) & 255;
  for (const vertex of particle.vertices)
    vertex.color = ((vertex.color & 0xff000000) | value | (value << 8) | (value << 16)) >>> 0;
}
export const swordspark = {
  name: 'swordspark-js',
  apiVersion: 0x20001,
  init(instance) {
    const { parameters, host, state } = instance,
      values = parameters.values,
      cellCount = integer(values[5]) >>> 0;
    if (cellCount > cells.length)
      throw new RangeError('Particle cell selector exceeds its fixed atlas');
    if (values[4] < 1) instance.blendMode = 1;
    state.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      phase: 0,
      velocity: [0, 0, 0],
      position: [0, 0, 0],
      angles: [0, 0, 0],
      size: 0,
      depth: 0.5,
      angular: [0, 0, 0],
      matrix: identity(),
      quad: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    }));
    for (const [n, node] of state.particles.entries()) {
      const particle = instance.particle(n);
      uv(
        particle,
        ...cells[cellCount ? host.rand() % cellCount : 0],
        cellCount ? 0.5 : 1,
        cellCount ? 0.5 : 1,
      );
      node.position = [values[0], values[1], 0];
      const size = f(values[2] / 1000);
      node.size = f(f(host.frand() * size) + size);
      trailOpacity(particle, 0);
      const degrees = f(f(360 / instance.count) * n),
        radians = f(integer(f(host.Deg2Rad(degrees) * 100)) / 100),
        cosine = host.cos(radians),
        sine = host.sin(radians);
      node.velocity = [f(f(cosine * 0) - sine), f(cosine + f(sine * 0)), node.depth];
      host.VecNormalize(node.velocity);
      const speed = f(f(host.frand() * values[3]) + f(values[3] * 0.5));
      node.velocity = [
        f(node.velocity[0] * speed),
        f(node.velocity[1] * speed),
        f(f(speed * 3) * node.velocity[2]),
      ];
      node.angles = Array.from({ length: 3 }, () => f(host.frand() * f(Math.PI)));
      node.angular = Array.from({ length: 3 }, () => f(f(host.frand() * f(0.3)) + f(0.3)));
      for (let axis = 0; axis < 3; axis++)
        if (host.rand() & 1) node.angles[axis] = f(-node.angles[axis]);
      node.matrix[12] = f(node.matrix[12] + node.position[0]);
      node.matrix[13] = f(node.position[1] + node.matrix[13]);
      node.matrix[14] = f(node.position[2] + node.matrix[14]);
      const x = f(parameters.width * 0.5),
        y = f(parameters.height * 0.5);
      node.quad = [-x, -y, 0, x, -y, 0, -x, y, 0, x, y, 0];
      transform(particle, node, true);
    }
  },
  exec(instance) {
    const { state, parameters, host } = instance,
      values = parameters.values,
      step = delta(instance);
    for (const [n, node] of state.particles.entries()) {
      const particle = instance.particle(n);
      if (node.phase < 3) {
        for (let axis = 0; axis < 3; axis++) {
          node.position[axis] = f(
            (node.phase ? f(node.velocity[axis] * f(0.3)) : node.velocity[axis]) +
              node.position[axis],
          );
          node.angles[axis] = f(
            (node.phase ? f(node.angular[axis] * 0.5) : node.angular[axis]) + node.angles[axis],
          );
        }
        if (node.phase === 2) {
          trailOpacity(
            particle,
            host.LinearInt(f(node.mark), 0, values[7], values[8], f(node.tick)),
          );
          if (node.tick > values[8]) {
            node.phase = 3;
            node.mark = node.tick;
            trailOpacity(particle, 0);
          }
        } else {
          trailOpacity(particle, f(191 + f(64 * values[4])));
          if (node.tick > values[node.phase ? 7 : 6]) {
            node.phase++;
            node.mark = particle.vertices[0].color >>> 24;
          }
        }
      }
      let matrix = identity();
      for (const [axis, angle] of node.angles.entries())
        matrix = rotate(matrix, ['x', 'y', 'z'][axis], angle);
      matrix[12] = f(matrix[12] + node.position[0]);
      matrix[13] = f(node.position[1] + matrix[13]);
      matrix[14] = f(node.position[2] + matrix[14]);
      node.matrix = multiply(scaling(node.size, node.size, 1), matrix);
      transform(particle, node);
      lighting(instance, particle);
      node.tick = (node.tick + step) | 0;
    }
  },
  stop() {},
  destruct(instance) {
    instance.state = {};
  },
};
