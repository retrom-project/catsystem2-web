// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { normalize } from './mesh-math.mjs';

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

function resetWander(instance, index) {
  const { host, state, parameters } = instance,
    node = state.particles[index],
    particle = instance.particle(index);
  particle.base.x = f(parameters.width * 0.5);
  particle.base.y = f(parameters.height * 0.5);
  const scale = f((host.frand() * 0.1 + 0.9) * state.scale);
  particle.scale.set([scale, scale, 1]);
  alpha(particle, 0);
  particle.pos.set([f(f(host.frand() * 1480) - 100), f(f(host.frand() * 920) - 100), 0]);
  node.tick = 0;
  node.phase = 0;
  node.previous.set(particle.pos);
  clearSpline(node.path);
  addPoint(node.path, particle.pos);
  const dx = f(f(host.frand() * state.xRange) - state.xOffset),
    dy =
      state.orientation === 1
        ? f(f(f(host.frand() * state.yRange) + f(0.05)) * -1)
        : state.orientation === 2
          ? f(f(host.frand() * state.yRange) - f(state.yRange * 0.5))
          : f(f(host.frand() * state.yRange) + f(0.05)),
    direction = normalize([dx, dy, 0]),
    stepDistance = f(f(host.frand() * state.distance) + state.distance);
  let cursor = [
    f(particle.pos.x + f(stepDistance * direction[0])),
    f(particle.pos.y + f(stepDistance * direction[1])),
    f(particle.pos.z + f(stepDistance * direction[2])),
  ];
  addPoint(node.path, cursor);
  const heading = normalize([
    f(cursor[0] - particle.pos.x),
    f(cursor[1] - particle.pos.y),
    f(cursor[2] - particle.pos.z),
  ]);
  for (let k = 0; k < 4; k++) {
    const minusX = f(
        f(host.cos(host.Deg2Rad(-360)) * heading[0]) - f(host.sin(host.Deg2Rad(-360)) * heading[1]),
      ),
      minusY = f(
        f(host.cos(host.Deg2Rad(-360)) * heading[1]) + f(host.sin(host.Deg2Rad(-360)) * heading[0]),
      ),
      plusX = f(
        f(host.cos(host.Deg2Rad(360)) * heading[0]) - f(host.sin(host.Deg2Rad(360)) * heading[1]),
      ),
      plusY = f(
        f(host.cos(host.Deg2Rad(360)) * heading[1]) + f(host.sin(host.Deg2Rad(360)) * heading[0]),
      ),
      widthX = host.sqrt(host.pow(f(plusX - minusX), 2)),
      nextX = f(f(f(host.frand() * widthX) - f(widthX * 0.5)) + heading[0]),
      widthY = host.sqrt(host.pow(f(plusY - minusY), 2)),
      nextY = f(f(f(host.frand() * widthY) - f(widthY * 0.5)) + heading[1]),
      next = normalize([nextX, nextY, 0]),
      speed = f(f(host.frand() * state.distance) + state.distance);
    cursor = [
      f(cursor[0] + f(speed * next[0])),
      f(cursor[1] + f(speed * next[1])),
      f(cursor[2] + f(speed * next[2])),
    ];
    addPoint(node.path, cursor);
    if (host.rand() % 15 === 0) break;
  }
  prepareSpline(node.path, f((state.fadeIn + state.hold + state.fadeOut) | 0), state.tangent);
}

// Warm-start phase checks are independent against node.tick, matching the reviewed binary.
function resetWarm(instance, index) {
  resetWander(instance, index);
  const { host, state } = instance,
    node = state.particles[index],
    particle = instance.particle(index);
  node.tick = integer(f(host.frand() * f((state.fadeIn + state.hold + state.fadeOut) | 0)));
  if (node.tick > state.fadeIn) {
    node.phase = (node.phase + 1) | 0;
    node.mark = (node.mark + state.fadeIn) | 0;
    opacity(particle, 255);
  }
  if (node.tick > state.hold) {
    node.phase = (node.phase + 1) | 0;
    node.mark = (node.mark + state.hold) | 0;
  }
}

export const dust_wander = {
  name: 'dust-wander-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters } = instance,
      values = parameters.values,
      rawScale = f(values[4] / 100);
    state.scale = rawScale < f(0.01) ? f(0.01) : rawScale;
    state.distance = values[5];
    state.tangent = f(values[5] * f(1.25));
    state.fadeIn = Math.max(0, integer(values[6]));
    state.hold = Math.max(0, integer(values[7]));
    state.fadeOut = Math.max(0, integer(values[8]));
    state.xOffset = f(values[9] / 100);
    state.xRange = f(values[10] / 100);
    state.orientation = integer(values[11]);
    state.yRange = f(values[12] / 100);
    state.frequency = Math.max(1, Math.min(60, (61 - integer(values[13])) | 0));
    state.batch = integer(values[14]);
    state.warm = integer(values[15]);
    instance.blendMode = 1;
    state.active = state.warm ? instance.count >>> 1 : 1;
    state.particles = Array.from({ length: instance.count }, () => ({
      tick: 0,
      mark: 0,
      phase: 0,
      path: spline(),
      previous: new Float32Array(3),
    }));
    if (state.warm) {
      for (let n = 0; n < state.active; n++) resetWarm(instance, n);
      for (let n = state.active; n < instance.count; n++) resetWander(instance, n);
    } else {
      for (let n = 0; n < instance.count; n++) resetWander(instance, n);
    }
  },
  exec(instance) {
    const { state, host } = instance,
      step = delta(instance);
    if (host.rand() % state.frequency === 0) state.active = (state.active + state.batch) >>> 0;
    state.active = Math.min(state.active, instance.count);
    for (let n = 0; n < state.active; n++) {
      const node = state.particles[n],
        particle = instance.particle(n);
      if (node.phase === 0) {
        particle.pos.set(sampleSpline(node.path, f(node.tick)));
        opacity(particle, host.LinearInt(0, 255, 0, f(state.fadeIn), f(node.tick)));
        if (node.tick > state.fadeIn) {
          node.phase = 1;
          node.mark = node.tick;
        }
      } else if (node.phase === 1) {
        const elapsed = (node.tick - node.mark) | 0;
        particle.pos.set(sampleSpline(node.path, f(node.tick)));
        if (elapsed > state.hold) {
          node.phase = 2;
          node.mark = node.tick;
        }
      } else if (node.phase === 2) {
        const elapsed = (node.tick - node.mark) | 0;
        particle.pos.set(sampleSpline(node.path, f(node.tick)));
        opacity(particle, host.LinearInt(255, 0, 0, f(state.fadeOut), f(elapsed)));
        if (elapsed > state.fadeOut) {
          node.phase = 3;
          node.mark = node.tick;
        }
      } else {
        resetWander(instance, n);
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
