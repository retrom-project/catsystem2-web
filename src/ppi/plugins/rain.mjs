// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv } from './common.mjs';
function reset(i, n, line) {
  const p = i.particle(n),
    s = i.state.particles[n],
    h = i.host,
    q = i.parameters;
  if (line) {
    const size = f(h.frand() * i.state.scale);
    p.scale.set([size, size, 1]);
    p.pos.x = f(f(f(h.frand() * i.state.span) + i.state.origin) - f(i.state.span * 0.5));
  } else {
    const variant = h.rand() & 3;
    uv(p, (variant & 1) * 0.5, (variant >> 1) * 0.5, 0.5, 0.5);
    p.base.x = f(q.width * 0.5);
    p.base.y = f(q.height * 0.5);
    const span = f(integer(f(q.screenWidth * f(2.8))));
    p.pos.x = f(f(h.frand() * span) - f(f(span - q.screenWidth) * 0.5));
  }
  if (line) {
    p.base.x = f(q.width * 0.5);
    p.base.y = f(q.height * 0.5);
  }
  p.pos.y = -100;
  p.pos.z = f(h.frand() * 10);
  (line ? opacity : alpha)(p, 0);
  p.rot.x = 0;
  p.rot.y = 0;
  p.rot.z = f(f(f(h.frand() * i.state.spread) - f(i.state.spread * 0.5)) + i.state.angle);
  s.age = 0;
  s.mark = 0;
  s.mode = 0;
  s.previous.set(p.pos);
  s.life = f(f(h.frand() * i.state.lifeRange) + i.state.lifeMin);
  s.alpha = f((h.rand() % 70) + 100);
  const angle = f(integer(f(p.rot.z * 1000)) / 1000),
    speed = f(1020 / s.life);
  const x = -f(Math.sin(angle));
  // The line variant builds a full rotation matrix: adding its zero terms
  // cancels a negative zero before the velocity multiplication.
  s.velocity[0] = f((line ? f(x + 0) : x) * speed);
  s.velocity[1] = f(f(Math.cos(angle)) * speed);
  s.velocity[2] = 0;
}
function rainDefinition(line) {
  return {
    name: line ? 'rain-line-js' : 'rain-js',
    apiVersion: 0x20001,
    init(i) {
      const r = i.parameters.values,
        s = i.state;
      s.lifeMin = Math.max(1, integer(r[0]));
      s.lifeRange = Math.max(0, integer(r[1]));
      s.angle = Math.max(-1, Math.min(1, f(r[2] / 100)));
      s.spread = Math.max(f(-0.2), Math.min(f(0.2), f(r[3] / 100)));
      s.frequency = Math.max(1, Math.min(60, (61 - integer(r[4])) | 0));
      s.batch = integer(r[5]);
      s.active = integer(r[6]) ? i.count >>> 1 : 0;
      if (line) {
        s.warm = integer(r[6]);
        s.scale = f(r[7] / 100);
        s.origin = r[8];
        s.span = r[9];
        if (integer(r[10])) i.blendMode = 1;
      }
      s.particles = Array.from({ length: i.count }, () => ({
        velocity: new Float32Array(3),
        previous: new Float32Array(3),
      }));
      for (let n = 0; n < i.count; n++) {
        reset(i, n, line);
        if (n < s.active) {
          const p = i.particle(n),
            v = s.particles[n];
          v.age = integer(f(i.host.frand() * v.life));
          p.pos.x = f(f(v.velocity[0] * f(v.age)) + p.pos.x);
          p.pos.y = f(f(v.velocity[1] * f(v.age)) + p.pos.y);
        }
      }
    },
    exec(i) {
      const s = i.state,
        step = delta(i),
        h = i.host;
      if (h.rand() % s.frequency === 0) s.active = (s.active + s.batch) >>> 0;
      s.active = Math.min(s.active, i.count);
      for (let n = 0; n < s.active; n++) {
        const p = i.particle(n),
          v = s.particles[n];
        if (v.mode === 0) {
          p.pos.x = f(p.pos.x + v.velocity[0]);
          p.pos.y = f(p.pos.y + v.velocity[1]);
          (line ? opacity : alpha)(p, h.LinearInt(0, v.alpha, 0, 2, f((v.age - v.mark) | 0)));
          if (
            line
              ? p.pos.y > f(i.parameters.screenHeight + 200)
              : p.pos.y >= f(i.parameters.screenHeight + 200)
          ) {
            v.mode = 2;
            v.mark = v.age;
          }
        } else if (v.mode === 1) {
          for (let k = 0; k < 3; k++) p.pos[k] = f(p.pos[k] + v.velocity[k]);
          if (v.age > s.lifeMin) {
            v.mode = 10;
            v.mark = v.age;
          }
        } else reset(i, n, line);
        v.previous.set(p.pos);
        v.age = (v.age + step) | 0;
      }
    },
  };
}
export const rain = rainDefinition(false);
export const rain_line = rainDefinition(true);

function spawnRainV20(instance, index) {
  const { parameters: q, host, state: s } = instance,
    r = q.values,
    p = instance.particle(index);
  p.pos.x = f(f(f(host.frand() * q.screenWidth) * 2) - f(q.screenWidth * 0.5));
  p.pos.y = f(-f(f(host.frand() * q.screenHeight) * 2));
  p.base.x = f(q.width * 0.5);
  p.base.y = f(q.height * 0.5);
  const rad1 = host.Deg2Rad(r[1]),
    rad2 = host.Deg2Rad(r[2]),
    ang = f(f(f(rad2 - rad1) * host.frand()) + rad1),
    vel = s.particles[index];
  vel[0] = 0;
  vel[1] = r[0];
  vel[2] = 0;
  host.VecRotateZ(vel, ang);
  p.rot.z = f(-ang);
}

export const rain_v20 = {
  name: 'rain-v20-js',
  apiVersion: 0x20001,
  init(instance) {
    instance.state.particles = Array.from({ length: instance.count }, () => [0, 0, 0]);
    for (let i = 0; i < instance.count; i++) spawnRainV20(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      dt = f((instance.frame - instance.before) >>> 0),
      limitY = f(instance.parameters.screenHeight + 200);
    for (let i = 0; i < instance.count; i++) {
      const p = instance.particle(i),
        vel = s.particles[i];
      p.pos.x = f(f(vel[0] * dt) + p.pos.x);
      p.pos.y = f(f(vel[1] * dt) + p.pos.y);
      p.pos.z = f(f(vel[2] * dt) + p.pos.z);
      if (p.pos.y > limitY) spawnRainV20(instance, i);
    }
  },
  stop() {},
};
