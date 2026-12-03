// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity } from './common.mjs';
import { clearSpline, addPoint, prepareSpline, sampleSpline, normalize } from './spline.mjs';
import { trailGroups } from './trail.mjs';

const palette = [0xf0f0f0, 0xffff6e, 0xff6eff, 0x6effff, 0xff6e6e, 0x6eff6e, 0x6e6eff];
function localRand(instance) {
  const shared = instance.module.shared;
  shared.crtSeed = (Math.imul(shared.crtSeed ?? 1, 214013) + 2531011) >>> 0;
  return (shared.crtSeed >>> 16) & 32767;
}
function rotated(host, vector, degrees) {
  return [
    f(
      f(host.cos(host.Deg2Rad(degrees)) * vector[0]) -
        f(host.sin(host.Deg2Rad(degrees)) * vector[1]),
    ),
    f(
      f(host.cos(host.Deg2Rad(degrees)) * vector[1]) +
        f(host.sin(host.Deg2Rad(degrees)) * vector[0]),
    ),
  ];
}
function reset(instance, group) {
  const { state, parameters, host } = instance,
    node = state.particles[group.head],
    particle = instance.particle(group.head);
  particle.base.x = f(parameters.width * 0.5);
  particle.base.y = f(parameters.height * 0.5);
  const scale = f(f(host.frand() * f(0.05)) + state.scale);
  particle.scale.set([scale, scale, 1]);
  const tint = palette[host.rand() % palette.length];
  for (const vertex of particle.vertices) vertex.color = tint;
  particle.pos.set([f(host.frand() * 1280), -50, f(host.frand() * 100)]);
  particle.rot.set(Array.from({ length: 3 }, () => f(host.frand() * f(Math.PI))));
  node.tick = 0;
  node.phase = 0;
  node.previous = Array.from(particle.pos);
  clearSpline(node.path);
  node.pathLimit = 20;
  addPoint(node.path, particle.pos);
  const direction = normalize([0, 0, 0], f(host.frand() - 0.5), host.frand(), 0, true),
    distance = f(f((localRand(instance) % 500) / 10) + 50),
    point = Array.from(particle.pos, (value, axis) => f(value + f(direction[axis] * distance)));
  addPoint(node.path, point);
  node.direction = normalize(
    [0, 0, 0],
    ...point.map((value, axis) => f(value - particle.pos[axis])),
    true,
  );
  for (let k = 0; k < 12; k++) {
    const lo = rotated(host, node.direction, -10),
      hi = rotated(host, node.direction, 10),
      range = lo.map((value, axis) => host.sqrt(host.pow(f(hi[axis] - value), 2))),
      vector = normalize(
        [0, 0, 0],
        ...range.map((value, axis) =>
          f(node.direction[axis] + f(f(host.frand() * value) - f(value * 0.5))),
        ),
        0,
        true,
      ),
      length = f(f((host.rand() % 500) / 10) + 50);
    for (let axis = 0; axis < 3; axis++) point[axis] = f(point[axis] + f(length * vector[axis]));
    addPoint(node.path, point);
  }
  prepareSpline(node.path, f(state.life), 50);
  for (const n of group.tails) {
    const tail = instance.particle(n),
      tailNode = state.particles[n];
    tailNode.tick = 0;
    tailNode.phase = 0;
    tail.pos.set(particle.pos);
    for (let k = 0; k < 4; k++) tail.vertices[k].color = particle.vertices[k].color;
  }
}
function tails(instance, group) {
  const { state, host } = instance,
    node = state.particles[group.head],
    particle = instance.particle(group.head);
  if (node.phase === 0) {
    for (const n of group.tails) {
      const tailNode = state.particles[n];
      if (tailNode.phase) continue;
      const tail = instance.particle(n),
        vector = Array.from(particle.pos, (value, axis) => f(value - node.previous[axis]));
      const lengthSquared = f(
        f(f(vector[0] * vector[0]) + f(vector[1] * vector[1])) + f(vector[2] * vector[2]),
      );
      if (host.sqrt(lengthSquared) === 0) tail.pos.set(particle.pos);
      else {
        host.VecNormalize(vector);
        host.acos(f(f(f(vector[0] * 0) + vector[1]) + f(vector[2] * 0)));
        tail.rot.set(particle.rot);
        host.VecGetDistance(particle.pos, node.previous);
        tail.pos.set(
          Array.from(particle.pos, (value, axis) => f(f(value + node.previous[axis]) * 0.5)),
        );
      }
      tail.base.set(particle.base);
      tail.scale.set(particle.scale);
      tailNode.phase = 1;
      break;
    }
  }
  for (const n of group.tails) {
    const tailNode = state.particles[n];
    if (!tailNode.phase) continue;
    opacity(
      instance.particle(n),
      host.LinearInt(255, 0, 0, f(group.tails.length), f(tailNode.tick)),
    );
    tailNode.tick = (tailNode.tick + 1) | 0;
    if (tailNode.tick >>> 0 >= group.tails.length) {
      tailNode.tick = 0;
      tailNode.phase = 0;
    }
  }
}
export const paper = {
  name: 'paper-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters } = instance,
      values = parameters.values;
    trailGroups(instance, integer(values[0]) >>> 0);
    state.life = integer(values[1]);
    state.scale = f(values[2] / 100);
    state.frequency = Math.max(1, Math.min(60, (61 - integer(values[3])) | 0));
    state.batch = integer(values[4]);
    state.repeat = integer(values[6]);
    state.warm = integer(values[5]);
    state.active = state.warm ? state.groups.length >> 1 : 0;
    for (const group of state.groups) {
      reset(instance, group);
      if (group.head < state.active)
        state.particles[group.head].tick = integer(f(instance.host.frand() * f(state.life)));
    }
  },
  exec(instance) {
    const { state, host } = instance,
      step = delta(instance);
    if (host.rand() % state.frequency === 0) state.active = (state.active + state.batch) | 0;
    state.active = Math.min(state.groups.length, state.active);
    for (let n = 0; n < state.active; n++) {
      const group = state.groups[n],
        node = state.particles[group.head],
        particle = instance.particle(group.head);
      if (node.phase === 0 || node.phase === 1) {
        particle.pos.set(sampleSpline(node.path, f(node.tick)));
        opacity(
          particle,
          node.phase === 0
            ? 255
            : host.LinearInt(255, 0, f(node.mark), f(state.life), f(node.tick)),
        );
        for (let axis = 0; axis < 3; axis++)
          particle.rot[axis] = f(f(host.frand() / 10) + particle.rot[axis]);
        if (node.phase === 0 && node.tick > host.round(f(f(state.life) * f(0.9)))) {
          node.phase = 1;
          node.mark = node.tick;
        } else if (node.phase === 1 && node.tick > state.life) {
          node.phase = 2;
          node.mark = node.tick;
        }
      } else if (state.repeat) reset(instance, group);
      tails(instance, group);
      node.previous = Array.from(particle.pos);
      node.tick = (node.tick + step) | 0;
    }
  },
};
