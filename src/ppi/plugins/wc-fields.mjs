// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, anchorOffset } from './common.mjs';
function resetDark(instance, index) {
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
  v.pos = [0, 0, 0];
  p.scale.set([s.size, s.size, 1]);
  p.rot.z = f(h.frand() * f(Math.PI * 2));
  v.spin = f(f(f(f(h.frand()) * 2) - 1) * f(0.01));
  const signX = f(f(h.frand() * 2) - 1),
    x = f(h.frand() * signX),
    signY = f(f(h.frand() * 2) - 1),
    y = f(h.frand() * signY),
    length = f(Math.sqrt(f(f(f(x * x) + f(y * y)) + 0))),
    velocity = length > 0 ? [f(x / length), f(y / length), f(0 / length)] : [x, y, 0],
    speed = f(f(h.frand() * f(0.025)) + 0.75);
  v.velocity = velocity.map((value) => f(value * speed));
  v.durations = [
    integer(f(f(f(f(f(h.frand()) * 2) - 1) * 15) + 30)),
    30,
    integer(f(f(f(f(f(h.frand()) * 2) - 1) * 20) + 60)),
  ];
  v.total = (v.durations[0] + v.durations[1] + v.durations[2]) | 0;
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
  alpha(p, 0);
}
export const wc_dark = {
  name: 'wc-dark-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1], 0];
    s.gravity = f(r[2] / 1000);
    s.alpha = integer(r[3]);
    s.size = f(r[4] / 100);
    if (r[5] !== 0) instance.blendMode = 1;
    s.active = 1;
    s.counter = 0;
    s.particles = Array.from({ length: instance.count }, () => ({}));
    for (let n = 0; n < instance.count; n++) resetDark(instance, n);
  },
  exec(instance) {
    if (!instance.count) return;
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if (s.counter > 3) {
      s.active = Math.min(s.active + 1, instance.count);
      s.counter = 0;
    }
    for (let n = 0; n < s.active; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        e = (v.tick - v.mark) | 0;
      if (v.mode < 3) {
        v.velocity[1] = f(v.velocity[1] + s.gravity);
        v.pos[0] = f(v.pos[0] + v.velocity[0]);
        v.pos[1] = f(v.pos[1] + v.velocity[1]);
        p.pos.set([f(v.pos[0] + s.anchor[0]), f(s.anchor[1] + v.pos[1]), s.anchor[2]]);
        p.scale.x = p.scale.y = h.LinearInt(s.size, f(s.size * 2), 0, f(v.total), f(v.tick));
        if (v.mode === 0) opacity(p, h.LinearInt(0, f(s.alpha), 0, f(v.durations[0]), f(e)));
        else if (v.mode === 2) opacity(p, h.LinearInt(f(s.alpha), 0, 0, f(v.durations[2]), f(e)));
        p.rot.z = f(v.spin + p.rot.z);
        if (e > v.durations[v.mode]) {
          v.mode++;
          v.mark = v.tick;
        }
      } else {
        p.pos.x = s.anchor[0];
        p.pos.y = s.anchor[1];
        resetDark(instance, n);
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
    s.counter++;
  },
};
