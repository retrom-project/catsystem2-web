// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, crtRand } from './common.mjs';
import { normalize, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups } from './trail.mjs';
import { randomWalkPath } from './random-walk.mjs';

function reset(instance, group) {
  const { parameters, state, host } = instance,
    node = state.particles[group.head],
    particle = instance.particle(group.head);
  particle.base.x = f(parameters.width * 0.5);
  particle.base.y = f(parameters.height * 0.5);
  const scale = f(f(host.frand() * f(0.01)) + state.scale);
  particle.scale.set([scale, scale, 1]);
  host.rand();
  for (const vertex of particle.vertices) vertex.color = (255 << 16) | (host.rand() % 50 << 8) | 10;
  particle.pos.set([f(host.frand() * 1280), -50, f(host.frand() * 100)]);
  particle.rot.y = f(host.frand() * f(Math.PI));
  node.tick = 0;
  node.phase = 0;
  node.previous = Array.from(particle.pos);
  const direction = normalize(
    [0, 0, 0],
    f(f(host.frand() * f(0.4)) - f(0.2)),
    f(f(host.frand() * f(0.8)) + f(0.2)),
    0,
    true,
  );
  randomWalkPath(
    instance,
    node,
    particle.pos,
    direction,
    f(f((crtRand(instance) % 500) / 10) + 50),
    () => f(f((host.rand() % 500) / 10) + 50),
    { spread: 15, steps: 8 },
  );
  prepareSpline(node.path, f(state.life), f(node.path.total / 7));
  for (const n of group.tails) {
    const tail = instance.particle(n),
      tailNode = state.particles[n];
    tailNode.tick = 0;
    tailNode.phase = 0;
    tail.pos.set([f(particle.pos[0] - 40), f(particle.pos[1] - 40), f(particle.pos[2] - 5)]);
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
      const tail = instance.particle(n);
      tail.pos.set(particle.pos);
      tail.rot.set(particle.rot);
      tail.scale.set(particle.scale);
      tail.base.set(particle.base);
      tailNode.phase = 1;
      break;
    }
  }
  for (const n of group.tails) {
    const tailNode = state.particles[n],
      tail = instance.particle(n);
    if (!tailNode.phase) continue;
    tail.pos.y = f(f(host.frand() * 0.5) + tail.pos.y);
    tail.scale.x = f(tail.scale.x * f(0.99));
    tail.scale.y = f(tail.scale.y * f(0.99));
    opacity(tail, host.LinearInt(100, 0, 0, 30, f(tailNode.tick)));
    tailNode.tick = (tailNode.tick + 1) | 0;
    if (tailNode.tick > 5) {
      tailNode.tick = 0;
      tailNode.phase = 0;
      opacity(tail, 0);
    }
  }
}
export const fall_spark = {
  name: 'fall-spark-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters, host } = instance,
      values = parameters.values;
    trailGroups(instance, integer(values[0]) >>> 0);
    instance.blendMode = 1;
    state.life = integer(values[1]);
    state.scale = f(values[2] / 100);
    state.frequency = Math.max(1, Math.min(60, (61 - integer(values[3])) | 0));
    state.batch = integer(values[4]);
    state.warm = integer(values[5]);
    state.repeat = integer(values[6]);
    state.active = state.warm ? state.groups.length >>> 1 : 0;
    for (const group of state.groups) {
      reset(instance, group);
      if (group.head < state.active)
        state.particles[group.head].tick = integer(f(host.frand() * f(state.life)));
    }
  },
  exec(instance) {
    const { state, host } = instance,
      step = delta(instance);
    if (host.rand() % state.frequency === 0) state.active = (state.active + state.batch) >>> 0;
    state.active = Math.min(state.groups.length, state.active);
    for (let n = 0; n < state.active; n++) {
      const group = state.groups[n],
        node = state.particles[group.head],
        particle = instance.particle(group.head),
        elapsed = f((node.tick - node.mark) | 0);
      if (node.phase === 0 || node.phase === 1) {
        const point = sampleSpline(node.path, f(node.tick));
        particle.pos.x = point[0];
        particle.pos.y = point[1];
        opacity(
          particle,
          node.phase === 0
            ? 190
            : host.LinearInt(190, 0, f(node.mark), f(state.life), f(node.tick)),
        );
        particle.rot.y = f(f(host.frand() / 10) + particle.rot.y);
        if (node.phase === 0 && node.tick > host.round(f(f(state.life) * f(0.9)))) {
          node.phase = 1;
          node.mark = node.tick;
        } else if (node.phase === 1 && node.tick > state.life) {
          node.phase = 10;
          node.mark = node.tick;
        }
      } else if (node.phase === 2 || node.phase === 3) {
        const limit = node.phase === 2 ? 5 : 10;
        opacity(particle, host.LinearInt(0, 255, 0, limit, elapsed));
        particle.pos.y = f(host.frand() + particle.pos.y);
        if (elapsed > limit) {
          node.phase++;
          node.mark = node.tick;
          if (limit === 5) {
            particle.pos.x = f(f(f(host.frand() * 10) - 5) + particle.pos.x);
            particle.pos.y = f(f(f(host.frand() * 10) - 5) + particle.pos.y);
          }
        }
      } else if (node.phase === 4) {
        opacity(particle, host.LinearInt(255, 0, 0, 20, elapsed));
        if (elapsed > 20) {
          node.phase = 5;
          node.mark = node.tick;
        }
      } else if (state.repeat) reset(instance, group);
      tails(instance, group);
      node.previous = Array.from(particle.pos);
      node.tick = (node.tick + step) | 0;
    }
  },
};
