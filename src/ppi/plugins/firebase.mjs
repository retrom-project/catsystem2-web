// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, opacity, uv, anchorOffset } from './common.mjs';

const TILES_FB2 = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
];
const TILES_2X2 = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];
const TILES_5X5 = Array.from({ length: 16 }, (_, idx) => [
  f((idx % 5) * f(0.2)),
  f(Math.trunc(idx / 5) * f(0.2)),
]);

function resetFirebase(instance, index) {
  const s = instance.state,
    h = instance.host,
    p = instance.particle(index),
    v = s.particles[index];
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  v.u = h.frand();
  v.v = 0;
  uv(p, v.u, v.v, 1, 0.5);
  p.scale.set([s.scale, f(s.scale * 0.5), 1]);
  alpha(p, 0);
  const rz = f(f(f(h.frand() * 2) - 1) * f(0.3));
  p.rot.z = rz;
  const dy = h.LinearInt(100, 0, 0, f(0.3), h.fabs(rz));
  v.pos = [s.anchor[0], f(s.anchor[1] - dy), 0];
  p.pos.set(v.pos);
  v.tick = 0;
  v.mode = 0;
}

export const firebase = {
  name: 'firebase-js',
  apiVersion: 0x20002,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1]];
    s.scale = f(r[2] / 1000);
    s.alpha = integer(r[3]);
    if (r[4] !== 0) instance.blendMode = 1;
    s.active = 0;
    s.d0 = 4;
    s.d1 = 0;
    s.d2 = 16;
    s.scrollV = f(0.025);
    s.particles = Array.from({ length: instance.count }, () => ({ tick: 0, mark: 0, mode: 0 }));
    for (let i = 0; i < instance.count; i++) resetFirebase(instance, i);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance);
    s.active = Math.min((s.active + 1) | 0, instance.count);
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        v.v = f(s.scrollV + v.v);
        uv(p, v.u, v.v, 1, 0.5);
        opacity(p, h.LinearInt(0, f(s.alpha), 0, f(s.d0), f(v.tick)));
        if (v.tick > s.d0) {
          v.mode = 1;
          v.mark = v.tick;
        }
      } else if (v.mode === 1) {
        v.v = f(s.scrollV + v.v);
        uv(p, v.u, v.v, 1, 0.5);
        opacity(p, h.LinearInt(0, f(s.alpha), 0, f(s.d1), f(v.tick)));
        if (v.tick > s.d1) {
          v.mode = 2;
          v.mark = v.tick;
        }
      } else if (v.mode === 2) {
        const e = integer(f((v.tick - v.mark) | 0));
        v.v = f(s.scrollV + v.v);
        uv(p, v.u, v.v, 1, 0.5);
        opacity(p, h.LinearInt(f(s.alpha), 0, 0, f(s.d2), f(e)));
        if (e > s.d2) {
          v.mode = 3;
          v.mark = v.tick;
        }
      } else {
        resetFirebase(instance, i);
      }
      v.tick = (v.tick + step) | 0;
    }
  },
};

export const firebase2 = {
  name: 'firebase2-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1], 0];
    s.spin = f(r[2] / 100);
    s.alpha = integer(r[3]);
    s.scale = f(r[4] / 100);
    s.d = [integer(r[5]), integer(r[6]), integer(r[7])];
    if (r[8] !== 0) instance.blendMode = 1;
    s.active = 1;
    s.counter = 0;
    s.particles = Array.from({ length: instance.count }, (_, i) => {
      const p = instance.particle(i),
        [tu, tv] = TILES_FB2[i % 3];
      p.base.x = f(instance.parameters.width * 0.5);
      p.base.y = f(instance.parameters.height * 0.5);
      uv(p, tu, tv, 0.5, 0.5);
      p.scale.set([s.scale, s.scale, 1]);
      p.rot.z = f(f(i) * f(0.52359879));
      alpha(p, 0);
      return {
        tick: 0,
        mark: 0,
        mode: 0,
        vel: [0, 0],
        pos: [0, 0, -500],
        d: [...s.d],
        total: (s.d[0] + s.d[1] + s.d[2]) | 0,
        spin: s.spin,
      };
    });
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if (s.counter > 1) {
      s.active = Math.min((s.active + 1) | 0, instance.count);
      s.counter = 0;
    }
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i],
        e = (v.tick - v.mark) | 0;
      if (v.mode <= 2) {
        v.vel[1] = f(0 + v.vel[1]);
        v.pos[0] = f(v.vel[0] + v.pos[0]);
        v.pos[1] = f(v.vel[1] + v.pos[1]);
        p.pos.set([f(s.anchor[0] + v.pos[0]), f(s.anchor[1] + v.pos[1]), s.anchor[2]]);
        const sc = h.LinearInt(s.scale, f(s.scale * 2), 0, f(v.total), f(v.tick));
        p.scale.x = p.scale.y = sc;
        if (v.mode === 0) opacity(p, h.LinearInt(0, f(s.alpha), 0, f(v.d[0]), f(e)));
        p.rot.z = f(v.spin + p.rot.z);
        if (e > v.d[v.mode]) {
          v.mode++;
          v.mark = v.tick;
        }
      }
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
    s.counter = (s.counter + 1) | 0;
  },
};

export const fireptn = {
  name: 'fireptn-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      h = instance.host,
      r = instance.parameters.values;
    if (r[0] !== 0) instance.blendMode = 1;
    s.alpha = integer(r[1]);
    s.scale = f(r[2] / 100);
    s.frameDelay = integer(r[3]);
    s.total = (17 * s.frameDelay) | 0;
    s.active = 0;
    s.particles = Array.from({ length: instance.count }, (_, i) => {
      const p = instance.particle(i),
        sx = f(f(f(h.frand() * s.scale) * f(0.4)) + s.scale),
        sy = f(f(h.frand() * f(0.01)) + sx);
      p.base.x = f(instance.parameters.width * 0.5);
      p.base.y = f(instance.parameters.height * 0.5);
      p.scale.set([sx, sy, f(i)]);
      alpha(p, 0);
      const idx = (h.rand() >>> 0) % instance.count;
      h.Deg2Rad(f(f(idx) * f(360 / f(instance.count))));
      const px = f(f(f(f(h.frand() * 2) - 1) * 0) + 640),
        py = 300;
      p.pos.set([px, py, 0]);
      return { tick: 0, mark: 0, mode: 0, pos: [px, py, 0], cell: 0, wait: 0 };
    });
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    s.active = Math.min((s.active + 2) | 0, instance.count);
    for (let i = 0; i < s.active; i++) {
      const p = instance.particle(i),
        v = s.particles[i];
      if (v.mode === 0) {
        v.cell = 0;
        v.pos = [f(h.frand() * 1280), f(f(h.frand() * 300) + 350), 0];
        v.mode = 1;
      }
      if (v.mode === 1) {
        const e = (v.tick - v.mark) | 0;
        p.pos.set(v.pos);
        opacity(p, h.LinearInt(f(s.alpha), 0, 0, f(s.total), f(e)));
        uv(p, f((v.cell & 3) * 0.25), f((v.cell >>> 2) * 0.25), 0.25, 0.25);
        if (v.wait > s.frameDelay) {
          v.cell = Math.min(15, (v.cell + 1) | 0);
          v.wait = 0;
        }
        if (e > s.total) {
          v.mode = 2;
          v.mark = v.tick;
        }
      }
      p.pos.x = f(offset[0] + p.pos.x);
      p.pos.y = f(offset[1] + p.pos.y);
      v.tick = (v.tick + step) | 0;
      v.wait = (v.wait + 1) | 0;
    }
  },
};

function createFirebaseRing({ name, animated5x5, hasFadeFlag }) {
  return {
    name,
    apiVersion: 0x20001,
    init(instance) {
      const s = instance.state,
        h = instance.host,
        r = instance.parameters.values;
      s.anchor = [r[0], r[1], 0];
      s.spin = f(r[2] / 100);
      s.alpha = integer(r[3]);
      s.scale = f(r[4] / 100);
      s.speed = r[5];
      s.d = [integer(r[6]), integer(r[7]), integer(r[8])];
      if (hasFadeFlag) {
        s.fadeOutFlag = integer(r[9]);
        if (r[10] !== 0) instance.blendMode = 1;
      } else if (r[8] !== 0) {
        instance.blendMode = 1;
      }
      s.active = 12;
      s.counter = 0;
      s.particles = Array.from({ length: instance.count }, (_, i) => {
        const p = instance.particle(i);
        p.base.x = f(instance.parameters.width * 0.5);
        p.base.y = f(instance.parameters.height * 0.5);
        if (animated5x5) {
          uv(p, f(0.2), 0, f(0.2), f(0.2));
        } else {
          const [tu, tv] = TILES_2X2[i % 4];
          uv(p, tu, tv, 0.5, 0.5);
        }
        p.scale.set([s.scale, s.scale, 1]);
        p.rot.z = f(f(i) * f(0.52359879));
        alpha(p, 0);
        const ang = f(f(i % 12) * f(0.52359879));
        return {
          tick: 0,
          mark: 0,
          mode: 0,
          cell: 0,
          vel: [f(h.sin(ang) * s.speed), f(h.cos(ang) * s.speed), 0],
          pos: [0, 0, -1000],
          d: [...s.d],
          total: (s.d[0] + s.d[1] + s.d[2]) | 0,
          spin: s.spin,
        };
      });
    },
    exec(instance) {
      const s = instance.state,
        h = instance.host,
        step = delta(instance),
        offset = anchorOffset(instance);
      if (s.counter > 1) {
        s.active = Math.min(instance.count, (s.active + 12) | 0);
        s.counter = 0;
      }
      const active = Math.min(s.active, instance.count);
      for (let i = 0; i < active; i++) {
        const p = instance.particle(i),
          v = s.particles[i];
        if (animated5x5) {
          if (v.tick % 2 === 0) {
            v.cell = (v.cell + 1) | 0;
            if (v.cell > 15) v.cell = 8;
          }
          const [tu, tv] = TILES_5X5[v.cell];
          uv(p, tu, tv, f(0.2), f(0.2));
        }
        if (v.mode <= 2) {
          const e = (v.tick - v.mark) | 0;
          v.vel[0] = f(v.vel[0] * f(1.01));
          v.vel[1] = f(v.vel[1] * f(1.01));
          v.pos[0] = f(v.pos[0] + v.vel[0]);
          v.pos[1] = f(v.pos[1] + v.vel[1]);
          p.pos.set([f(s.anchor[0] + v.pos[0]), f(s.anchor[1] + v.pos[1]), s.anchor[2]]);
          const sc = h.LinearInt(s.scale, f(s.scale * 2), 0, f(v.total), f(v.tick));
          p.scale.x = p.scale.y = sc;
          if (v.mode === 0) opacity(p, h.LinearInt(0, f(s.alpha), 0, f(v.d[0]), f(e)));
          p.rot.z = f(v.spin + p.rot.z);
          if (hasFadeFlag && v.mode === 2 && s.fadeOutFlag !== 0)
            opacity(p, h.LinearInt(f(s.alpha), 0, 0, f(v.d[2]), f(e)));
          if (e > v.d[v.mode]) {
            v.mode = (v.mode + 1) | 0;
            v.mark = v.tick;
          }
        } else {
          p.pos.set([f(s.anchor[0] + v.pos[0]), f(s.anchor[1] + v.pos[1]), s.anchor[2]]);
        }
        p.pos.x = f(p.pos.x + offset[0]);
        p.pos.y = f(p.pos.y + offset[1]);
        v.tick = (v.tick + step) | 0;
      }
      s.counter = (s.counter + 1) | 0;
    },
    stop() {},
  };
}

export const firebase3 = createFirebaseRing({
  name: 'firebase3-js',
  animated5x5: true,
  hasFadeFlag: false,
});
export const firebase4 = createFirebaseRing({
  name: 'firebase4-js',
  animated5x5: false,
  hasFadeFlag: true,
});
