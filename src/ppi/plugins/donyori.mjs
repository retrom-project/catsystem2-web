// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv, anchorOffset } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';

function coneDirection(h, baseX, baseY, degrees) {
  const neg = h.Deg2Rad(-degrees),
    pos = h.Deg2Rad(degrees),
    mx = f(f(h.cos(neg) * baseX) - f(h.sin(neg) * baseY)),
    my = f(f(h.sin(neg) * baseX) + f(h.cos(neg) * baseY)),
    px = f(f(h.cos(pos) * baseX) - f(h.sin(pos) * baseY)),
    py = f(f(h.sin(pos) * baseX) + f(h.cos(pos) * baseY)),
    wx = h.sqrt(h.pow(f(px - mx), 2)),
    nx = f(f(f(h.frand() * wx) - f(wx * 0.5)) + baseX),
    wy = h.sqrt(h.pow(f(py - my), 2)),
    ny = f(f(f(h.frand() * wy) - f(wy * 0.5)) + baseY),
    len = f(Math.sqrt(f(f(f(ny * ny) + f(nx * nx)) + 0)));
  return len > 0 ? [f(nx / len), f(ny / len), f(0 / len)] : [nx, ny, 0];
}

function resetNormal(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, 0, 0, 0.5, 0.5);
  const sc = f(f(f(h.frand() * s.scale) * f(0.2)) + f(s.scale * f(0.8)));
  v.scale = sc;
  p.scale.set([sc, sc, 1]);
  const rot = f(h.frand() * f(Math.PI));
  p.rot.set([0, 0, rot]);
  alpha(p, 0);
  let dx = f(h.frand() - 0.5),
    dy = f(h.frand() - 0.5);
  const len = f(Math.sqrt(f(f(f(dy * dy) + f(dx * dx)) + 0)));
  if (len > 0) {
    dx = f(dx / len);
    dy = f(dy / len);
  }
  const rx = f(1 - s.minRatio[0]),
    ry = f(1 - s.minRatio[1]),
    x = f(f(f(f(h.frand() * rx) + s.minRatio[0]) * f(s.range[0] * dx)) + s.anchor[0]),
    y = f(f(f(f(h.frand() * ry) + s.minRatio[1]) * f(s.range[1] * dy)) + s.anchor[1]),
    z = f(sc + 0);
  v.pos = [x, y, z];
  p.pos.set(v.pos);
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
}

function resetSpecial(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, 0.5, 0, 0.5, 0.5);
  const start = [s.anchor[0], f(f(s.scale * 400) + s.anchor[1]), 0];
  p.pos.set(start);
  const sc = f(f(f(h.frand() * s.scale) * f(0.3)) + f(s.scale * 0.5));
  v.scale = sc;
  p.scale.set([sc, sc, 1]);
  alpha(p, 0);
  let dirX = (h.rand() & 1) !== 0 ? -1 : 1,
    dirY = -0.5;
  const len = f(Math.sqrt(f(f(f(dirX * dirX) + 0.25) + 0)));
  if (len > 0) {
    dirX = f(dirX / len);
    dirY = f(-0.5 / len);
  }
  const dir = coneDirection(h, dirX, dirY, 60),
    dist = f(f(f(h.frand() * s.range[0]) * f(0.2)) + f(s.range[0] * f(0.8))),
    end = [f(start[0] + f(dir[0] * dist)), f(start[1] + f(dir[1] * dist)), 0];
  if (!v.path) v.path = spline();
  clearSpline(v.path);
  addPoint(v.path, start);
  addPoint(v.path, end);
  const total =
    (s.specialDurations[0] +
      s.specialDurations[1] +
      s.specialDurations[2] +
      s.specialDurations[3]) |
    0;
  prepareSpline(v.path, f(total), 1);
  v.tick = s.specialDurations[0];
  v.mark = 0;
  v.mode = 0;
}

export const donyori = {
  name: 'donyori-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1], 0];
    s.scale = f(r[2] / 100);
    s.range = [r[3], r[4]];
    s.minRatio = [f(r[5] / 100), f(r[6] / 100)];
    s.fadeIn = integer(r[7]);
    s.fadeOut = integer(r[8]);
    s.specialDurations = [integer(r[9]), integer(r[10]), integer(r[11]), integer(r[12])];
    s.active = 1;
    s.particles = Array.from({ length: instance.count }, () => ({}));
    for (let i = 0; i < instance.count; i++) {
      if (i % 40 === 39) resetSpecial(instance, i);
      else resetNormal(instance, i);
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if ((h.rand() >>> 0) % 1 === 0) s.active++;
    s.active = Math.min(s.active, instance.count);
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (i % 40 === 39) {
        const e = (v.tick - v.mark) | 0;
        if (v.mode === 0) {
          p.pos.set(sampleSpline(v.path, f(v.tick)));
          p.rot.z = f(p.rot.z + f(0.02));
          if (v.tick > s.specialDurations[0]) {
            v.mode = 1;
            v.mark = v.tick;
          }
        } else if (v.mode === 1) {
          p.pos.set(sampleSpline(v.path, f(v.tick)));
          p.rot.z = f(p.rot.z + f(0.02));
          p.scale.x = f(f(h.TriWave(f(v.tick), 180) / 20) + v.scale);
          p.scale.y = f(v.scale - f(h.TriWave(f(v.tick), 180) / 40));
          p.scale.z = 1;
          opacity(p, h.LinearInt(0, 80, 0, f(s.specialDurations[1]), f(e)));
          if (e > s.specialDurations[1]) {
            v.mode = 2;
            v.mark = v.tick;
          }
        } else if (v.mode === 2) {
          p.pos.set(sampleSpline(v.path, f(v.tick)));
          p.rot.z = f(p.rot.z + f(0.02));
          p.scale.x = f(f(h.TriWave(f(v.tick), 180) / 20) + v.scale);
          p.scale.y = f(v.scale - f(h.TriWave(f(v.tick), 180) / 40));
          p.scale.z = 1;
          if (e > s.specialDurations[2]) {
            v.mode = 3;
            v.mark = v.tick;
          }
        } else if (v.mode === 3) {
          p.pos.set(sampleSpline(v.path, f(v.tick)));
          p.rot.z = f(p.rot.z + f(0.01));
          p.scale.x = f(p.scale.x + f(0.002));
          opacity(p, h.LinearInt(80, 0, 0, f(s.specialDurations[3]), f(e)));
          if (e > s.specialDurations[3]) {
            v.mode = 4;
            v.mark = v.tick;
          }
        } else {
          resetSpecial(instance, i);
        }
      } else {
        const e = (v.tick - v.mark) | 0;
        if (v.mode === 0) {
          p.pos.set(v.pos);
          p.scale.x = f(p.scale.x * f(1.001));
          p.scale.y = f(p.scale.y * f(1.001));
          opacity(p, h.LinearInt(0, 255, 0, f(s.fadeIn), f(e)));
          if (v.tick > s.fadeIn) {
            v.mode = 1;
            v.mark = v.tick;
          }
        } else if (v.mode === 1) {
          p.pos.set(v.pos);
          p.scale.x = f(p.scale.x * f(1.001));
          p.scale.y = f(p.scale.y * f(1.001));
          opacity(p, h.LinearInt(255, 0, 0, f(s.fadeOut), f(e)));
          if (e > s.fadeOut) {
            v.mode = 2;
            v.mark = v.tick;
          }
        } else {
          resetNormal(instance, i);
        }
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
    }
  },
};
