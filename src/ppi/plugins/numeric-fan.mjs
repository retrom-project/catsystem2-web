// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { normalize, turnZ } from './mesh-math.mjs';
const spin = (host) => f(f(host.frand() * f(Math.PI)) - f(Math.PI * 0.5));
export const s_040103 = {
  name: 's-040103-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      divisor = integer(r[0]) >>> 0;
    s.heads = divisor ? Math.floor(instance.count / divisor) : instance.count;
    s.tails = divisor ? divisor - 1 : 0;
    s.envelopes = [spline(3), spline(3)];
    for (let n = 0; n < 2; n++) {
      for (let j = 0; j < 3; j++)
        addPoint(s.envelopes[n], [r[1 + n * 6 + j * 2], r[2 + n * 6 + j * 2], 0]);
      prepareSpline(s.envelopes[n], 100, f(s.envelopes[n].total * 1.5));
    }
    s.size = f(r[13] / 100);
    s.durations = [r[14], r[15], r[16]];
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, (_, n) => ({
      tick: 0,
      mark: 0,
      mode: 0,
      spin: 0,
      path: spline(n < s.heads ? 3 : 4),
    }));
    for (let n = 0; n < s.heads; n++) {
      const p = instance.particle(n),
        v = s.particles[n];
      p.base.x = f(instance.parameters.width * 0.5);
      p.base.y = f(instance.parameters.height * 0.5);
      uv(p, 0.5, 0, 0.5, 0.5);
      opacity(p, 128);
      p.scale.set([s.size, s.size, 1]);
      for (const time of [0, 50, 100]) {
        const a = sampleSpline(s.envelopes[0], time),
          b = sampleSpline(s.envelopes[1], time),
          point = [
            f(a[0] + f(f(f(a[0] - b[0]) / f(s.heads)) * f(n))),
            f(a[1] + f(f(n) * f(f(a[1] - b[1]) / f(s.heads)))),
            0,
          ];
        addPoint(v.path, point);
        if (!time) p.pos.set(point);
      }
      prepareSpline(v.path, s.durations[1], f(v.path.total * 0.5));
      v.previous = Array.from(p.pos);
      v.spin = spin(instance.host);
      for (let j = 0; j < s.tails; j++) {
        const tail = instance.particle(s.heads + n * s.tails + j);
        tail.pos.set(p.pos);
        tail.base.x = p.base.x;
        tail.base.y = p.base.y;
        uv(tail, 0.5, 0.5, 0.5, 0.5);
        for (let k = 0; k < 4; k++) tail.vertices[k].color = p.vertices[k].color & 0xffffff;
      }
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    for (let n = 0; n < s.heads; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        elapsed = (v.tick - v.mark) | 0;
      if (v.mode === 0) {
        opacity(p, h.LinearInt(0, 128, 0, s.durations[0], f(v.tick)));
        if (v.tick > s.durations[0]) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        p.pos.set(sampleSpline(v.path, f(elapsed)));
        p.rot.z = f(v.spin + p.rot.z);
        if (elapsed > s.durations[1]) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        p.rot.z = f(v.spin + p.rot.z);
        opacity(p, h.LinearInt(128, 0, 0, s.durations[2], f(elapsed)));
        if (elapsed > s.durations[2]) {
          v.mode = 3;
          v.mark = v.tick;
          opacity(p, 0);
        }
      }
      if (v.mode === 1)
        for (let j = 0; j < s.tails; j++) {
          const node = s.particles[s.heads + n * s.tails + j],
            tail = instance.particle(s.heads + n * s.tails + j);
          if (node.mode) continue;
          tail.pos.set(p.pos);
          tail.rot.z = p.rot.z;
          clearSpline(node.path);
          addPoint(node.path, Array.from(tail.pos));
          let direction = Array.from(p.pos, (x, a) => f(v.previous[a] - x));
          const length = f(
            Math.sqrt(
              f(
                f(f(direction[0] * direction[0]) + f(direction[1] * direction[1])) +
                  f(direction[2] * direction[2]),
              ),
            ),
          );
          if (length < f(0.001)) {
            const a = Array.from(sampleSpline(v.path, f(node.tick))),
              b = sampleSpline(v.path, f((node.tick + 1) | 0));
            direction = Array.from(b, (x, k) => f(x - a[k]));
          }
          direction = normalize(direction);
          for (const [degrees, radius] of [
            [50, 10],
            [80, 20],
            [90, 20],
          ]) {
            const limit = h.Deg2Rad(degrees),
              angle = h.LinearInt(f(-limit), limit, 0, 100, f(h.frand() * 100)),
              rotated = normalize(turnZ(direction, angle)),
              distance = f(f(h.frand() * radius) + radius);
            addPoint(
              node.path,
              rotated.map((x, a) => f(f(x * distance) + p.pos[a])),
            );
          }
          prepareSpline(node.path, f(s.tails), f(node.path.total / 10));
          tail.base.set(p.base);
          tail.scale.set([f(p.scale.x * f(0.4)), f(f(0.4) * p.scale.y), p.scale.z]);
          // The original callback updates the controller's spin at emission;
          // the tail's independently initialized spin remains unchanged.
          v.spin = spin(h);
          node.mode = 1;
          break;
        }
      for (let j = 0; j < s.tails; j++) {
        const node = s.particles[s.heads + n * s.tails + j],
          tail = instance.particle(s.heads + n * s.tails + j);
        if (!node.mode) continue;
        tail.scale.x = f(tail.scale.x * f(0.999));
        tail.scale.y = f(f(0.999) * tail.scale.y);
        tail.pos.set(sampleSpline(node.path, f(node.tick)));
        tail.rot.z = f(node.spin + tail.rot.z);
        opacity(tail, h.LinearInt(90, 0, 0, f(s.tails), f(node.tick)));
        node.tick = (node.tick + step) | 0;
        if (node.tick >= s.tails) {
          node.tick = 0;
          node.mode = 0;
          opacity(tail, 0);
        }
      }
      v.tick = (v.tick + step) | 0;
      v.previous = Array.from(p.pos);
    }
  },
};
