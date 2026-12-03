// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
function normalize(v) {
  const length = f(Math.sqrt(f(f(f(v[1] * v[1]) + f(v[0] * v[0])) + f(v[2] * v[2]))));
  return length > 0 ? v.map((x) => f(x / length)) : v;
}
function reset(instance, index, atlas) {
  const s = instance.state,
    v = s.particles[index],
    p = instance.particle(index),
    h = instance.host;
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  if (atlas) {
    const tile = h.rand() & 3;
    uv(p, (tile & 1) * 0.5, (tile >> 1) * 0.5, 0.5, 0.5);
  }
  const size = f(f(h.frand() * s.size) + s.size);
  p.scale.set([size, size, 1]);
  alpha(p, 0);
  const time = f(h.frand() * 100),
    a = sampleSpline(s.envelopes[0], time),
    b = sampleSpline(s.envelopes[1], time);
  p.pos.set([
    h.LinearInt(a[0], b[0], 0, 100, f(h.frand() * 100)),
    h.LinearInt(a[1], b[1], 0, 100, f(h.frand() * 100)),
    f(h.frand() * 50),
  ]);
  p.rot.z = f(h.frand() * f(Math.PI));
  v.tick = 0;
  v.mode = 0;
  v.mark ??= 0;
  clearSpline(v.path);
  addPoint(v.path, [...p.pos]);
  let direction = normalize([f(f(h.frand() * 30) - 15), f(f(h.frand() * 30) - 15), 0]),
    distance = f(f(h.frand() * s.distance) + s.distance),
    previous = direction.map((x, k) => f(p.pos[k] + f(distance * x)));
  addPoint(v.path, previous);
  direction = normalize(previous.map((x, k) => f(x - p.pos[k])));
  const negative = h.Deg2Rad(-20),
    positive = h.Deg2Rad(20),
    minus = [
      f(f(h.cos(negative) * direction[0]) - f(h.sin(negative) * direction[1])),
      f(f(h.sin(negative) * direction[0]) + f(h.cos(negative) * direction[1])),
    ],
    plus = [
      f(f(h.cos(positive) * direction[0]) - f(h.sin(positive) * direction[1])),
      f(f(h.sin(positive) * direction[0]) + f(h.cos(positive) * direction[1])),
    ];
  for (let k = 0; k < 4; k++) {
    const widthX = h.sqrt(h.pow(f(plus[0] - minus[0]), 2)),
      widthY = h.sqrt(h.pow(f(plus[1] - minus[1]), 2));
    const nextDirection = normalize([
      f(direction[0] + f(f(h.frand() * widthX) - f(widthX * 0.5))),
      f(f(f(h.frand() * widthY) - f(widthY * 0.5)) + direction[1]),
      0,
    ]);
    distance = f(f(h.frand() * s.distance) + s.distance);
    previous = nextDirection.map((x, a) => f(f(distance * x) + previous[a]));
    addPoint(v.path, previous);
    if (h.rand() % 15 === 0) break;
  }
  prepareSpline(v.path, f((s.durations[0] + s.durations[1] + s.durations[2]) | 0), s.tangent);
}
function envelope(atlas) {
  return {
    name: atlas ? 's-040101-js' : 'erase-js',
    apiVersion: 0x20001,
    init(instance) {
      const s = instance.state,
        r = instance.parameters.values;
      s.tangent = r[18];
      s.envelopes = [spline(3), spline(3)];
      for (let n = 0; n < 2; n++) {
        for (let j = 0; j < 3; j++)
          addPoint(s.envelopes[n], [r[1 + n * 6 + j * 2], r[2 + n * 6 + j * 2], 0]);
        prepareSpline(s.envelopes[n], 100, n === 0 ? s.tangent : 100);
      }
      s.size = f(r[13] / 100);
      s.distance = r[14];
      s.durations = [integer(r[15]), integer(r[16]), integer(r[17])];
      instance.blendMode = 1;
      const warm = integer(r[19]) !== 0,
        active = instance.count >>> 1;
      s.particles = Array.from({ length: instance.count }, () => ({ path: spline(6) }));
      for (let n = 0; n < instance.count; n++) {
        reset(instance, n, atlas);
        if (warm && n < active)
          s.particles[n].tick = integer(
            f(instance.host.frand() * f((s.durations[0] + s.durations[1] + s.durations[2]) | 0)),
          );
      }
    },
    exec(instance) {
      const s = instance.state,
        step = delta(instance);
      for (let n = 0; n < instance.count; n++) {
        const p = instance.particle(n),
          v = s.particles[n],
          elapsed = (v.tick - v.mark) | 0;
        if (v.mode < 3) {
          p.pos.set(sampleSpline(v.path, f(v.tick)));
          if (v.mode === 0)
            opacity(p, instance.host.LinearInt(0, 128, 0, f(s.durations[0]), f(v.tick)));
          else if (v.mode === 2)
            opacity(p, instance.host.LinearInt(128, 0, 0, f(s.durations[2]), f(elapsed)));
          if ((v.mode === 0 ? v.tick : elapsed) > s.durations[v.mode]) {
            v.mode++;
            v.mark = v.tick;
          }
        }
        v.tick = (v.tick + step) | 0;
      }
    },
  };
}
export const s_040101 = envelope(true),
  erase = envelope(false);
