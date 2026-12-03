// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv } from './common.mjs';
import { addPoint, normalize, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups } from './trail.mjs';
import { identity } from '../../motion/matrix.mjs';
import { rotateFloat32, transformFloat32 } from '../matrix.mjs';

const palette = [0xf0f0f0, 0xffff0a, 0xff0aff, 0x0affff, 0xff0a0a, 0x0aff0a, 0x0a0aff];
const difference = (a, b) => Array.from(a, (value, k) => f(value - b[k]));
const length = (v) => f(Math.sqrt(f(f(f(v[0] * v[0]) + f(v[1] * v[1])) + f(v[2] * v[2]))));
function direction(v, angle) {
  const rotated = transformFloat32(v, rotateFloat32(identity(), 'z', angle));
  return normalize([0, 0, 0], ...rotated, true);
}
function begin(node, point) {
  node.path.count = 0;
  node.path.total = 0;
  node.path.duration = 0;
  node.pathLimit = 20;
  append(node.path, point);
}
function append(path, point) {
  path.tangents.fill(0, path.count * 3, path.count * 3 + 3);
  if (!path.count) path.lengths[0] = 0;
  addPoint(path, point);
}
function reset(instance, group) {
  const { state, host, parameters } = instance,
    node = state.particles[group.head],
    head = instance.particle(group.head);
  opacity(head, 0);
  head.pos.set(state.origin);
  begin(node, state.origin);
  const vector = difference(state.target, state.origin),
    halfAngle = f(host.Deg2Rad(state.fan) * 0.5),
    angle = host.LinearInt(-halfAngle, halfAngle, 0, 100, f(group.head * f(100 / 6))),
    heading = direction(vector, angle);
  let distance = length(vector);
  for (let k = 0; k < 4; k++) {
    append(
      node.path,
      state.origin.map((value, axis) => f(value + f(heading[axis] * distance))),
    );
    distance = f(distance * f(1.01));
  }
  prepareSpline(node.path, f(state.travel), node.path.total);
  node.size = state.scale;
  node.tick = 0;
  node.mark = 0;
  node.phase = 0;
  node.previous = Array.from(head.pos);
  for (const n of group.tails) {
    const tail = instance.particle(n),
      child = state.particles[n];
    child.tick = 0;
    child.phase = 0;
    child.spin = f(host.frand() * f(Math.PI));
    const tile = Math.min(3, (host.rand() & 3) + 2);
    uv(tail, f((tile & 1) * 0.5), f((tile >> 1) * 0.5), 0.5, 0.5);
    tail.base.x = f(parameters.width * 0.5);
    tail.base.y = f(parameters.height * 0.5);
    for (const vertex of tail.vertices) vertex.color = palette[group.head];
  }
}
function emit(instance, node, head, child, tail) {
  const { host } = instance,
    diameter = f(node.size + node.size),
    x = host.LinearInt(node.previous[0], head.pos.x, 0, 1, host.frand()),
    y = host.LinearInt(node.previous[1], head.pos.y, 0, 1, host.frand());
  tail.pos.set([
    f(f(f(f(host.frand() * 100) - 50) * diameter) + x),
    f(f(f(f(host.frand() * 100) - 50) * diameter) + y),
    f(f(f(host.frand() * 60) * diameter) + head.pos.z),
  ]);
  tail.rot.z = head.rot.z;
  begin(child, tail.pos);
  let vector = difference(node.previous, head.pos);
  if (length(vector) < 0.001) {
    const before = Array.from(sampleSpline(node.path, f(child.tick)));
    vector = difference(sampleSpline(node.path, f((child.tick + 1) | 0)), before);
  }
  vector = normalize([0, 0, 0], ...vector, true);
  const limit = host.Deg2Rad(30),
    angle = host.LinearInt(-limit, limit, 0, 100, f(host.frand() * 100)),
    heading = direction(vector, angle),
    distance = f(f(host.frand() * 50) + 50);
  append(
    child.path,
    Array.from(head.pos, (value, axis) => f(value + f(heading[axis] * distance))),
  );
  prepareSpline(child.path, 200, f(child.path.total / 10));
  tail.scale.set(head.scale);
  tail.scale.x = tail.scale.y = tail.vertices[0].u <= f(0.4) ? node.size : f(node.size * f(0.7));
  child.spin = f(host.frand() * f(Math.PI));
  child.alpha = host.rand() % 200;
  child.phase = 1;
}
export const star = {
  name: 'star-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters } = instance,
      values = parameters.values;
    trailGroups(instance, Math.floor(instance.count / 7));
    if (state.groups.length > palette.length)
      throw new RangeError('PPI star leader count exceeds its native colour table');
    for (const node of state.particles) Object.assign(node, { size: 0, alpha: 0 });
    instance.blendMode = 1;
    state.origin = [values[0], values[1], 0];
    state.target = [values[2], values[3], 0];
    state.scale = f(values[4] / 100);
    state.travel = integer(values[5]);
    state.fan = values[6];
    state.batch = integer(values[7]);
    for (const group of state.groups) reset(instance, group);
  },
  exec(instance) {
    const { state, host } = instance,
      step = delta(instance);
    for (const group of state.groups) {
      const node = state.particles[group.head],
        head = instance.particle(group.head);
      if (node.phase === 0) {
        head.pos.set(sampleSpline(node.path, f(node.tick)));
        if (node.tick > state.travel) {
          node.phase = 1;
          node.mark = node.tick;
        }
      } else if (node.phase === 1 && ((node.tick - node.mark) | 0) > 60) {
        node.phase = 2;
        node.mark = node.tick;
      }
      node.size = f(node.size * f(0.99));
      if (node.phase === 0) {
        let emitted = 0;
        for (const n of group.tails) {
          const child = state.particles[n];
          if (child.phase) continue;
          emit(instance, node, head, child, instance.particle(n));
          if (++emitted > state.batch) break;
        }
      }
      for (const n of group.tails) {
        const child = state.particles[n];
        if (!child.phase) continue;
        const tail = instance.particle(n);
        tail.pos.set(sampleSpline(child.path, f(child.tick)));
        child.spin = f(f(host.frand() * f(0.04)) + child.spin);
        tail.rot.z = child.spin;
        tail.scale.x = f(tail.scale.x * f(0.99));
        tail.scale.y = f(tail.scale.y * f(0.99));
        const value = integer(host.LinearInt(f(child.alpha), 0, 0, 200, f(child.tick)));
        opacity(tail, f(f(f(host.frand() * f(0.6)) * f(value)) + f(f(value) * f(0.4))));
        child.tick = (child.tick + step) | 0;
        if (child.tick >= 200) {
          child.tick = 0;
          child.phase = 0;
          opacity(tail, 0);
        }
      }
      node.previous = Array.from(head.pos);
      node.tick = (node.tick + step) | 0;
    }
  },
};
