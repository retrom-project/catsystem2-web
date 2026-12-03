// SPDX-License-Identifier: MPL-2.0
import { f, delta, uv } from './common.mjs';
import { spline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';

function reset(instance, node, particle) {
  const { host, state, parameters } = instance;
  let cell = host.rand() % 10;
  if (cell > 3) cell = 0;
  uv(particle, (cell & 1) * 0.5, (cell >>> 1) * 0.5, 0.5, 0.5);
  particle.base.x = f(parameters.width * 0.5);
  particle.base.y = f(parameters.height * 0.5);
  const half = f(state.scale * 0.5),
    scale = f(f(host.frand() * half) + half);
  particle.scale.set([scale, scale, 1]);
  particle.pos.set([f(host.frand() * 1280), 900, f(host.frand() * 50)]);
  particle.rot.fill(0);
  for (const vertex of particle.vertices) vertex.color = 0xffffffff;
  const spinSign = host.rand() & 1 ? 1 : -1;
  node.spin = f(f(f(host.frand() * f(0.02)) + f(0.02)) * spinSign);
  node.tick = 0;
  node.phase = 0;
  addPoint(node.path, particle.pos);
  const sign = host.rand() & 1 ? 1 : -1,
    shift = f(f(f(host.frand() * 100) + 20) * sign);
  addPoint(node.path, [f(particle.pos.x + shift), f(f(host.frand() * 300) + 300), particle.pos.z]);
  addPoint(node.path, [f(f(particle.pos.x + shift) + shift), particle.pos.y, particle.pos.z]);
  const life = f((host.rand() % 60) + state.life);
  prepareSpline(node.path, life, f(life * f(0.55)));
}
export const dust = {
  name: 'dust-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters } = instance,
      values = parameters.values;
    state.x = values[0];
    state.y = values[1];
    state.scale = f(values[2] / 100);
    state.life = values[3];
    state.active = 0;
    state.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      phase: 0,
      spin: 0,
      path: spline(),
      pathLimit: 20,
    }));
    for (let n = 0; n < instance.count; n++)
      reset(instance, state.particles[n], instance.particle(n));
  },
  exec(instance) {
    const { state } = instance,
      step = delta(instance);
    for (let n = 0; n < instance.count; n++) {
      const node = state.particles[n],
        particle = instance.particle(n);
      if (node.phase === 0 || node.phase === 1) {
        particle.pos.set(sampleSpline(node.path, f(node.tick)));
        if (node.phase === 0) particle.rot.z = f(particle.rot.z + node.spin);
        if (node.path.duration < node.tick) {
          node.phase = node.phase === 0 ? 3 : 2;
          node.mark = node.tick;
        }
      }
      node.tick = (node.tick + step) | 0;
    }
  },
};
