// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, centeredQuad, anchorOffset } from './common.mjs';

function alphaByte(particle, value) {
  for (const vertex of particle.vertices)
    vertex.color = ((vertex.color & 0xffffff) | (value << 24)) >>> 0;
}

export const em_notice = {
  name: 'em-notice-js',
  apiVersion: 0x20001,
  init(instance) {
    const values = instance.parameters.values,
      state = instance.state;
    state.anchor = [values[0], values[1]];
    state.durations = Array.from({ length: 5 }, (_, index) => integer(values[index + 4]));
    const orientation = integer(values[2]),
      size = Math.max(f(0.001), f(values[3] / 100));
    state.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let index = 0; index < instance.count; index++) {
      const particle = instance.particle(index);
      centeredQuad(particle, instance.parameters.width, instance.parameters.height);
      if (orientation !== 0) for (const vertex of particle.vertices) vertex.x = f(-vertex.x);
      particle.pos.set([state.anchor[0], state.anchor[1], 0]);
      particle.scale.set([size, size, 1]);
      alpha(particle, 0);
    }
  },
  exec(instance) {
    const state = instance.state,
      step = delta(instance),
      offset = anchorOffset(instance);
    for (let index = 0; index < instance.count; index++) {
      const particle = instance.particle(index),
        phase = state.particles[index],
        elapsed = (phase.tick - phase.mark) | 0;
      particle.pos.x = f(state.anchor[0] + offset[0]);
      particle.pos.y = f(state.anchor[1] + offset[1]);
      if (phase.mode < 5) {
        alphaByte(particle, phase.mode % 2 === 0 ? 255 : 0);
        if (elapsed > state.durations[phase.mode]) {
          phase.mode++;
          phase.mark = phase.tick;
        }
      }
      phase.tick = (phase.tick + step) | 0;
    }
  },
};
