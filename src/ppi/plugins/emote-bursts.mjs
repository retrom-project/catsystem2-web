// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, anchorOffset } from './common.mjs';

function resetSweatBurst(instance, index) {
  const state = instance.state,
    phase = state.particles[index],
    p = instance.particle(index),
    h = instance.host;
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  phase.size = f(f(f(f(h.frand()) * state.size) * f(0.2)) + f(state.size * f(0.8)));
  p.scale.set([0, 0, 1]);
  // The original consumes randomized durations, although Exec uses the parameters.
  for (const duration of state.durations)
    integer(f(f(f(f(h.frand()) * duration) * 0.5) + f(duration * 0.5)));
  alpha(p, 0);
  const direction = index % 2 === 0 ? 1 : -1,
    theta = h.Deg2Rad(state.angle),
    minus = h.Deg2Rad(f(-state.angle)),
    leftX = f(h.cos(minus) * direction),
    leftY = f(h.sin(minus) * direction),
    rightX = f(h.cos(theta) * direction),
    rightY = f(h.sin(theta) * direction),
    rangeX = h.sqrt(h.pow(f(rightX - leftX), 2)),
    rangeY = h.sqrt(h.pow(f(rightY - leftY), 2)),
    x = f(f(f(f(h.frand()) * rangeX) - f(rangeX * 0.5)) + direction),
    y = f(f(f(f(h.frand()) * rangeY) - f(rangeY * 0.5)) + 0),
    norm = f(Math.sqrt(f(f(f(x * x) + f(y * y)) + 0))),
    normalized = norm > 0 ? [f(x / norm), f(y / norm), f(0 / norm)] : [x, y, 0],
    distance = f(h.frand() * state.distance + state.distance);
  phase.pos = normalized.map((value, n) => f(f(value * distance) + (n < 2 ? state.anchor[n] : 0)));
  phase.tick = 0;
  phase.mark = 0;
  phase.mode = 0;
}
export const asease = {
  name: 'asease-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1]];
    s.size = f(r[2] / 100);
    s.distance = r[3];
    s.angle = r[4];
    s.durations = [r[5], r[6]];
    s.active = 0;
    s.particles = Array.from({ length: instance.count }, () => ({}));
    for (let n = 0; n < instance.count; n++) resetSweatBurst(instance, n);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if ((h.rand() & 1) === 0) s.active++;
    s.active = Math.min(s.active, instance.count);
    for (let n = 0; n < s.active; n++) {
      const p = instance.particle(n),
        v = s.particles[n];
      if (v.mode === 0) {
        p.pos.set(v.pos);
        p.scale.x = p.scale.y = h.LinearInt(0, v.size, 0, s.durations[0], f(v.tick));
        p.scale.z = 1;
        const a = integer(h.LinearInt(0, 255, 0, s.durations[0], f(v.tick))) & 255;
        for (const vertex of p.vertices)
          vertex.color = ((vertex.color & 0xffffff) | (a << 24)) >>> 0;
        if (f(v.tick) > s.durations[0]) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        const elapsed = f((v.tick - v.mark) | 0);
        p.pos.set(v.pos);
        p.scale.x = p.scale.y = h.LinearInt(f(v.size * f(1.3)), v.size, 0, s.durations[1], elapsed);
        p.scale.z = 1;
        if (elapsed > s.durations[1]) {
          v.mode = 10;
          v.mark = v.tick;
        }
      } else resetSweatBurst(instance, n);
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
  },
};
