// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv } from './common.mjs';
function reset(instance, index) {
  const s = instance.state,
    v = s.particles[index],
    p = instance.particle(index),
    h = instance.host,
    tile = h.rand() & 3;
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  uv(p, (tile & 1) * 0.5, (tile >> 1) * 0.5, 0.5, 0.5);
  v.pos = [0, 0, 0];
  p.scale.set([s.size, s.size, 1]);
  p.rot.z = f(h.frand() * f(Math.PI * 2));
  v.spin = f(f(f(h.frand() * 2) - 1) * f(0.01));
  const x = f(f(h.frand() * 2) - 1),
    vx = f(h.frand() * x),
    y = f(f(h.frand() * 2) - 1),
    vy = f(h.frand() * y),
    length = f(Math.sqrt(f(f(f(vx * vx) + f(vy * vy)) + 0)));
  v.velocity = length > 0 ? [f(vx / length), f(vy / length), 0] : [vx, vy, 0];
  const speed = f(f(h.frand() * 0.025) + 0.75);
  v.velocity = v.velocity.map((x) => f(x * speed));
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
  v.durations = [
    integer(f(f(f(f(h.frand() * 2) - 1) * 15) + 30)),
    30,
    integer(f(f(f(f(h.frand() * 2) - 1) * 20) + 60)),
  ];
  v.duration = (v.durations[0] + v.durations[1] + v.durations[2]) | 0;
  alpha(p, 0);
}
export const dark_tri = {
  name: 'dark-tri-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.centers = [
      [r[0], r[1], 0],
      [r[2], r[3], 0],
      [r[4], r[5], 0],
    ];
    s.gravity = f(r[6] / 1000);
    s.alpha = integer(r[7]);
    s.size = f(r[8] / 100);
    s.sizeParameter = r[8];
    if (r[9] !== 0) instance.blendMode = 1;
    s.active = 1;
    s.activation = 0;
    s.particles = Array.from({ length: instance.count }, () => ({}));
    for (let n = 0; n < instance.count; n++) reset(instance, n);
  },
  exec(instance) {
    const s = instance.state,
      r = instance.parameters.values,
      h = instance.host,
      step = delta(instance);
    if (r[8] !== s.sizeParameter) {
      s.sizeParameter = r[8];
      s.size = f(r[8] / 100);
      s.centers = [
        [r[0], r[1], 0],
        [r[2], r[3], 0],
        [r[4], r[5], 0],
      ];
    }
    if (s.activation > 3) {
      s.active = Math.min(s.active + 1, instance.count);
      s.activation = 0;
    }
    for (let n = 0; n < Math.min(s.active, instance.count); n++) {
      const v = s.particles[n],
        p = instance.particle(n),
        center = s.centers[n % 3],
        elapsed = (v.tick - v.mark) | 0;
      if (v.mode < 3) {
        if (v.mode === 0) v.size = s.size;
        v.velocity[1] = f(s.gravity + v.velocity[1]);
        v.pos[0] = f(v.velocity[0] + v.pos[0]);
        v.pos[1] = f(v.velocity[1] + v.pos[1]);
        p.pos.set([f(center[0] + v.pos[0]), f(center[1] + v.pos[1]), center[2]]);
        const size = h.LinearInt(v.size, f(v.size * 2), 0, f(v.duration), f(v.tick));
        p.scale.x = size;
        p.scale.y = size;
        p.rot.z = f(v.spin + p.rot.z);
        if (v.mode === 0) opacity(p, h.LinearInt(0, f(s.alpha), 0, f(v.durations[0]), f(elapsed)));
        else if (v.mode === 2)
          opacity(p, h.LinearInt(f(s.alpha), 0, 0, f(v.durations[2]), f(elapsed)));
        if (elapsed > v.durations[v.mode]) {
          v.mode++;
          v.mark = v.tick;
        }
      } else {
        p.pos.x = center[0];
        p.pos.y = center[1];
        reset(instance, n);
      }
      p.pos.x = f(p.pos.x + instance.attachPos[0]);
      p.pos.y = f(p.pos.y + instance.attachPos[1]);
      v.tick = (v.tick + step) | 0;
    }
    s.activation++;
  },
};
