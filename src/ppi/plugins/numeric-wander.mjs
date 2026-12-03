// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { normalize } from './mesh-math.mjs';
import { appendWander } from './path-wander.mjs';
function reset(instance, index) {
  const s = instance.state,
    v = s.particles[index],
    p = instance.particle(index),
    h = instance.host;
  uv(p, 0.5, 0.5, 0.5, 0.5);
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const size = f(f(h.frand() * s.size) + s.size);
  opacity(p, 0);
  p.scale.set([size, size, 1]);
  v.spin = f(h.frand() * f(0.08));
  if (h.rand() & 1) v.spin = f(v.spin * -1);
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
  const start = sampleSpline(s.envelope, f(h.frand() * 100));
  p.pos.set([
    f(f(f(h.frand() * 200) - 100) + start[0]),
    f(f(f(h.frand() * 100) - 50) + start[1]),
    f(h.frand() * 50),
  ]);
  clearSpline(v.path);
  addPoint(v.path, [...p.pos]);
  const x = f(f(h.frand() * s.xRange) - s.xOffset),
    randomY = f(h.frand() * s.yRange),
    y =
      s.orientation === 1
        ? f(f(randomY + f(0.05)) * -1)
        : s.orientation === 2
          ? f(randomY - f(s.yRange * 0.5))
          : f(randomY + f(0.05)),
    direction = normalize([x, y, 0]),
    distance = f(f(h.frand() * s.distance) + s.distance),
    next = direction.map((x, a) => f(p.pos[a] + f(distance * x)));
  addPoint(v.path, next);
  const initialDirection = normalize(next.map((x, a) => f(x - p.pos[a])));
  appendWander(h, v.path, next, initialDirection, s.distance, 10);
  prepareSpline(v.path, f((s.durations[0] + s.durations[1] + s.durations[2]) | 0), s.tangent);
}
function wander(fixedEnvelope) {
  return {
    name: fixedEnvelope ? 's-020402-js' : 's-080107-js',
    apiVersion: 0x20001,
    init(instance) {
      const s = instance.state,
        r = instance.parameters.values;
      s.envelope = spline(3);
      const points = fixedEnvelope
        ? [
            [0, 280, 0],
            [270, 470, 0],
            [940, 550, 0],
          ]
        : Array.from({ length: 3 }, (_, j) => [r[j * 2], r[j * 2 + 1], 0]);
      for (const point of points) addPoint(s.envelope, point);
      const x = f(points[2][0] - points[0][0]),
        y = f(points[2][1] - points[0][1]),
        chord = f(Math.sqrt(f(f(y * y) + f(x * x))));
      prepareSpline(s.envelope, 100, fixedEnvelope ? 200 : chord);
      const at = fixedEnvelope ? 2 : 6;
      s.size = f(r[at] / 100);
      s.distance = r[at + 1];
      s.xOffset = f(r[at + 2] / 100);
      s.xRange = f(r[at + 3] / 100);
      s.orientation = integer(r[at + 4]);
      s.yRange = f(r[at + 5] / 100);
      s.tangent = r[at + 6];
      s.durations = [integer(r[at + 7]), integer(r[at + 8]), integer(r[at + 9])];
      s.active = 2;
      instance.blendMode = 1;
      s.particles = Array.from({ length: instance.count }, () => ({ path: spline(6) }));
      for (let n = 0; n < instance.count; n++) reset(instance, n);
    },
    exec(instance) {
      const s = instance.state,
        h = instance.host,
        step = delta(instance);
      s.active = Math.min((s.active + 10) | 0, instance.count);
      for (let n = 0; n < s.active; n++) {
        const p = instance.particle(n),
          v = s.particles[n],
          elapsed = (v.tick - v.mark) | 0;
        if (v.mode < 3) {
          p.pos.set(sampleSpline(v.path, f(v.tick)));
          if (v.mode === 0) opacity(p, h.LinearInt(0, 255, 0, f(s.durations[0]), f(v.tick)));
          else if (v.mode === 1) opacity(p, h.rand() & 255);
          else {
            p.rot.z = f(p.rot.z + f(0.01));
            opacity(p, h.LinearInt(190, 0, 0, f(s.durations[2]), f(elapsed)));
          }
          p.rot.z = f(v.spin + p.rot.z);
          if ((v.mode === 2 ? elapsed : v.tick) > s.durations[v.mode]) {
            v.mode++;
            v.mark = v.tick;
          }
        }
        v.tick = (v.tick + step) | 0;
      }
    },
  };
}
export const s_080107 = wander(false),
  s_020402 = wander(true);
