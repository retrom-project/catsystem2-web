// SPDX-License-Identifier: MPL-2.0
import { f, integer, opacity, uv, anchorOffset } from './common.mjs';
function reset(instance, index, orbit) {
  const s = instance.state,
    v = s.particles[index],
    p = instance.particle(index),
    h = instance.host,
    choice = h.rand() % 10,
    tile = choice < 2 ? choice : choice === 2 ? 3 : 2;
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, (tile & 1) * 0.5, (tile >> 1) * 0.5, 0.5, 0.5);
  const size = f(f(f(f(h.frand() * 2) - 1) * s.size[1]) + s.size[0]);
  p.scale.set([size, size, 1]);
  const red = (h.rand() % 31) + 225,
    green = (h.rand() % 31) + 225,
    blue = (h.rand() % 31) + 225,
    color = (blue << 16) | (green << 8) | red;
  for (const vertex of p.vertices) vertex.color = color;
  if (orbit) {
    const radians = h.Deg2Rad(f(h.frand() * 360));
    v.angle = f(integer(f(radians * 1000)) / 1000);
    const direction = f(f(h.frand() * 2) - 1);
    v.spin = f(f(h.frand() * f(0.1)) * direction);
    v.radius = f(f(f(f(h.frand() * 2) - 1) * 50) + s.radius);
    v.y = f(f(f(f(h.frand() * 2) - 1) * s.range[1]) + s.range[1]);
    v.alpha = integer(
      Math.max(0, Math.min(255, f(f(f(f(h.frand() * 2) - 1) * f(s.alpha)) + f(s.alpha)))),
    );
    v.tick = 0;
    v.mark = 0;
    v.mode = 0;
    v.duration = integer(f(f(f(f(h.frand() * 2) - 1) * f(s.duration)) + f(s.duration)));
    return;
  }
  v.pos = [
    f(f(f(f(h.frand() * 2) - 1) * s.range[0]) + s.current[0]),
    f(f(f(f(h.frand() * 2) - 1) * s.range[1]) + s.current[1]),
    f(h.frand() * 5),
  ];
  let x = f(h.frand());
  if (!(h.rand() & 1)) x = f(x * -1);
  let y = f(h.frand());
  if (!(h.rand() & 1)) y = f(y * -1);
  const length = f(Math.sqrt(f(f(f(x * x) + f(y * y)) + 0)));
  if (length > 0) {
    x = f(x / length);
    y = f(y / length);
  }
  const speed = f(f(f(f(h.frand() * 2) - 1) * s.speed[1]) + s.speed[0]);
  v.velocity = [f(x * speed), f(y * speed), 0];
  v.alpha = integer(
    Math.max(0, Math.min(255, f(f(f(f(h.frand() * 2) - 1) * f(s.alpha)) + f(s.alpha)))),
  );
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
  v.duration = f(f(f(f(h.frand() * 2) - 1) * f(s.duration)) + f(s.duration));
}
function definition(orbit) {
  return {
    name: orbit ? 'digiring-js' : 'digi-js',
    apiVersion: 0x20001,
    init(instance) {
      const s = instance.state,
        r = instance.parameters.values;
      s.start = [r[0], r[1], 0];
      s.end = [r[2], r[3], 0];
      s.current = [...s.start];
      s.emission = integer(r[4]);
      s.speed = [f(r[5] / 100), f(r[6] / 100)];
      s.size = [f(r[7] / 1000), f(r[8] / 1000)];
      s.range = [r[9], r[10]];
      s.radius = r[11];
      s.duration = integer(r[orbit ? 12 : 11]);
      s.alpha = integer(r[orbit ? 13 : 12]);
      s.elapsed = 0;
      if (orbit ? integer(r[14]) !== 0 : r[13] !== 0) instance.blendMode = 1;
      s.particles = Array.from({ length: instance.count }, () => ({}));
      for (let n = 0; n < instance.count; n++) reset(instance, n, orbit);
    },
    exec(instance) {
      const s = instance.state,
        h = instance.host,
        unsigned = f((instance.frame - instance.before) >>> 0),
        step = integer(unsigned),
        offset = anchorOffset(instance);
      for (let a = 0; a < 2; a++)
        s.current[a] = h.LinearInt(s.start[a], s.end[a], 0, f(s.emission), s.elapsed);
      for (let n = 0; n < instance.count; n++) {
        const v = s.particles[n],
          p = instance.particle(n);
        if (v.mode !== 0) {
          if (f(s.emission) > s.elapsed) reset(instance, n, orbit);
        } else {
          const elapsed = (v.tick - v.mark) | 0;
          if (orbit) {
            v.angle = f(v.spin + v.angle);
            p.pos.x = f(f(h.sin(v.angle) * f(-v.radius)) + s.current[0]);
            p.pos.y = f(v.y + s.current[1]);
            p.pos.z = f(h.cos(v.angle) * v.radius);
            const vector = [f(s.current[0] - p.pos.x), 0, f(0 - p.pos.z)];
            h.VecNormalize(vector);
            let angle = h.acos(f(f(f(vector[1] * 0) + f(vector[0] * 0)) - f(vector[2] * 1)));
            if (f(f(f(vector[1] * 0) - f(vector[0] * 1)) + f(vector[2] * 0)) < 0)
              angle = f(angle * -1);
            p.rot.y = angle;
          } else {
            v.pos[0] = f(v.velocity[0] + v.pos[0]);
            v.pos[1] = f(v.velocity[1] + v.pos[1]);
            p.pos.x = v.pos[0];
            p.pos.y = v.pos[1];
          }
          opacity(p, h.LinearInt(f(v.alpha), 0, 0, v.duration, f(elapsed)));
          if ((orbit ? elapsed : f(elapsed)) > v.duration) {
            v.mode = 3;
            v.mark = v.tick;
          }
        }
        p.pos.x = f(p.pos.x + offset[0]);
        p.pos.y = f(p.pos.y + offset[1]);
        v.tick = (v.tick + step) | 0;
      }
      s.elapsed = f(s.elapsed + unsigned);
    },
  };
}
export const digi = definition(false),
  digiring = definition(true);
