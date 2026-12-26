// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, uv, crtRand } from './common.mjs';
import { clearSpline, addPoint, prepareSpline, sampleSpline, normalize } from './spline.mjs';
import { trailGroups, trailOpacity } from './trail.mjs';

function rotate(host, direction, degrees) {
  return [
    f(
      f(host.cos(host.Deg2Rad(degrees)) * direction[0]) -
        f(host.sin(host.Deg2Rad(degrees)) * direction[1]),
    ),
    f(
      f(host.cos(host.Deg2Rad(degrees)) * direction[1]) +
        f(host.sin(host.Deg2Rad(degrees)) * direction[0]),
    ),
  ];
}
function reset(instance, group) {
  const { host, parameters, state } = instance,
    values = parameters.values,
    head = instance.particle(group.head),
    node = state.particles[group.head];
  uv(head, (host.rand() & 1) * 0.5, 0, 0.5, 0.5);
  head.base.x = f(parameters.width * 0.5);
  head.base.y = f(parameters.height * 0.5);
  const scale = f(f(host.frand() * f(0.01)) + f(values[2] / 100));
  head.scale.set([scale, scale, 1]);
  host.rand();
  for (const vertex of head.vertices) vertex.color = 0xffffff;
  head.pos.set([f(host.frand() * 1280), -50, f(f(values[5] / 100) + f(host.frand() * 100))]);
  head.rot.set([0, f(host.frand() * f(Math.PI)), 0]);
  node.tick = 0;
  node.phase = 0;
  node.previous = Array.from(head.pos);
  clearSpline(node.path);
  node.pathLimit = 20;
  addPoint(node.path, node.previous);
  const direction = [f(host.frand() - 0.5), host.frand(), 0];
  normalize(direction, ...direction, true);
  let length = f(f((crtRand(instance) % 500) / 10) + 50),
    point = direction.map((value, axis) => f(node.previous[axis] + f(length * value)));
  addPoint(node.path, point);
  node.direction = point.map((value, axis) => f(value - node.previous[axis]));
  normalize(node.direction, ...node.direction, true);
  for (let k = 0; k < 8; k++) {
    const minus = rotate(host, node.direction, -10),
      plus = rotate(host, node.direction, 10),
      rangeX = host.sqrt(host.pow(f(plus[0] - minus[0]), 2)),
      x = f(f(f(host.frand() * rangeX) - f(rangeX * 0.5)) + node.direction[0]),
      rangeY = host.sqrt(host.pow(f(plus[1] - minus[1]), 2)),
      y = f(f(f(host.frand() * rangeY) - f(rangeY * 0.5)) + node.direction[1]);
    normalize(direction, x, y, 0, true);
    length = f(f((host.rand() % 500) / 10) + 50);
    point = direction.map((value, axis) => f(f(length * value) + point[axis]));
    addPoint(node.path, point);
  }
  prepareSpline(node.path, values[1], 50);
  for (const n of group.tails) {
    const tail = instance.particle(n),
      tailNode = state.particles[n];
    tailNode.tick = 0;
    tailNode.phase = 0;
    tail.pos.set([f(head.pos.x - 40), f(head.pos.y - 40), f(head.pos.z - f(values[5] / 100))]);
    uv(tail, 0, 0.5, 0.5, 0.5);
    for (let k = 0; k < 4; k++) tail.vertices[k].color = head.vertices[k].color;
  }
}
function jitter(instance, particle) {
  for (let axis = 0; axis < 2; axis++)
    particle.pos[axis] = f(f(f(instance.host.frand() * 10) - 5) + particle.pos[axis]);
}
function iceDefinition(name, variableAlpha, { alwaysAdditive = false } = {}) {
  return {
    name,
    apiVersion: 0x20001,
    init(instance) {
      const values = instance.parameters.values;
      trailGroups(instance, integer(values[0]) >>> 0);
      for (const node of instance.state.particles) node.direction = [0, 0, 0];
      if (variableAlpha) instance.state.alpha = integer(values[6]);
      else if (alwaysAdditive || !integer(values[6])) instance.blendMode = 1;
      instance.state.active = integer(values[3]) ? instance.state.groups.length >>> 1 : 0;
      for (const group of instance.state.groups) {
        reset(instance, group);
        if (group.head < instance.state.active)
          instance.state.particles[group.head].tick = integer(f(instance.host.frand() * values[1]));
      }
    },
    exec(instance) {
      const { host, parameters, state } = instance,
        values = parameters.values,
        step = delta(instance),
        alpha = variableAlpha ? state.alpha : 64;
      if (!(host.rand() % 10)) state.active += 2;
      state.active = Math.min(state.active, state.groups.length);
      for (const group of state.groups.slice(0, state.active)) {
        const node = state.particles[group.head],
          head = instance.particle(group.head);
        if (node.phase === 0 || node.phase === 1) {
          const point = sampleSpline(node.path, f(node.tick));
          head.pos.x = point[0];
          head.pos.y = point[1];
          trailOpacity(
            head,
            node.phase ? host.LinearInt(f(alpha), 0, f(node.mark), values[1], f(node.tick)) : alpha,
          );
          head.rot.y = f(f(host.frand() / 10) + head.rot.y);
          if (node.phase === 0 && node.tick > host.round(f(values[1] * f(0.9)))) {
            node.phase = 1;
            node.mark = node.tick;
          } else if (node.phase === 1 && node.tick > values[1]) {
            node.phase = variableAlpha ? 5 : 2;
            node.mark = node.tick;
            head.scale.set([f(head.scale.x * 1.5), f(head.scale.y * 1.5), 1]);
            head.rot.y = 0;
            head.rot.z = f(host.frand() * f(Math.PI * 2));
            uv(head, 0.5, 0.5, 0.5, 0.5);
            jitter(instance, head);
          }
        } else if (node.phase >= 2 && node.phase <= 4) {
          const elapsed = f(node.tick - node.mark),
            duration = node.phase === 2 ? 5 : node.phase === 3 ? 10 : 20;
          trailOpacity(
            head,
            host.LinearInt(
              node.phase === 4 ? 255 : 0,
              node.phase === 4 ? 0 : 255,
              0,
              duration,
              elapsed,
            ),
          );
          if (node.phase < 4) head.pos.y = f(host.frand() + head.pos.y);
          if (elapsed > duration) {
            if (node.phase === 2) jitter(instance, head);
            node.phase++;
            node.mark = node.tick;
          }
        } else if (integer(values[4])) reset(instance, group);

        if (node.phase === 0) {
          const n = group.tails.find((n) => !state.particles[n].phase);
          if (n !== undefined) {
            const tail = instance.particle(n);
            tail.pos.x = head.pos.x;
            tail.pos.y = head.pos.y;
            tail.base.set(head.base);
            tail.scale.set([f(head.scale.x * 1.5), f(head.scale.y * 1.5), head.scale.z]);
            state.particles[n].phase = 1;
          }
        }
        for (const n of group.tails) {
          const tailNode = state.particles[n];
          if (!tailNode.phase) continue;
          const tail = instance.particle(n);
          tail.pos.x = head.pos.x;
          tail.pos.y = head.pos.y;
          trailOpacity(tail, 32);
          tailNode.tick++;
          if (node.phase > 1) {
            tailNode.tick = 0;
            tailNode.phase = 0;
            trailOpacity(tail, 0);
          }
        }
        node.previous = Array.from(head.pos);
        node.tick = (node.tick + step) | 0;
      }
    },
    stop() {},
    destruct(instance) {
      instance.state = {};
    },
  };
}
export const ice = iceDefinition('ice-js', false);
export const ice_always_additive = iceDefinition('ice-always-additive-js', false, {
  alwaysAdditive: true,
});
export const ice2 = iceDefinition('ice2-js', true);
