// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity } from './common.mjs';

const TILT_X = f(1.8849557638168335);

function randomColor(host) {
  let r = 0,
    g = 0,
    b = 0;
  switch (host.rand() % 6) {
    case 0:
      b = (host.rand() % 76) + 180;
      break;
    case 1:
      g = (host.rand() % 76) + 180;
      break;
    case 2:
      r = (host.rand() % 76) + 180;
      break;
    case 3:
      b = (host.rand() % 76) + 180;
      g = (host.rand() % 76) + 180;
      break;
    case 4:
      b = (host.rand() % 76) + 180;
      r = (host.rand() % 76) + 180;
      break;
    case 5:
      g = (host.rand() % 76) + 180;
      r = (host.rand() % 76) + 180;
      break;
  }
  return (((r & 255) << 16) | ((g & 255) << 8) | (b & 255)) >>> 0;
}

function reset(instance, index) {
  const { host, state, parameters } = instance,
    node = state.particles[index],
    particle = instance.particle(index);
  particle.base.x = f(parameters.width * 0.5);
  particle.base.y = f(parameters.height * 0.5);
  particle.scale.set([f((host.frand() * 0.6 + 0.4) * state.scale), state.scale, 1]);
  const color = randomColor(host);
  for (const vertex of particle.vertices) vertex.color = color;
  particle.pos.x = f(f(host.frand() * 6000) - 3000);
  const yStart = f(2000 - f(host.frand() * 100));
  node.yStart = yStart;
  node.yEnd = f(yStart - 2200);
  particle.pos.y = yStart;
  particle.pos.z = -6000;
  particle.rot.x = TILT_X;
  node.vz = f(f(host.frand() * 0.5) + 4.5);
  node.maxAlpha = ((host.rand() % 80) + 50) | 0;
  node.tick = 0;
  node.phase = 0;
  node.totalLife = f((state.fadeIn + state.hold + state.fadeOut) | 0);
  node.previous.set(particle.pos);
}

// Warm-start phase checks are independent against node.tick, matching the reviewed binary.
function resetWarm(instance, index) {
  reset(instance, index);
  const { host, state } = instance,
    node = state.particles[index],
    particle = instance.particle(index);
  node.tick = integer(f(host.frand() * f((state.fadeIn + state.hold + state.fadeOut) | 0)));
  if (node.tick > state.fadeIn) {
    node.phase = (node.phase + 1) | 0;
    node.mark = (node.mark + state.fadeIn) | 0;
    opacity(particle, node.maxAlpha);
  }
  if (node.tick > state.hold) {
    node.phase = (node.phase + 1) | 0;
    node.mark = (node.mark + state.hold) | 0;
  }
  particle.pos.y = host.LinearInt(node.yStart, node.yEnd, 0, node.totalLife, f(node.tick));
  particle.pos.z = f(f(f(node.tick) * node.vz) + particle.pos.z);
}

export const square = {
  name: 'square-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters } = instance;
    if (state.particles) return;
    const values = parameters.values,
      rawScale = f(values[0] / 100);
    state.scale = rawScale < f(0.01) ? f(0.01) : rawScale;
    state.fadeIn = Math.max(0, integer(values[1]));
    state.hold = Math.max(0, integer(values[2]));
    state.fadeOut = Math.max(0, integer(values[3]));
    state.interval = 1;
    state.emitStep = 1;
    state.warmStart = 1;
    state.shiftX = 0;
    state.shiftY = 0;
    state.zoom = 0;
    state.zoomTag = 0;
    state.active = instance.count;
    state.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      phase: 0,
      vz: 0,
      maxAlpha: 0,
      totalLife: 0,
      yStart: 0,
      yEnd: 0,
      previous: new Float32Array(3),
    }));
    for (let n = 0; n < state.active; n++) resetWarm(instance, n);
  },
  exec(instance) {
    const { state, host, parameters } = instance,
      values = parameters.values,
      step = delta(instance);
    if (values[7] !== f(state.zoomTag)) {
      state.shiftX = values[4];
      state.shiftY = values[5];
      state.zoom = f(values[6] / 100);
      for (let n = 0; n < state.active; n++) {
        const particle = instance.particle(n);
        particle.pos.x = f(particle.pos.x - state.shiftX);
        particle.pos.y = f(particle.pos.y - state.shiftY);
        particle.pos.x = f(state.zoom * particle.pos.x);
        particle.pos.y = f(particle.pos.y * state.zoom);
        particle.scale.x = f(particle.scale.x * state.zoom);
        particle.scale.y = f(particle.scale.y * state.zoom);
      }
      state.zoomTag = integer(values[7]);
    }
    if (host.rand() % state.interval === 0) state.active = (state.active + state.emitStep) >>> 0;
    if (state.active > instance.count) state.active = instance.count;
    for (let n = 0; n < state.active; n++) {
      const node = state.particles[n],
        particle = instance.particle(n);
      if (node.phase === 0) {
        particle.pos.y = host.LinearInt(node.yStart, node.yEnd, 0, node.totalLife, f(node.tick));
        particle.pos.z = f(node.vz + particle.pos.z);
        opacity(particle, host.LinearInt(0, f(node.maxAlpha), 0, f(state.fadeIn), f(node.tick)));
        if (node.tick > state.fadeIn) {
          node.phase = 1;
          node.mark = node.tick;
        }
      } else if (node.phase === 1) {
        const elapsed = (node.tick - node.mark) | 0;
        particle.pos.y = host.LinearInt(node.yStart, node.yEnd, 0, node.totalLife, f(node.tick));
        particle.pos.z = f(node.vz + particle.pos.z);
        if (elapsed > state.hold) {
          node.phase = 2;
          node.mark = node.tick;
        }
      } else if (node.phase === 2) {
        const elapsed = (node.tick - node.mark) | 0;
        particle.pos.y = host.LinearInt(node.yStart, node.yEnd, 0, node.totalLife, f(node.tick));
        particle.pos.z = f(node.vz + particle.pos.z);
        opacity(particle, host.LinearInt(f(node.maxAlpha), 0, 0, f(state.fadeOut), f(elapsed)));
        if (elapsed > state.fadeOut) {
          node.phase = 3;
          node.mark = node.tick;
        }
      } else {
        reset(instance, n);
      }
      node.previous.set(particle.pos);
      node.tick = (node.tick + step) | 0;
    }
  },
  stop() {},
  destruct(instance) {
    instance.state = {};
  },
};
