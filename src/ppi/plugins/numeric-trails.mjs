// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { identity } from '../../motion/matrix.mjs';
import { rotate } from './mesh-math.mjs';
const colors = [
  [240, 240, 240],
  [10, 255, 255],
  [255, 10, 255],
  [255, 255, 10],
  [10, 10, 255],
  [10, 255, 10],
  [255, 10, 10],
];
function norm(v) {
  const length = f(Math.sqrt(f(f(f(v[1] * v[1]) + f(v[0] * v[0])) + f(v[2] * v[2]))));
  return length > 0 ? v.map((x) => f(x / length)) : v;
}
function turn(v, angle) {
  const m = rotate(identity(), 'z', angle),
    [x, y, z] = v;
  return [
    f(f(f(f(m[8] * z) + f(m[0] * x)) + f(m[4] * y)) + m[12]),
    f(f(f(f(m[5] * y) + f(m[1] * x)) + f(m[9] * z)) + m[13]),
    f(f(f(f(x * m[2]) + f(y * m[6])) + f(z * m[10])) + m[14]),
  ];
}
const sample = (path, time) => sampleSpline(path, f(time), path.output);
export const o_150102 = {
  name: 'o-150102-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      divisor = Math.floor(instance.count / 7);
    s.heads = divisor ? Math.floor(instance.count / divisor) : instance.count;
    s.tails = divisor ? divisor - 1 : 0;
    s.start = [r[0], r[1], 0];
    s.end = [r[2], r[3], 0];
    s.size = f(r[4] / 100);
    s.duration = integer(r[5]);
    s.particles = Array.from({ length: instance.count }, (_, index) => ({
      tick: 0,
      mark: 0,
      mode: 0,
      path: spline(index < s.heads ? 5 : 2),
    }));
    instance.blendMode = 1;
    const vector = s.end.map((x, a) => f(x - s.start[a])),
      radius = f(
        Math.sqrt(
          f(f(f(vector[1] * vector[1]) + f(vector[0] * vector[0])) + f(vector[2] * vector[2])),
        ),
      );
    for (let n = 0; n < s.heads; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        spread = instance.host.Deg2Rad(140),
        angle = instance.host.LinearInt(
          f(f(-spread) * 0.5),
          f(spread * 0.5),
          0,
          100,
          f(f(n) * f(16.66666603088379)),
        ),
        direction = norm(turn(vector, angle));
      opacity(p, 0);
      p.pos.set(s.start);
      v.previous = [...s.start];
      v.size = s.size;
      clearSpline(v.path);
      addPoint(v.path, s.start);
      let distance = radius;
      for (let k = 0; k < 4; k++) {
        if (k) distance = f(distance * f(1.01));
        addPoint(
          v.path,
          direction.map((x, a) => f(s.start[a] + f(x * distance))),
        );
      }
      prepareSpline(v.path, f(s.duration), v.path.total);
      for (let j = 0; j < s.tails; j++) {
        const tail = instance.particle(s.heads + n * s.tails + j),
          node = s.particles[s.heads + n * s.tails + j];
        node.angle = f(instance.host.frand() * f(Math.PI));
        const tile = Math.min((instance.host.rand() & 3) + 2, 3);
        uv(tail, (tile & 1) * 0.5, (tile >> 1) * 0.5, 0.5, 0.5);
        tail.base.x = f(instance.parameters.width * 0.5);
        tail.base.y = f(instance.parameters.height * 0.5);
        const [r, g, b] = colors[n] ?? [0, 0, 0];
        for (const vertex of tail.vertices) vertex.color = (b << 16) | (g << 8) | r;
      }
    }
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    for (let n = 0; n < s.heads; n++) {
      const p = instance.particle(n),
        v = s.particles[n];
      if (v.mode === 0) {
        p.pos.set(sample(v.path, v.tick));
        if (v.tick > s.duration) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1 && v.tick > 60) {
        v.mode = 2;
        v.mark = v.tick;
      }
      v.size = f(v.size * f(0.94));
      let emitted = 0;
      for (let j = 0; j < s.tails && v.mode === 0; j++) {
        const index = s.heads + n * s.tails + j,
          node = s.particles[index],
          tail = instance.particle(index);
        if (node.mode) continue;
        const x = h.LinearInt(v.previous[0], p.pos.x, 0, 1, f(h.frand())),
          y = h.LinearInt(v.previous[1], p.pos.y, 0, 1, f(h.frand())),
          width = f(v.size + v.size);
        tail.pos.set([
          f(f(f(f(h.frand() * 100) - 50) * width) + x),
          f(f(f(f(h.frand() * 100) - 50) * width) + y),
          f(f(f(h.frand() * 60) * width) + p.pos.z),
        ]);
        tail.rot.z = p.rot.z;
        clearSpline(node.path);
        addPoint(node.path, [...tail.pos]);
        let direction = v.previous.map((x, a) => f(x - p.pos[a]));
        const length = f(
          Math.sqrt(
            f(
              f(f(direction[1] * direction[1]) + f(direction[0] * direction[0])) +
                f(direction[2] * direction[2]),
            ),
          ),
        );
        if (length < f(0.001)) {
          const a = Array.from(sample(v.path, node.tick)),
            b = Array.from(sample(v.path, (node.tick + 1) | 0));
          direction = b.map((x, k) => f(x - a[k]));
        }
        direction = norm(direction);
        const angleLimit = h.Deg2Rad(30),
          angle = h.LinearInt(f(-angleLimit), angleLimit, 0, 100, f(h.frand() * 100)),
          rotated = norm(turn(direction, angle)),
          distance = f(f(h.frand() * 50) + 50);
        addPoint(
          node.path,
          rotated.map((x, a) => f(p.pos[a] + f(x * distance))),
        );
        prepareSpline(node.path, 120, f(node.path.total / 10));
        tail.scale.set(p.scale);
        const size = tail.vertices[0].u <= f(0.4) ? v.size : f(v.size * f(0.7));
        tail.scale.x = size;
        tail.scale.y = size;
        node.angle = f(h.frand() * f(Math.PI));
        node.alpha = h.rand() % 200;
        node.mode = 1;
        if (++emitted > 16) break;
      }
      for (let j = 0; j < s.tails; j++) {
        const index = s.heads + n * s.tails + j,
          node = s.particles[index],
          tail = instance.particle(index);
        if (!node.mode) continue;
        tail.pos.set(sample(node.path, node.tick));
        node.angle = f(f(h.frand() * 0.04) + node.angle);
        tail.rot.z = node.angle;
        tail.scale.x = f(tail.scale.x * f(0.99));
        tail.scale.y = f(f(0.99) * tail.scale.y);
        const base = f(integer(h.LinearInt(f(node.alpha), 0, 0, 120, f(node.tick))));
        opacity(tail, integer(f(f(f(h.frand() * f(0.6)) * base) + f(base * f(0.4)))));
        node.tick = (node.tick + step) | 0;
        if (node.tick >= 120) {
          node.tick = 0;
          node.mode = 0;
          opacity(tail, 0);
        }
      }
      v.previous = Array.from(p.pos);
      v.tick = (v.tick + step) | 0;
    }
  },
};
