// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, uv } from './common.mjs';

const cells = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];
const palette = [0xdcdcdc, 0xff7878, 0x7878ff, 0x46ffff, 0x78ff78];
const pi = f(Math.PI);
function color(particle, red, green, blue, alpha) {
  const value =
    (((integer(alpha) & 255) << 24) |
      ((integer(red) & 255) << 16) |
      ((integer(green) & 255) << 8) |
      (integer(blue) & 255)) >>>
    0;
  for (const vertex of particle.vertices) vertex.color = value;
}
function opacity(particle, value) {
  for (const vertex of particle.vertices)
    vertex.color = ((vertex.color & 0xffffff) | ((integer(value) & 255) << 24)) >>> 0;
}

export const hanabi = {
  name: 'hanabi-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, host, parameters } = instance,
      values = parameters.values;
    const cellCount = integer(values[5]) >>> 0;
    if (cellCount > cells.length)
      throw new RangeError('PPI hanabi cell count exceeds its native UV table');
    state.particles = [];
    for (let n = 0; n < instance.count; n++) {
      const particle = instance.particle(n),
        cell = cellCount ? host.rand() % cellCount : 0;
      uv(particle, ...cells[cell], cellCount ? 0.5 : 1, cellCount ? 0.5 : 1);
      particle.pos.set([values[0], values[1], 0]);
      const scale = f(f(host.frand() * f(values[2] / 100)) + f(values[2] / 100));
      particle.scale.set([scale, scale, 1]);
      particle.rot.z = f(host.frand() * pi);
      const tint = palette[host.rand() % palette.length];
      for (const vertex of particle.vertices) vertex.color = tint;
      particle.base.x = f(parameters.width * 0.5);
      particle.base.y = f(parameters.height * 0.5);
      const duration = f(f(host.frand() * values[6]) + f(values[6] * 0.5));
      const radians = host.Deg2Rad(f(f(360 / instance.count) * n));
      const quantized = f(Math.trunc(f(radians * 100)) / 100);
      const cosine = host.cos(quantized),
        sine = host.sin(quantized);
      const velocity = [f(cosine * 0 - sine), f(cosine + sine * 0), 0];
      host.VecNormalize(velocity);
      const speed = f(f(host.frand() * values[3]) + f(0.001));
      velocity[0] = f(velocity[0] * speed);
      velocity[1] = f(velocity[1] * speed);
      let spin = f(host.frand() / 5);
      if (host.rand() & 1) spin = f(-spin);
      state.particles.push({ tick: 0, mark: 0, phase: 0, velocity, spin, scale, duration, tint });
      particle.pos.x = f(f(velocity[0] * 10) + particle.pos.x);
      particle.pos.y = f(f(velocity[1] * 10) + particle.pos.y);
    }
  },
  exec(instance) {
    const { state, host, parameters } = instance,
      step = delta(instance);
    for (let n = 0; n < instance.count; n++) {
      const node = state.particles[n],
        particle = instance.particle(n),
        phase = node.phase;
      const elapsed = (node.tick - node.mark) | 0;
      const channels = [node.tint & 255, (node.tint >>> 8) & 255, (node.tint >>> 16) & 255];
      const mix = (from, to, end = node.duration) => host.LinearInt(from, to, 0, end, f(elapsed));
      if (phase === 0) {
        particle.pos.x = f(f(node.velocity[0] * 4) + particle.pos.x);
        particle.pos.y = f(f(node.velocity[1] * 4) + particle.pos.y);
        particle.pos.z = f(f(node.velocity[2] * f(1.01)) + particle.pos.z);
        particle.scale.x = f(particle.scale.x * f(0.7));
        particle.scale.y = f(particle.scale.y * f(0.7));
        const rgb = channels.map((value) => mix(0, value));
        color(particle, ...rgb, mix(0, 255));
        if (elapsed > node.duration) {
          node.phase = 1;
          node.mark = node.tick;
        }
      } else if (phase >= 1 && phase <= 5) {
        node.velocity[1] = f(
          f((phase === 5 ? f(0.001) : f(0.0001)) * f(node.tick)) + node.velocity[1],
        );
        particle.pos.x = f(f(node.velocity[0] * f(0.9)) + particle.pos.x);
        particle.pos.y = f(f(node.velocity[1] * f(0.9)) + particle.pos.y);
        particle.pos.z = f(f(node.velocity[2] * (phase === 5 ? f(0.9) : f(0.98))) + particle.pos.z);
        if (phase === 1 || phase === 2) {
          const rgb = channels.map((value) => (phase === 1 ? mix(value, 255) : mix(255, value)));
          const alpha = particle.vertices[0].color >>> 24;
          color(particle, ...rgb, alpha);
          if (elapsed > node.duration) {
            node.phase++;
            node.mark = node.tick;
          }
        } else if (phase === 3 || phase === 4) {
          opacity(particle, phase === 3 ? mix(255, 128) : mix(128, 255));
          if (phase === 3 && node.tick > parameters.values[4]) {
            node.phase = 5;
            node.mark = node.tick;
          }
          if (elapsed > node.duration) {
            node.phase = phase === 3 ? 4 : 1;
            node.mark = node.tick;
          }
        } else {
          color(particle, ...channels.map((value) => mix(value, 0, 30)), mix(128, 0, 30));
          if (elapsed > 30) {
            particle.disp = 0;
            node.phase = 99;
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
