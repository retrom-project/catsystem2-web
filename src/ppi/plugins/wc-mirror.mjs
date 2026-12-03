// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, anchorOffset } from './common.mjs';
function randomDuration(host, value) {
  const n = f(value);
  return integer(f(f(f(f(f(f(host.frand()) * 2) - 1) * n) * 0.5) + n));
}
function reset(instance, index, coloredVertices) {
  const s = instance.state,
    h = instance.host,
    v = s.particles[index],
    p = instance.particle(index),
    size = f(f(f(f(f(h.frand()) * 2) - 1) * s.sizeRange) + s.size);
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = instance.parameters.height;
  p.scale.set([size, f(size * 6), 1]);
  for (let n = 0; n < coloredVertices; n++) {
    const channel = h.rand() % 3,
      r = (h.rand() % (channel === 0 ? 31 : 30)) + (channel === 0 ? 225 : 0),
      g = (h.rand() % (channel === 1 ? 31 : 30)) + (channel === 1 ? 225 : 0),
      b = (h.rand() % (channel === 2 ? 31 : 30)) + (channel === 2 ? 225 : 0);
    p.vertices[n].color = ((b << 16) | (g << 8) | r) >>> 0;
  }
  for (let n = coloredVertices; n < 4; n++) p.vertices[n].color &= 0xffffff;
  v.angle = f(integer(f(h.Deg2Rad(f(h.frand() * 360)) * 1000)) / 1000);
  const sign = f(f(h.frand() * 2) - 1);
  v.spin = f(f(h.frand() * f(0.01)) * sign);
  v.radius = f(f(f(f(f(f(h.frand()) * 2) - 1) * s.radius) * 0.5) + s.radius);
  const a = f(s.alpha),
    alpha = f(f(f(f(f(h.frand()) * 2) - 1) * a) + a);
  v.alpha = integer(Math.max(0, Math.min(255, alpha)));
  v.durations = s.durations.map((value) => randomDuration(h, value));
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
}
function mirror(coloredVertices) {
  return {
    name: coloredVertices === 2 ? 'wc-mirror-js' : 'wc-prism-js',
    apiVersion: 0x20001,
    init(instance) {
      const s = instance.state,
        r = instance.parameters.values;
      s.anchor = [r[0], r[1], 0];
      s.tilt = Math.max(0, Math.min(f(Math.PI * 0.5), instance.host.Deg2Rad(r[3])));
      s.size = f(r[6] / 1000);
      s.sizeRange = f(r[7] / 1000);
      s.radius = r[8];
      s.alpha = integer(r[9]);
      s.durations = [integer(r[10]), integer(r[11]), integer(r[12])];
      if (integer(r[13])) instance.blendMode = 1;
      s.active = 0;
      s.particles = Array.from({ length: instance.count }, () => ({}));
      for (let n = 0; n < instance.count; n++) reset(instance, n, coloredVertices);
    },
    exec(instance) {
      const s = instance.state,
        h = instance.host,
        step = delta(instance),
        offset = anchorOffset(instance);
      s.active = Math.min(s.active + 1, instance.count);
      for (let n = 0; n < s.active; n++) {
        const p = instance.particle(n),
          v = s.particles[n],
          e = (v.tick - v.mark) | 0;
        if (v.mode < 3) {
          v.angle = f(v.angle + v.spin);
          p.pos.set([
            f(f(h.sin(v.angle) * f(-v.radius)) + s.anchor[0]),
            s.anchor[1],
            f(h.cos(v.angle) * v.radius),
          ]);
          const direction = [f(s.anchor[0] - p.pos.x), 0, f(s.anchor[2] - p.pos.z)];
          h.VecNormalize(direction);
          let angle = h.acos(f(f(f(direction[1] * 0) + f(direction[0] * 0)) - f(direction[2] * 1)));
          if (f(f(f(direction[1] * 0) - f(direction[0] * 1)) + f(direction[2] * 0)) < 0)
            angle = f(-angle);
          p.rot.x = f(-s.tilt);
          p.rot.y = angle;
          if (v.mode === 0) opacity(p, h.LinearInt(0, f(v.alpha), 0, f(v.durations[0]), f(e)));
          else if (v.mode === 2) opacity(p, h.LinearInt(f(v.alpha), 0, 0, f(v.durations[2]), f(e)));
          if (e > v.durations[v.mode]) {
            v.mode++;
            v.mark = v.tick;
          }
        } else reset(instance, n, coloredVertices);
        p.pos.x = f(p.pos.x + offset[0]);
        p.pos.y = f(p.pos.y + offset[1]);
        v.tick = (v.tick + step) | 0;
      }
    },
  };
}
export const wc_mirror = mirror(2),
  wc_prism = mirror(4);
