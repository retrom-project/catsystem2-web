// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, centeredQuad, anchorOffset } from './common.mjs';

function alphaByte(particle, value) {
  for (const vertex of particle.vertices)
    vertex.color = ((vertex.color & 0xffffff) | (value << 24)) >>> 0;
}

function initFlippedSprite(instance, initialScale, durationCount) {
  const values = instance.parameters.values,
    state = instance.state;
  state.anchor = [values[0], values[1]];
  state.orientation = integer(values[2]);
  state.size = Math.max(f(0.001), f(values[3] / 100));
  state.factor = instance.parameters.height > 256 ? 1 : 0.5;
  state.durations = Array.from({ length: durationCount }, (_, index) => integer(values[index + 4]));
  state.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
  for (let index = 0; index < instance.count; index++) {
    const particle = instance.particle(index);
    centeredQuad(particle, instance.parameters.width, instance.parameters.height);
    if (state.orientation !== 0) for (const vertex of particle.vertices) vertex.x = f(-vertex.x);
    particle.pos.set([state.anchor[0], state.anchor[1], 0]);
    particle.scale.set([f(state.size * initialScale), f(state.size * initialScale), 1]);
    alpha(particle, 0);
  }
}

export const em_notice = {
  name: 'em-notice-js',
  apiVersion: 0x20001,
  init(instance) {
    initFlippedSprite(instance, 1, 5);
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

export const em_suprise = {
  name: 'em-suprise-js',
  apiVersion: 0x20001,
  init(instance) {
    initFlippedSprite(instance, 3, 2);
  },
  exec(instance) {
    const state = instance.state,
      host = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    for (let index = 0; index < instance.count; index++) {
      const particle = instance.particle(index),
        phase = state.particles[index],
        elapsed = (phase.tick - phase.mark) | 0;
      particle.pos.x = state.anchor[0];
      particle.pos.y = state.anchor[1];
      if (phase.mode === 0) {
        const duration = f(state.durations[0]),
          angle = host.LinearInt(0, f(Math.PI * 4), 0, duration, f(elapsed));
        particle.rot.z = state.orientation === 1 ? f(angle * -1) : angle;
        particle.scale.y = host.LinearInt(f(state.size * 3), state.size, 0, duration, f(elapsed));
        particle.scale.x = host.LinearInt(f(state.size * 3), state.size, 0, duration, f(elapsed));
        alphaByte(particle, integer(host.LinearInt(0, 255, 0, duration, f(elapsed))) & 255);
        if (elapsed > state.durations[0]) {
          phase.mode = 1;
          phase.mark = phase.tick;
          particle.rot.z = 0;
        }
      } else if (phase.mode === 1) {
        const amplitude = host.LinearInt(
            f(f(state.size * 35) * state.factor),
            0,
            0,
            f(state.durations[1]),
            f(elapsed),
          ),
          corner = elapsed % 4;
        if (corner >= 0 && corner <= 3) {
          particle.pos.x = f(
            state.anchor[0] + (corner === 0 || corner === 3 ? -amplitude : amplitude),
          );
          particle.pos.y = f(
            state.anchor[1] + (corner === 0 || corner === 2 ? -amplitude : amplitude),
          );
        }
        if (elapsed > state.durations[1]) {
          phase.mode = 10;
          phase.mark = phase.tick;
        }
      }
      particle.pos.x = f(particle.pos.x + offset[0]);
      particle.pos.y = f(particle.pos.y + offset[1]);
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

function atlasQuarter(particle, column, flipX, flipY = false) {
  for (const [index, vertex] of particle.vertices.entries()) {
    vertex.u = f(column + ((index % 2 === 0) === flipX ? 0.5 : 0));
    vertex.v = index < 2 === flipY ? 0.5 : 0;
  }
}

export const em_dis = {
  name: 'em-dis-js',
  apiVersion: 0x20001,
  init(instance) {
    const state = instance.state,
      values = instance.parameters.values;
    state.anchor = [values[0], values[1]];
    state.orientation = integer(values[2]) !== 0;
    state.size = Math.max(f(0.001), f(values[3] / 100));
    state.durations = Array.from({ length: 4 }, (_, n) => integer(values[n + 4]));
    state.particles = Array.from({ length: instance.count }, (_, index) => {
      const angle = f(state.orientation ? 0.7 : -0.7),
        quantized = f(integer(f(angle * 1000)) / 1000),
        direction = [f(Math.sin(quantized)), f(-f(Math.cos(quantized)))],
        peak = direction.map((value, n) => f(f(f(value * state.size) * 50) + state.anchor[n])),
        particle = instance.particle(index);
      particle.base.x = f(instance.parameters.width * 0.5);
      particle.base.y = f(instance.parameters.height * 0.5);
      atlasQuarter(particle, index === 0 ? 0 : 0.5, state.orientation);
      particle.pos.set([...state.anchor, 0]);
      particle.scale.set([state.size, state.size, 1]);
      alpha(particle, 0);
      return { tick: 0, mark: 0, mode: 0, peak, held: [0, 0] };
    });
  },
  exec(instance) {
    const state = instance.state,
      host = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    for (let index = 0; index < instance.count; index++) {
      const particle = instance.particle(index),
        phase = state.particles[index],
        elapsed = (phase.tick - phase.mark) | 0;
      if (phase.mode === 0 || phase.mode === 1) {
        const first = phase.mode === 0,
          duration = f(state.durations[phase.mode]);
        particle.pos.x = host.LinearInt(
          first ? state.anchor[0] : phase.peak[0],
          first ? phase.peak[0] : state.anchor[0],
          0,
          duration,
          f(elapsed),
        );
        particle.pos.y = host.LinearInt(
          first ? state.anchor[1] : phase.peak[1],
          first ? phase.peak[1] : state.anchor[1],
          0,
          duration,
          f(elapsed),
        );
        particle.scale.x = particle.scale.y = host.LinearInt(
          first ? state.size : f(state.size * f(1.2)),
          first ? f(state.size * f(1.2)) : state.size,
          0,
          duration,
          f(elapsed),
        );
        alphaByte(
          particle,
          integer(host.LinearInt(first ? 0 : 190, first ? 190 : 255, 0, duration, f(elapsed))) &
            255,
        );
        if (elapsed > state.durations[phase.mode]) {
          phase.mode++;
          phase.mark = phase.tick;
        }
      } else if (phase.mode === 2) {
        phase.held = [...state.anchor];
        if (index === 1) {
          phase.held = state.anchor.map((value) => f(f(f(f(host.frand()) * 6) - 3) + value));
          host.frand();
          particle.rot.z = f(host.frand() * f(Math.PI * 2));
          const flip = host.rand() & 3;
          atlasQuarter(particle, 0.5, (flip & 1) !== 0, (flip & 2) !== 0);
        }
        particle.pos.x = phase.held[0];
        particle.pos.y = phase.held[1];
        phase.mode = 3;
        phase.mark = phase.tick;
      } else if (phase.mode === 3) {
        particle.pos.x = phase.held[0];
        particle.pos.y = phase.held[1];
        if (elapsed > state.durations[3]) {
          phase.mode = 2;
          phase.mark = phase.tick;
        }
      } else {
        particle.pos.x = state.anchor[0];
        particle.pos.y = state.anchor[1];
      }
      particle.pos.x = f(particle.pos.x + offset[0]);
      particle.pos.y = f(particle.pos.y + offset[1]);
      phase.tick = (phase.tick + step) | 0;
    }
  },
};

export const em_exclamation = {
  name: 'em-exclamation-js',
  apiVersion: 0x20001,
  init(instance) {
    const state = instance.state,
      values = instance.parameters.values,
      angle = f(integer(values[2]) !== 0 ? 0.4 : -0.4),
      quantized = f(integer(f(angle * 1000)) / 1000),
      sin = f(Math.sin(quantized)),
      cos = f(Math.cos(quantized)),
      direction = [sin, f(f(sin * sin) - cos)];
    state.anchor = [values[0], values[1]];
    state.size = Math.max(f(0.001), f(values[3] / 100));
    state.peak = direction.map((value, n) => f(f(value * 100) + state.anchor[n]));
    state.end = direction.map((value, n) => f(f(value * 40) + state.anchor[n]));
    state.durations = Array.from({ length: 5 }, (_, n) => integer(values[n + 4]));
    state.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let n = 0; n < instance.count; n++) {
      const particle = instance.particle(n);
      centeredQuad(particle, instance.parameters.width, instance.parameters.height);
      particle.pos.set([...state.anchor, 0]);
      particle.scale.set([state.size, state.size, 1]);
      particle.rot.z = angle;
      alpha(particle, 0);
    }
  },
  exec(instance) {
    const state = instance.state,
      host = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance),
      S = state.size,
      d = state.durations;
    for (let n = 0; n < instance.count; n++) {
      const p = instance.particle(n),
        v = state.particles[n],
        elapsed = (v.tick - v.mark) | 0,
        t = f(elapsed);
      if (v.mode < 3) {
        const mode = v.mode,
          from = mode === 1 ? state.peak : state.anchor,
          to = mode === 0 ? state.peak : mode === 1 ? state.anchor : state.end,
          positionDuration = f(d[mode === 2 ? 0 : mode]),
          scaleDuration = f(d[mode]);
        p.pos.x = host.LinearInt(from[0], to[0], 0, positionDuration, t);
        p.pos.y = host.LinearInt(from[1], to[1], 0, positionDuration, t);
        p.scale.y = host.LinearInt(
          mode === 0 ? S : mode === 1 ? f(S * 1.5) : f(S * 0.5),
          mode === 0 ? f(S * 1.5) : mode === 1 ? f(S * 0.5) : S,
          0,
          scaleDuration,
          t,
        );
        p.scale.x = host.LinearInt(
          mode === 0 ? S : mode === 1 ? f(S * 0.6) : f(S * f(1.8)),
          mode === 0 ? f(S * f(0.6)) : mode === 1 ? f(S * f(1.8)) : S,
          0,
          scaleDuration,
          t,
        );
        if (mode < 2)
          alphaByte(
            p,
            integer(
              host.LinearInt(mode === 0 ? 0 : 128, mode === 0 ? 128 : 255, 0, scaleDuration, t),
            ) & 255,
          );
        if (elapsed > d[mode]) {
          v.mode++;
          v.mark = v.tick;
        }
      } else {
        p.pos.x = state.end[0];
        p.pos.y = state.end[1];
        if (v.mode === 3) {
          if (elapsed > d[4]) {
            v.mode = 4;
            v.mark = v.tick;
          }
        } else if (v.mode === 4) {
          p.rot.y = f(p.rot.y + f(host.sin(f(f(f(Math.PI) / f(d[4])) * t)) * 0.5));
          if (elapsed > d[3]) {
            v.mode = 3;
            v.mark = v.tick;
            p.rot.y = 0;
          }
        }
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
  },
};
