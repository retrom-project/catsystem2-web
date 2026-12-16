// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, anchorOffset } from './common.mjs';
import { spline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
function opacity(p, value) {
  const a = integer(value) & 255;
  for (const vertex of p.vertices) vertex.color = ((vertex.color & 0xffffff) | (a << 24)) >>> 0;
}
function rotate(point, angle) {
  angle = f(integer(f(angle * 1000)) / 1000);
  const c = f(Math.cos(angle)),
    s = f(Math.sin(angle));
  return [
    f(f(f(f(c * point[0]) + f(f(-s) * point[1])) + f(0 * point[2])) + 0),
    f(f(f(f(s * point[0]) + f(c * point[1])) + f(0 * point[2])) + 0),
    f(f(f(f(0 * point[0]) + f(0 * point[1])) + point[2]) + 0),
  ];
}
function normalize(point) {
  const length = f(
    Math.sqrt(f(f(f(point[0] * point[0]) + f(point[1] * point[1])) + f(point[2] * point[2]))),
  );
  return length > 0 ? point.map((value) => f(value / length)) : point;
}
function reset(instance, index) {
  const s = instance.state,
    h = instance.host,
    v = s.particles[index],
    p = instance.particle(index),
    tile = h.rand() & 3;
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  for (const [n, vertex] of p.vertices.entries()) {
    vertex.u = f((tile & 1) * 0.5 + (n % 2) * 0.5);
    vertex.v = f((tile >>> 1) * 0.5 + (n < 2 ? 0 : 0.5));
  }
  p.scale.x = p.scale.y = f(f(f(f(h.frand()) * s.sizeRange) - f(s.sizeRange * 0.5)) + s.size);
  p.scale.z = 1;
  opacity(p, 0);
  const start = Array.from(sampleSpline(s.emitter, f(h.frand() * 100)));
  v.path = spline();
  addPoint(v.path, start);
  p.pos.set(start);
  let angle = f(f(f(f(h.frand()) * f(Math.PI)) - f(Math.PI * 0.5)) + s.angle),
    distance = f(f(f(f(h.frand()) * s.distanceRange) + f(s.distanceRange * 0.5)) + s.distance),
    direction = rotate(s.direction, angle),
    point = direction.map((value, n) => f(f(value * distance) + start[n]));
  addPoint(v.path, point);
  for (let n = 10; n > 7; n--)
    if (h.rand() % 5 !== 0) {
      angle = f(f(f(f(h.frand()) * s.angleRange) - f(s.angleRange * 0.5)) + s.angle);
      distance = f(f(f(f(h.frand()) * s.distanceRange) + f(s.distanceRange * 0.5)) + s.distance);
      distance = f(distance * (n * 0.09));
      direction = rotate(s.direction, angle);
      point = direction.map((value, k) => f(point[k] + f(value * distance)));
      addPoint(v.path, point);
    }
  const duration = f((s.durations[0] + s.durations[1] + s.durations[2]) | 0);
  prepareSpline(v.path, duration, f(duration * f(0.4)));
  v.alpha = f(f(f(f(h.frand()) * s.alphaRange) - f(s.alphaRange * 0.5)) + s.alpha);
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
}
function execEmShy(instance, applyAnchorOffset) {
  const s = instance.state,
    h = instance.host,
    step = delta(instance),
    offset = applyAnchorOffset ? anchorOffset(instance) : null;
  if (h.rand() % s.rate === 0) s.active += s.increment;
  s.active = Math.min(s.active, instance.count);
  for (let n = 0; n < s.active; n++) {
    const p = instance.particle(n),
      v = s.particles[n],
      e = (v.tick - v.mark) | 0;
    if (v.mode < 3) {
      if (v.mode === 0) opacity(p, h.LinearInt(0, v.alpha, 0, f(s.durations[0]), f(v.tick)));
      else if (v.mode === 1) opacity(p, v.alpha);
      else opacity(p, h.LinearInt(v.alpha, 0, 0, f(s.durations[2]), f(e)));
      const point = sampleSpline(v.path, f(v.tick));
      p.pos.set(point);
      p.pos.y = f(p.pos.y - f(f(v.tick) * f(0.1)));
      if ((v.mode === 0 ? v.tick : e) >= s.durations[v.mode] + (v.mode === 2 ? 1 : 0)) {
        v.mode++;
        v.mark = v.tick;
      }
    }
    if (offset) {
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
    }
    v.tick = (v.tick + step) | 0;
  }
}
export const em_shy = {
  name: 'em-shy-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      pi = f(Math.PI);
    s.distance = Math.max(10, r[0]);
    s.distanceRange = Math.max(0, r[1]);
    s.angle = Math.max(-pi, Math.min(pi, f(r[2] / 100)));
    s.angleRange = Math.max(-pi, Math.min(pi, f(r[3] / 100)));
    s.size = Math.max(f(0.01), f(r[4] / 100));
    s.sizeRange = Math.max(0, f(r[5] / 100));
    s.alpha = Math.max(0, r[6]);
    s.alphaRange = Math.max(0, r[7]);
    s.durations = [r[8], r[9], r[10]].map((x) => Math.max(0, integer(x)));
    s.emitter = spline();
    addPoint(s.emitter, [r[11], r[12], 0]);
    addPoint(s.emitter, [r[13], r[14], 0]);
    prepareSpline(s.emitter, 100, 1);
    const initial = [f(r[11] - r[13]), f(r[12] - r[14]), 0];
    s.direction = normalize(
      rotate(initial[0] === 0 && initial[1] === 0 ? [0, -1, 0] : initial, f(Math.PI * 0.5)),
    );
    s.rate = Math.min(60, Math.max(1, (61 - integer(r[15])) | 0));
    s.increment = Math.max(1, integer(r[16]));
    s.active = 1;
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, () => ({}));
    for (let n = 0; n < instance.count; n++) reset(instance, n);
  },
  exec(instance) {
    execEmShy(instance, true);
  },
};
export const em_shy_no_offset = {
  ...em_shy,
  name: 'em-shy-no-offset-js',
  exec(instance) {
    execEmShy(instance, false);
  },
};
