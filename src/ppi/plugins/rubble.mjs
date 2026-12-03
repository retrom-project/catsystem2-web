// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv } from './common.mjs';
import { spline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups } from './trail.mjs';

function reset(instance, index) {
  const { state, parameters, host } = instance,
    node = state.particles[index],
    particle = instance.particle(index),
    tile = host.rand() & 3;
  uv(particle, (tile & 1) * 0.5, (tile >> 1) * 0.5, 0.5, 0.5);
  particle.base.x = f(parameters.width * 0.5);
  particle.base.y = f(parameters.height * 0.5);
  const half = f(state.scale * 0.5),
    size = f(f(host.frand() * half) + half);
  particle.scale.set([size, size, 1]);
  particle.pos.set(sampleSpline(state.launch, f(f(100 / instance.count) * index)));
  particle.rot.set([0, 0, 0]);
  for (const vertex of particle.vertices) vertex.color = 0xffffff;
  const sign = host.rand() & 1 ? 1 : -1;
  node.spin = f(f(f(host.frand() * f(0.02)) + f(0.02)) * sign);
  node.tick = 0;
  node.phase = 0;
  node.pathLimit = 20;
  addPoint(node.path, particle.pos);
  const x = f(f(f(host.frand() * 200) + 100) + particle.pos.x),
    y = f(particle.pos.y - f(f(host.frand() * 600) + 600)),
    depthSign = host.rand() & 1 ? 1 : -1,
    z = f(f(f(f(host.frand() * 50) + 50) * depthSign) + particle.pos.z);
  addPoint(node.path, [x, y, z]);
  const halfLife = f(state.life * 0.5),
    life = f(f(host.frand() * halfLife) + halfLife);
  prepareSpline(node.path, life, f(f(0.55) * life));
}
export const rubble = {
  name: 'rubble-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters } = instance,
      values = parameters.values;
    trailGroups(instance, 1);
    state.launch = spline();
    addPoint(state.launch, values.slice(0, 3));
    addPoint(state.launch, values.slice(3, 6));
    prepareSpline(state.launch, 100, 1);
    state.scale = f(values[6] / 100);
    state.life = values[7];
    state.batch = integer(values[8]);
    state.active = 0;
    for (let n = 0; n < instance.count; n++) reset(instance, n);
  },
  exec(instance) {
    const { state, host } = instance,
      step = delta(instance);
    state.active = Math.min((state.active + state.batch) >>> 0, instance.count);
    for (let n = 0; n < state.active; n++) {
      const node = state.particles[n],
        particle = instance.particle(n);
      if (node.phase === 0 || node.phase === 1) {
        particle.pos.set(sampleSpline(node.path, f(node.tick)));
        if (node.phase === 0) {
          particle.rot.z = f(particle.rot.z + node.spin);
          opacity(particle, host.LinearInt(0, 255, 0, f(node.path.duration / 10), f(node.tick)));
        }
        if (node.path.duration < node.tick) {
          if (node.phase === 1) opacity(particle, 0);
          node.phase = node.phase === 0 ? 3 : 2;
          node.mark = node.tick;
        }
      }
      node.tick = (node.tick + step) | 0;
    }
  },
};
