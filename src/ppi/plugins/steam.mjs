// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv } from './common.mjs';
import {
  spline,
  clearSpline,
  addPoint,
  prepareSpline,
  sampleSpline,
  normalize,
} from './spline.mjs';
function rotate(out, v, angle) {
  const q = f(integer(f(angle * 1000)) / 1000),
    c = f(Math.cos(q)),
    s = f(Math.sin(q));
  out[0] = f(f(v[0] * c) - f(v[1] * s));
  out[1] = f(f(v[1] * c) + f(v[0] * s));
  out[2] = v[2];
  return out;
}
// All reviewed steam builds write alpha-only (preserving RGB) and use
// independent warm-start phase checks. The WC build additionally uses mean
// segment lengths for path tangents and selectable blending/movement-facing.
function createSteam({ name = 'steam-js', meanTangents = false, extendedOptions = false } = {}) {
  function reset(i, n) {
    const s = i.state,
      v = s.particles[n],
      p = i.particle(n),
      h = i.host,
      r = h.frand,
      q = i.parameters,
      variant = h.rand() & 3;
    p.base.x = f(q.width * 0.5);
    p.base.y = f(q.height * 0.5);
    uv(p, (variant & 1) * 0.5, (variant >> 1) * 0.5, 0.5, 0.5);
    const scale = f(f(f(r() * s.scaleVar) - f(s.scaleVar * 0.5)) + s.scale);
    p.scale.set([scale, scale, 1]);
    opacity(p, 0);
    const start = sampleSpline(s.line, f(r() * 100));
    clearSpline(v.path);
    addPoint(v.path, start);
    p.pos.set(start);
    const point = s.point;
    point.set(start);
    for (let k = 0; k < 4; k++) {
      if (k > 0 && h.rand() % 5 === 0) continue;
      const angle = f(f(f(r() * s.angleVar) - f(s.angleVar * 0.5)) + s.angle),
        speed = f(f(f(r() * s.speedVar) + f(s.speedVar * 0.5)) + s.speedBase);
      rotate(s.vector, s.direction, angle);
      for (let axis = 0; axis < 3; axis++) point[axis] = f(point[axis] + f(s.vector[axis] * speed));
      addPoint(v.path, point);
    }
    const duration = f((s.durations[0] + s.durations[1] + s.durations[2]) | 0);
    prepareSpline(
      v.path,
      duration,
      meanTangents ? f(v.path.total / f(v.path.count - 1)) : f(duration * f(0.4)),
    );
    v.alpha = f(f(f(r() * s.alphaVar) - f(s.alphaVar * 0.5)) + s.alpha);
    v.tick = 0;
    v.mark ??= 0;
    v.mode = 0;
    v.previous.set(p.pos);
  }
  return {
    name,
    apiVersion: 0x20001,
    init(i) {
      const s = i.state,
        r = i.parameters.values,
        pi = f(Math.PI);
      s.speedBase = Math.max(10, r[0]);
      s.speedVar = Math.max(0, r[1]);
      s.angle = Math.max(-pi, Math.min(pi, f(r[2] / 100)));
      s.angleVar = Math.max(-pi, Math.min(pi, f(r[3] / 100)));
      s.scale = Math.max(f(0.01), f(r[4] / 100));
      s.scaleVar = Math.max(0, f(r[5] / 100));
      s.alpha = Math.max(0, r[6]);
      s.alphaVar = Math.max(0, r[7]);
      s.durations = [
        Math.max(0, integer(r[8])),
        Math.max(0, integer(r[9])),
        Math.max(0, integer(r[10])),
      ];
      s.frequency = Math.max(1, Math.min(60, (61 - integer(r[15])) | 0));
      s.batch = Math.max(1, integer(r[16]));
      s.line = spline(2);
      addPoint(s.line, [r[11], r[12], 0]);
      addPoint(s.line, [r[13], r[14], 0]);
      prepareSpline(s.line, 100, 1);
      s.direction = new Float32Array(3);
      s.vector = new Float32Array(3);
      s.point = new Float32Array(3);
      s.vector.set([f(r[11] - r[13]), f(r[12] - r[14]), 0]);
      rotate(s.direction, s.vector, f(pi * 0.5));
      normalize(s.direction, ...s.direction, true);
      s.warm = integer(r[17]) !== 0;
      s.active = s.warm ? i.count >>> 1 : 1;
      s.facing = extendedOptions && integer(r[19]) !== 0;
      if (!extendedOptions || integer(r[18])) i.blendMode = 1;
      s.particles = Array.from({ length: i.count }, () => ({
        path: spline(),
        previous: new Float32Array(3),
      }));
      for (let n = 0; n < i.count; n++) {
        reset(i, n);
        if (s.warm && n < s.active) {
          const v = s.particles[n];
          v.tick = integer(
            f(i.host.frand() * f((s.durations[0] + s.durations[1] + s.durations[2]) | 0)),
          );
          if (v.tick > s.durations[0]) {
            v.mode++;
            v.mark += s.durations[0];
            opacity(i.particle(n), 128);
          }
          if (v.tick > s.durations[1]) {
            v.mode++;
            v.mark += s.durations[1];
          }
        }
      }
    },
    exec(i) {
      const s = i.state,
        d = s.durations,
        step = delta(i);
      if (i.host.rand() % s.frequency === 0) s.active = (s.active + s.batch) >>> 0;
      s.active = Math.min(i.count, s.active);
      for (let n = 0; n < s.active; n++) {
        const v = s.particles[n],
          p = i.particle(n),
          elapsed = f((v.tick - v.mark) | 0),
          mode = v.mode;
        if (v.mode === 0) {
          opacity(p, i.host.LinearInt(0, v.alpha, 0, f(d[0]), f(v.tick)));
          p.pos.set(sampleSpline(v.path, f(v.tick)));
          if (v.tick >= d[0]) {
            v.mode = 1;
            v.mark = v.tick;
          }
        } else if (v.mode === 1) {
          opacity(p, v.alpha);
          p.pos.set(sampleSpline(v.path, f(v.tick)));
          if (elapsed >= d[1]) {
            v.mode = 2;
            v.mark = v.tick;
          }
        } else if (v.mode === 2) {
          opacity(p, i.host.LinearInt(v.alpha, 0, 0, f(d[2]), elapsed));
          p.pos.set(sampleSpline(v.path, f(v.tick)));
          if (elapsed > d[2]) {
            v.mode = 3;
            v.mark = v.tick;
          }
        } else reset(i, n);
        if (s.facing && mode < 3) {
          const direction = [
              f(v.previous[0] - p.pos.x),
              f(v.previous[1] - p.pos.y),
              f(v.previous[2] - p.pos.z),
            ],
            length = f(
              Math.sqrt(
                f(
                  f(f(direction[1] * direction[1]) + f(direction[0] * direction[0])) +
                    f(direction[2] * direction[2]),
                ),
              ),
            );
          if (length > 0) for (let a = 0; a < 3; a++) direction[a] = f(direction[a] / length);
          let angle = i.host.acos(
            f(f(f(direction[0] * 0) - f(direction[1] * 1)) + f(direction[2] * 0)),
          );
          if (f(f(f(direction[1] * 0) - f(direction[0] * 1)) + f(direction[2] * 0)) > 0)
            angle = f(angle * -1);
          p.rot.z = angle;
        }
        v.previous.set(p.pos);
        v.tick = (v.tick + step) | 0;
      }
    },
  };
}
export const steam = createSteam(),
  wc_steam = createSteam({ name: 'wc-steam-js', meanTangents: true, extendedOptions: true });

function orientArrow(h, p, prev) {
  let dx = f(prev[0] - 0),
    dy = f(prev[1] - 0),
    dz = f(prev[2] - 0);
  const len = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + f(dz * dz))));
  if (len > 0) {
    dx = f(dx / len);
    dy = f(dy / len);
    dz = f(dz / len);
  }
  let ang = h.acos(f(f(f(dx * 0) - f(dy * 1)) + f(dz * 0)));
  if (f(f(f(dy * 0) - f(dx * 1)) + f(dz * 0)) > 0) ang = f(ang * -1);
  p.rot.z = f(ang - f(Math.PI * 0.5));
}

function resetArrow(i, n) {
  const s = i.state,
    v = s.particles[n],
    p = i.particle(n),
    h = i.host,
    q = i.parameters;
  p.base.x = f(q.width * 0.5);
  p.base.y = f(q.height * 0.5);
  const sc = f(f(f(h.frand() * s.scaleVar) - f(s.scaleVar * 0.5)) + s.scaleBase);
  p.scale.set([sc, sc, 1]);
  opacity(p, 255);
  const pt = sampleSpline(s.line, f(h.frand() * 100));
  v.start = [pt[0], pt[1], 1000];
  v.pos = [pt[0], pt[1], 1000];
  p.pos.set(v.pos);
  v.end = [640, f(-360 - f(h.frand() * 360)), -1000];
  const spd = f(f(f(h.frand() * s.speedVar) + f(s.speedVar * 0.5)) + s.speedBase);
  let dx = f(v.end[0] - v.start[0]),
    dy = f(v.end[1] - v.start[1]),
    dz = f(v.end[2] - v.start[2]);
  const len = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + f(dz * dz))));
  if (len > 0) {
    dx = f(dx / len);
    dy = f(dy / len);
    dz = f(dz / len);
  }
  v.vel = [f(dx * spd), f(dy * spd), f(dz * spd)];
  v.alpha = f(f(f(h.frand() * s.alphaVar) - f(s.alphaVar * 0.5)) + s.alphaBase);
  v.tick = 0;
  v.mark ??= 0;
  v.mode = 0;
  v.previous = [...v.pos];
}

export const arrow = {
  name: 'arrow-js',
  apiVersion: 0x20002,
  init(i) {
    const s = i.state,
      r = i.parameters.values;
    s.speedBase = Math.max(10, r[0]);
    s.speedVar = Math.max(0, r[1]);
    s.scaleBase = Math.max(f(0.01), f(r[4] / 100));
    s.scaleVar = Math.max(0, f(r[5] / 100));
    s.alphaBase = Math.max(0, r[6]);
    s.alphaVar = Math.max(0, r[7]);
    s.durations = [
      Math.max(0, integer(r[8])),
      Math.max(0, integer(r[9])),
      Math.max(0, integer(r[10])),
    ];
    s.line = spline(2);
    addPoint(s.line, [r[11], r[12], 0]);
    addPoint(s.line, [r[13], r[14], 0]);
    prepareSpline(s.line, 100, 1);
    s.frequency = Math.max(1, Math.min(60, (61 - integer(r[15])) | 0));
    s.batch = Math.max(1, integer(r[16]));
    s.warm = integer(r[17]) !== 0;
    s.active = s.warm ? i.count >>> 1 : 1;
    if (integer(r[18]) !== 0) i.blendMode = 1;
    s.orient = integer(r[19]) !== 0;
    s.particles = Array.from({ length: i.count }, () => ({
      tick: 0,
      mark: 0,
      mode: 0,
      alpha: 0,
      start: [0, 0, 0],
      end: [0, 0, 0],
      pos: [0, 0, 0],
      vel: [0, 0, 0],
      previous: [0, 0, 0],
    }));
    for (let n = 0; n < i.count; n++) {
      resetArrow(i, n);
      if (s.warm && n < s.active) {
        const v = s.particles[n];
        v.tick = integer(
          f(i.host.frand() * f((s.durations[0] + s.durations[1] + s.durations[2]) | 0)),
        );
        if (v.tick > s.durations[0]) {
          v.mode++;
          v.mark = (v.mark + s.durations[0]) | 0;
          opacity(i.particle(n), 128);
        }
        if (v.tick > s.durations[1]) {
          v.mode++;
          v.mark = (v.mark + s.durations[1]) | 0;
        }
      }
    }
  },
  exec(i) {
    const s = i.state,
      d = s.durations,
      h = i.host,
      step = delta(i);
    if ((h.rand() >>> 0) % s.frequency === 0) s.active = (s.active + s.batch) >>> 0;
    s.active = Math.min(i.count, s.active);
    for (let n = 0; n < s.active; n++) {
      const v = s.particles[n],
        p = i.particle(n);
      if (v.mode === 0) {
        for (let k = 0; k < 3; k++) v.pos[k] = f(v.pos[k] + v.vel[k]);
        p.pos.set(v.pos);
        if (s.orient) orientArrow(h, p, v.previous);
        if (v.tick >= d[0]) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const e = (v.tick - v.mark) | 0;
        opacity(p, v.alpha);
        for (let k = 0; k < 3; k++) v.pos[k] = f(v.pos[k] + v.vel[k]);
        p.pos.set(v.pos);
        if (s.orient) orientArrow(h, p, v.previous);
        if (e >= d[1]) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = (v.tick - v.mark) | 0;
        opacity(p, h.LinearInt(v.alpha, 0, 0, f(d[2]), f(e)));
        for (let k = 0; k < 3; k++) v.pos[k] = f(v.pos[k] + v.vel[k]);
        p.pos.set(v.pos);
        if (s.orient) orientArrow(h, p, v.previous);
        if (e > d[2]) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetArrow(i, n);
      }
      v.previous = [p.pos.x, p.pos.y, p.pos.z];
      v.tick = (v.tick + step) | 0;
    }
  },
  stop() {},
};
