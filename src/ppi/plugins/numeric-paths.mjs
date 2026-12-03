// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { identity } from '../../motion/matrix.mjs';
import { rotate } from './mesh-math.mjs';

function reset(instance, index) {
  const s = instance.state,
    v = s.particles[index],
    p = instance.particle(index),
    h = instance.host;
  const tile = Math.min(h.rand() % 30, 3);
  uv(p, (tile & 1) * 0.5, (tile >> 1) * 0.5, 0.5, 0.5);
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  const size = f(f(h.frand() * s.size) + s.size);
  p.scale.set([size, size, 1]);
  opacity(p, 0);
  p.pos.set(s.start);
  p.rot.set([tile < 2 ? f(0.2) : 0, tile < 2 ? f(0.9) : 0, f(h.frand() * f(Math.PI))]);
  v.tick = 0;
  v.mode = 0;
  v.mark ??= 0;
  const time = f(h.frand() * 100),
    angle = h.LinearInt(f(f(-s.angle) * 0.5), f(s.angle * 0.5), 0, 100, time),
    matrix = rotate(identity(), 'z', angle),
    d = s.end.map((x, a) => f(x - s.start[a]));
  let direction = [
    f(f(f(f(matrix[8] * d[2]) + f(matrix[4] * d[1])) + f(matrix[0] * d[0])) + matrix[12]),
    f(f(f(f(matrix[1] * d[0]) + f(matrix[5] * d[1])) + f(matrix[9] * d[2])) + matrix[13]),
    f(f(f(f(d[1] * matrix[6]) + f(d[0] * matrix[2])) + f(d[2] * matrix[10])) + matrix[14]),
  ].map((x, a) => f(s.start[a] + x));
  const length = f(
    Math.sqrt(
      f(
        f(f(direction[2] * direction[2]) + f(direction[0] * direction[0])) +
          f(direction[1] * direction[1]),
      ),
    ),
  );
  if (length > 0) direction = direction.map((x) => f(x / length));
  const half = f(f(Math.sqrt(f(f(f(d[1] * d[1]) + f(d[0] * d[0])) + f(d[2] * d[2])))) * 0.5),
    distance = f(f(h.frand() * half) + half);
  clearSpline(v.path);
  addPoint(v.path, s.start);
  addPoint(
    v.path,
    direction.map((x) => f(distance * x)),
  );
  prepareSpline(v.path, f((s.durations[0] + s.durations[1] + s.durations[2]) | 0), 1);
}
export const s_040102 = {
  name: 's-040102-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.start = [r[0], r[1], 0];
    s.end = [r[2], r[3], 0];
    s.size = f(r[4] / 1000);
    s.angle = instance.host.Deg2Rad(r[5]);
    s.durations = [integer(r[6]), integer(r[7]), integer(r[8])];
    const warm = integer(r[9]) !== 0;
    s.active = warm ? instance.count >>> 1 : 1;
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, () => ({ path: spline(2) }));
    for (let n = 0; n < instance.count; n++) {
      reset(instance, n);
      if (warm && n < s.active)
        s.particles[n].tick = integer(
          f(instance.host.frand() * f((s.durations[0] + s.durations[1] + s.durations[2]) | 0)),
        );
    }
  },
  exec(instance) {
    const s = instance.state,
      step = delta(instance);
    s.active = Math.min(s.active + 1, instance.count);
    for (let n = 0; n < s.active; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        elapsed = (v.tick - v.mark) | 0;
      if (v.mode < 3) {
        p.pos.set(sampleSpline(v.path, f(v.tick)));
        if (v.mode === 0)
          opacity(p, instance.host.LinearInt(0, 255, 0, f(s.durations[0]), f(v.tick)));
        else if (v.mode === 2)
          opacity(p, instance.host.LinearInt(255, 0, 0, f(s.durations[2]), f(elapsed)));
        if ((v.mode === 0 ? v.tick : elapsed) > s.durations[v.mode]) {
          v.mode++;
          v.mark = v.tick;
        }
      } else reset(instance, n);
      p.rot.z = f(p.rot.z + f(0.05));
      p.scale.x = f(p.scale.x * f(0.997));
      p.scale.y = f(f(0.997) * p.scale.y);
      v.tick = (v.tick + step) | 0;
    }
  },
};
