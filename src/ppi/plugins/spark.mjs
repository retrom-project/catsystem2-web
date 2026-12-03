// SPDX-License-Identifier: MPL-2.0
import { f, delta, uv } from './common.mjs';
import { addPoint, prepareSpline, sampleSpline, normalize } from './spline.mjs';
import { trailGroups, trailOpacity } from './trail.mjs';

const cells = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
];
function rotate(host, direction, degrees) {
  return [
    f(
      f(host.cos(host.Deg2Rad(degrees)) * direction[0]) -
        f(host.sin(host.Deg2Rad(degrees)) * direction[1]),
    ),
    f(
      f(host.cos(host.Deg2Rad(degrees)) * direction[1]) +
        f(host.sin(host.Deg2Rad(degrees)) * direction[0]),
    ),
  ];
}
function sparkDefinition(name, scaledTangents) {
  return {
    name,
    apiVersion: 0x20001,
    init(instance) {
      trailGroups(instance, 0);
      const { parameters, host, state } = instance,
        values = parameters.values;
      instance.module.shared.active ??= 1;
      for (let n = 0; n < instance.count; n++) {
        const particle = instance.particle(n),
          node = state.particles[n];
        particle.base.x = f(parameters.width * 0.5);
        particle.base.y = f(parameters.height * 0.5);
        uv(particle, ...cells[host.rand() % 3], 0.5, 0.5);
        const size = f(values[4] / 100),
          scale = f(f(host.frand() * size) + size);
        particle.scale.set([scale, scale, 1]);
        for (const vertex of particle.vertices) vertex.color = 0xffffff;
        particle.pos.set([f(f(f(host.frand() * 200) - 100) + values[1]), values[2], 0]);
        node.previous = Array.from(particle.pos);
        node.pathLimit = 20;
        addPoint(node.path, node.previous);
        const direction = [f(f(host.frand() * f(0.3)) - f(0.15)), f(-f(host.frand() + f(0.05))), 0];
        normalize(direction, ...direction, true);
        let length = f(f(host.frand() * values[3]) + values[3]);
        let point = direction.map((value, axis) => f(node.previous[axis] + f(length * value)));
        addPoint(node.path, point);
        node.direction = point.map((value, axis) => f(value - node.previous[axis]));
        normalize(node.direction, ...node.direction, true);
        for (let k = 0; k < 4; k++) {
          const minus = rotate(host, node.direction, -50),
            plus = rotate(host, node.direction, 50);
          const rangeX = host.sqrt(host.pow(f(plus[0] - minus[0]), 2));
          const x = f(f(f(host.frand() * rangeX) - f(rangeX * 0.5)) + node.direction[0]);
          const rangeY = host.sqrt(host.pow(f(plus[1] - minus[1]), 2));
          const y = f(f(f(host.frand() * rangeY) - f(rangeY * 0.5)) + node.direction[1]);
          normalize(direction, x, y, 0, true);
          length = f(f(host.frand() * values[3]) + values[3]);
          point = direction.map((value, axis) => f(f(length * value) + point[axis]));
          addPoint(node.path, point);
          if (!(host.rand() % 15)) break;
        }
        prepareSpline(node.path, values[0], scaledTangents ? f(values[0] * f(0.55)) : 400);
      }
    },
    exec(instance) {
      const { state, host, parameters, module } = instance,
        duration = parameters.values[0],
        step = delta(instance);
      if (!(host.rand() & 1)) module.shared.active++;
      module.shared.active = Math.min(module.shared.active, instance.count);
      // The native counter is retained but does not limit this callback's loop.
      for (let n = 0; n < instance.count; n++) {
        const node = state.particles[n],
          particle = instance.particle(n);
        if (node.phase === 0) {
          particle.pos.set(sampleSpline(node.path, f(node.tick)));
          particle.rot.z = f(host.frand() + particle.rot.z);
          trailOpacity(particle, 255);
          if (node.tick > host.round(f(duration * f(0.7)))) {
            node.phase = 1;
            node.mark = node.tick;
          }
        } else if (node.phase === 1) {
          const point = sampleSpline(node.path, f(node.tick));
          trailOpacity(particle, host.LinearInt(255, 0, f(node.mark), duration, f(node.tick)));
          particle.pos.set(point);
          if (node.tick > duration) {
            node.phase = 2;
            node.mark = node.tick;
          }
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
}
export const spark = sparkDefinition('spark-js', false);
export const spark_ex = sparkDefinition('spark-ex-js', true);
