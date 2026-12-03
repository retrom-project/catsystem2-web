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

function scaledDirection(direction, size, distance, factor) {
  return direction.map((value) => f(f(f(value * size) * distance) * factor));
}

export const em_common = {
  name: 'em-common-js',
  apiVersion: 0x20001,
  init(instance) {
    const state = instance.state,
      values = instance.parameters.values,
      angle = integer(values[2]) !== 0 ? f(0.5) : f(-0.5),
      sin = f(Math.sin(angle)),
      cos = f(Math.cos(angle)),
      // The original in-place rotation uses the newly written X when updating Y.
      direction = [sin, f(f(sin * sin) - cos)],
      size = Math.max(f(0.001), f(values[3] / 100)),
      factor = instance.parameters.height > 256 ? 1 : 0.5;
    state.anchor = [values[0], values[1]];
    state.size = size;
    state.peak = scaledDirection(direction, size, 300, factor).map((value, index) =>
      f(value + state.anchor[index]),
    );
    state.end = scaledDirection(direction, size, 100, factor).map((value, index) =>
      f(value + state.anchor[index]),
    );
    state.durations = [integer(values[4]), integer(values[5])];
    state.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let index = 0; index < instance.count; index++) {
      const particle = instance.particle(index);
      centeredQuad(particle, instance.parameters.width, instance.parameters.height);
      particle.pos.set([state.anchor[0], state.anchor[1], 0]);
      particle.rot.z = angle;
      particle.scale.set([size, size, 1]);
      alpha(particle, 0);
    }
  },
  exec(instance) {
    const state = instance.state,
      host = instance.host,
      peakSize = f(state.size * f(1.3)),
      step = delta(instance),
      offset = anchorOffset(instance);
    for (let index = 0; index < instance.count; index++) {
      const particle = instance.particle(index),
        phase = state.particles[index],
        elapsed = f((phase.tick - phase.mark) | 0);
      if (phase.mode < 2) {
        const duration = f(state.durations[phase.mode]),
          start = phase.mode === 0 ? state.anchor : state.peak,
          end = phase.mode === 0 ? state.peak : state.end,
          fromSize = phase.mode === 0 ? state.size : peakSize,
          toSize = phase.mode === 0 ? peakSize : state.size;
        particle.pos.x = host.LinearInt(start[0], end[0], 0, duration, elapsed);
        particle.pos.y = host.LinearInt(start[1], end[1], 0, duration, elapsed);
        particle.scale.y = host.LinearInt(fromSize, toSize, 0, duration, elapsed);
        particle.scale.x = host.LinearInt(fromSize, toSize, 0, duration, elapsed);
        alphaByte(
          particle,
          integer(
            host.LinearInt(
              phase.mode === 0 ? 0 : 128,
              phase.mode === 0 ? 128 : 255,
              0,
              duration,
              elapsed,
            ),
          ) & 255,
        );
        if (elapsed > state.durations[phase.mode]) {
          phase.mode++;
          phase.mark = phase.tick;
        }
      } else {
        particle.pos.x = state.end[0];
        particle.pos.y = state.end[1];
      }
      particle.pos.x = f(particle.pos.x + offset[0]);
      particle.pos.y = f(particle.pos.y + offset[1]);
      phase.tick = (phase.tick + step) | 0;
    }
  },
};
