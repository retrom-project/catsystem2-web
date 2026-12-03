// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv } from './common.mjs';
import { normalize, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups } from './trail.mjs';
import { randomWalkPath } from './random-walk.mjs';

function reset(instance, group) {
  const { host, parameters, state } = instance,
    node = state.particles[group.head],
    particle = instance.particle(group.head);
  particle.base.x = f(parameters.width * 0.5);
  particle.base.y = f(parameters.height * 0.5);
  const cell = host.rand() & 1;
  uv(particle, cell * 0.5, 0, 0.5, 0.5);
  const scale = f(f(f(host.frand() * state.scale) * f(0.6)) + f(state.scale * f(0.4)));
  particle.scale.set([scale, f(scale * f(1.3)), 1]);
  opacity(particle, 0);
  particle.pos.set([f((host.rand() % 1280) + 480), -50, 0]);
  particle.rot.set(Array.from({ length: 3 }, () => f(host.frand() * f(Math.PI))));
  node.tick = 0;
  node.phase = 0;
  node.previous = Array.from(particle.pos);
  const direction = normalize([0, 0, 0], f(-host.frand()), host.frand(), 0, true),
    length = () => f(f(f(host.frand() * state.speed) * f(0.2)) + f(state.speed * f(0.8)));
  randomWalkPath(instance, node, particle.pos, direction, length(), length, {
    spread: 30,
    stop: () => host.rand() % 100 === 0,
  });
  prepareSpline(node.path, state.life, f(state.life / 5));
  for (const n of group.tails) {
    const tail = instance.particle(n),
      tailNode = state.particles[n];
    tailNode.tick = 0;
    tailNode.phase = 0;
    uv(tail, cell * 0.5, 0, 0.5, 0.5);
    tail.pos.set(particle.pos);
    opacity(tail, 0);
  }
}
function tails(instance, group) {
  const { state, host } = instance,
    node = state.particles[group.head],
    particle = instance.particle(group.head);
  if (node.phase === 0) {
    for (const [index, n] of group.tails.entries()) {
      const tailNode = state.particles[n];
      if (tailNode.phase) continue;
      const tail = instance.particle(n),
        vector = Array.from(particle.pos, (value, axis) => f(value - node.previous[axis]));
      const length = host.sqrt(
        f(f(f(vector[0] * vector[0]) + f(vector[1] * vector[1])) + f(vector[2] * vector[2])),
      );
      if (!length) tail.pos.set(particle.pos);
      else {
        host.VecNormalize(vector);
        host.acos(f(f(f(vector[0] * 0) + vector[1]) + f(vector[2] * 0)));
        tail.rot.set(particle.rot);
        host.VecGetDistance(particle.pos, node.previous);
        tail.pos.set([
          f(f(particle.pos[0] + node.previous[0]) * 0.5),
          f(f(particle.pos[1] + node.previous[1]) * 0.5),
          f(index + 1),
        ]);
      }
      tail.base.set(particle.base);
      tail.scale.set(particle.scale);
      tailNode.phase = 1;
      break;
    }
  }
  for (const n of group.tails) {
    const tailNode = state.particles[n],
      tail = instance.particle(n);
    if (!tailNode.phase) continue;
    for (let axis = 0; axis < 3; axis++) tail.scale[axis] = f(tail.scale[axis] * f(0.8));
    opacity(tail, host.LinearInt(90, 0, 0, f(group.tails.length), f(tailNode.tick)));
    tailNode.tick = (tailNode.tick + 1) | 0;
    if (tailNode.tick >>> 0 >= group.tails.length) {
      tailNode.tick = 0;
      tailNode.phase = 0;
    }
  }
}
export const sakura = {
  name: 'sakura-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters, host } = instance,
      values = parameters.values;
    trailGroups(instance, integer(values[0]) >>> 0);
    state.scale = f(values[1] / 100);
    state.speed = values[2];
    state.life = values[3];
    state.warm = integer(values[4]);
    state.active = state.warm ? state.groups.length >>> 1 : 1;
    for (const group of state.groups) {
      reset(instance, group);
      if (state.warm && group.head < state.active) {
        const node = state.particles[group.head];
        node.tick = integer(f(host.frand() * state.life));
        if (f(node.tick) > f(state.life * f(0.9))) {
          node.phase++;
          node.mark = node.tick;
        }
      }
    }
  },
  exec(instance) {
    const { state, host } = instance,
      step = delta(instance);
    if (host.rand() % 10 === 0) state.active = (state.active + 10) >>> 0;
    state.active = Math.min(state.groups.length, state.active);
    for (let n = 0; n < state.active; n++) {
      const group = state.groups[n],
        node = state.particles[group.head],
        particle = instance.particle(group.head);
      if (node.phase === 0 || node.phase === 1) {
        const point = sampleSpline(node.path, f(node.tick));
        particle.pos.x = point[0];
        particle.pos.y = point[1];
        opacity(
          particle,
          node.phase === 0 ? 255 : host.LinearInt(255, 0, f(node.mark), state.life, f(node.tick)),
        );
        for (let axis = 0; axis < 3; axis++)
          particle.rot[axis] = f(f(host.frand() / 20) + particle.rot[axis]);
        if (node.phase === 0 && node.tick > host.round(f(state.life * f(0.9)))) {
          node.phase = 1;
          node.mark = node.tick;
        } else if (node.phase === 1 && f(node.tick) > state.life) {
          node.phase = 2;
          node.mark = node.tick;
        }
      } else reset(instance, group);
      tails(instance, group);
      node.previous = Array.from(particle.pos);
      node.tick = (node.tick + step) | 0;
    }
  },
};
