// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv } from './common.mjs';
import { normalize } from './mesh-math.mjs';
function reset(instance, index) {
  const s = instance.state,
    p = instance.particle(index),
    v = s.particles[index],
    h = instance.host;
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, 0, 0, 0.5, 0.5);
  p.scale.set([s.size, s.size, 1]);
  const direction = normalize([f(f(h.frand() * 100) - 50), f(f(h.frand() * 100) - 50), 0]),
    radius = f(h.frand() * s.radius),
    position = direction.map((x, a) => f(s.anchor[a] + f(radius * x)));
  p.pos.set([position[0], position[1], f(h.frand() * 50)]);
  const x = f(position[0] - s.anchor[0]),
    y = f(position[1] - s.anchor[1]),
    z = f(position[2] - 0),
    distance = f(Math.sqrt(f(f(f(y * y) + f(x * x)) + f(z * z)))),
    green = integer(h.LinearInt(150, 40, 0, 80, distance)) & 255;
  for (const vertex of p.vertices) vertex.color = (150 << 16) | (green << 8) | 20;
  v.tick = 0;
  v.mode = 0;
  v.mark ??= 0;
}
export const a_080102 = {
  name: 'a-080102-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1], 0];
    s.size = f(r[2] / 100);
    s.radius = r[3];
    s.speed = f(r[4] / 100);
    s.durations = [integer(r[5]), integer(r[6]), integer(r[7])];
    s.active = 1;
    instance.blendMode = 1;
    s.particles = Array.from({ length: instance.count }, () => ({}));
    for (let n = 0; n < instance.count; n++) reset(instance, n);
  },
  exec(instance) {
    const s = instance.state,
      step = delta(instance);
    s.active = Math.min((s.active + 2) | 0, instance.count);
    for (let n = 0; n < s.active; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        elapsed = (v.tick - v.mark) | 0;
      if (v.mode === 0) {
        opacity(p, instance.host.LinearInt(0, 150, 0, f(s.durations[0]), f(v.tick)));
        p.pos.y = f(p.pos.y - s.speed);
        if (v.tick > s.durations[1]) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        opacity(p, instance.host.LinearInt(150, 0, 0, f(s.durations[2]), f(elapsed)));
        p.pos.y = f(p.pos.y - f(s.speed * f(0.4)));
        if (elapsed > s.durations[2]) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else reset(instance, n);
      v.tick = (v.tick + step) | 0;
    }
  },
};
