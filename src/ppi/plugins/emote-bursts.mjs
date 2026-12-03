// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, alpha, anchorOffset } from './common.mjs';
import { spline, clearSpline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';

export function randomWedge(h, angle, direction) {
  const theta = h.Deg2Rad(angle),
    minus = h.Deg2Rad(f(-angle)),
    leftX = f(h.cos(minus) * direction),
    leftY = f(h.sin(minus) * direction),
    rightX = f(h.cos(theta) * direction),
    rightY = f(h.sin(theta) * direction),
    rangeX = h.sqrt(h.pow(f(rightX - leftX), 2)),
    rangeY = h.sqrt(h.pow(f(rightY - leftY), 2)),
    x = f(f(f(f(h.frand()) * rangeX) - f(rangeX * 0.5)) + direction),
    y = f(f(f(f(h.frand()) * rangeY) - f(rangeY * 0.5)) + 0),
    norm = f(Math.sqrt(f(f(f(x * x) + f(y * y)) + 0))),
    normalized = norm > 0 ? [f(x / norm), f(y / norm), f(0 / norm)] : [x, y, 0];
  return normalized;
}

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
  const normalized = randomWedge(h, state.angle, index % 2 === 0 ? 1 : -1),
    distance = f(f(h.frand() * state.distance) + state.distance);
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

function resetOko(instance, index) {
  const s = instance.state,
    h = instance.host,
    v = s.particles[index],
    p = instance.particle(index);
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  p.scale.x = p.scale.y = f(f(f(h.frand()) * s.size) * 0.4 + f(s.size * f(0.6)));
  p.scale.z = 1;
  v.durations = s.durations.map((d) => integer(f(f(f(f(h.frand()) * f(d)) * 0.5) + f(f(d) * 0.5))));
  const direction = index % 2 === 0 ? -1 : 1,
    angle = f(f(f(h.frand() * 0.5) + 0.5) * direction),
    x = f(f(f(f(f(h.frand()) * 200) + 350) * s.size) * s.factor),
    y = f(f(f(f(f(h.frand()) * 130) + 120) * s.size) * s.factor);
  p.pos.set([f(s.anchor[0] + x * direction), f(s.anchor[1] - y), 0]);
  p.rot.z = angle;
  alpha(p, 0);
  const distance = f(f(f(f(h.frand()) * 100) + 100) * f(s.factor * s.size)),
    quantized = f(integer(f(angle * 1000)) / 1000),
    sin = f(Math.sin(quantized)),
    cos = f(Math.cos(quantized));
  clearSpline(v.path);
  addPoint(v.path, Array.from(p.pos));
  addPoint(v.path, [f(p.pos.x + f(sin * distance)), f(p.pos.y + f(f(-cos) * distance)), 0]);
  prepareSpline(v.path, f((v.durations[0] + v.durations[1]) | 0), 10);
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
}
export const em_oko = {
  name: 'em-oko-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1]];
    s.size = Math.max(f(0.001), f(r[2] / 100));
    s.durations = [integer(r[3]), integer(r[4]), integer(r[5])];
    s.factor = instance.parameters.height > 256 ? 1 : 0.5;
    s.active = 1;
    s.particles = Array.from({ length: instance.count }, () => ({ path: spline() }));
    for (let n = 0; n < instance.count; n++) resetOko(instance, n);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if (h.rand() % 3 === 0) s.active++;
    s.active = Math.min(s.active, instance.count);
    for (let n = 0; n < s.active; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        elapsed = (v.tick - v.mark) | 0;
      if (v.mode < 3) {
        const position = sampleSpline(v.path, f(v.tick));
        p.pos.x = position[0];
        p.pos.y = position[1];
        if (v.mode !== 1) {
          const a =
            integer(
              h.LinearInt(
                v.mode === 0 ? 0 : 255,
                v.mode === 0 ? 255 : 0,
                0,
                f(v.durations[v.mode]),
                f(elapsed),
              ),
            ) & 255;
          for (const vertex of p.vertices)
            vertex.color = ((vertex.color & 0xffffff) | (a << 24)) >>> 0;
        }
        if (elapsed > v.durations[v.mode]) {
          v.mode = v.mode === 2 ? 10 : v.mode + 1;
          v.mark = v.tick;
        }
      } else resetOko(instance, n);
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
  },
};

function resetWarukira(instance, index) {
  const s = instance.state,
    h = instance.host,
    v = s.particles[index],
    p = instance.particle(index);
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  p.pos.set([...s.anchor, 0]);
  v.size = f(f(f(f(h.frand()) * s.size) * 0.5) + f(s.size * 0.5));
  p.scale.set([v.size, v.size, 1]);
  alpha(p, 0);
  const normalized = randomWedge(h, s.angle, index % 2 === 0 ? 1 : -1),
    distance = f(f(h.frand() * s.distance) + s.distance);
  clearSpline(v.path);
  addPoint(v.path, [...s.anchor, 0]);
  addPoint(
    v.path,
    normalized.map((value, n) => f(f(value * distance) + (n < 2 ? s.anchor[n] : 0))),
  );
  prepareSpline(v.path, f((s.durations[0] + s.durations[1] + s.durations[2]) | 0), 1);
  v.tick = s.durations[0];
  v.mark = 0;
  v.mode = 0;
}
export const warukira = {
  name: 'warukira-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1]];
    s.size = Math.max(f(0.001), f(r[2] / 100));
    s.distance = r[3];
    s.angle = r[4];
    s.durations = [r[5], r[6], r[7]].map((x) => Math.max(0, integer(x)));
    s.active = 1;
    s.particles = Array.from({ length: instance.count }, () => ({ path: spline() }));
    for (let n = 0; n < instance.count; n++) resetWarukira(instance, n);
  },
  exec(instance) {
    const s = instance.state,
      h = instance.host,
      step = delta(instance),
      offset = anchorOffset(instance);
    if (h.rand() % 5 === 0) s.active++;
    s.active = Math.min(s.active, instance.count);
    for (let n = 0; n < s.active; n++) {
      const p = instance.particle(n),
        v = s.particles[n],
        elapsed = (v.tick - v.mark) | 0;
      if (v.mode < 3) {
        p.pos.set(sampleSpline(v.path, f(v.tick)));
        if (v.mode !== 0) {
          p.scale.x = f(f(h.TriWave(f(v.tick), 30) / 5) + v.size);
          p.scale.y = f(v.size - f(h.TriWave(f(v.tick), 30) / 10));
          p.scale.z = 1;
          const a =
            integer(
              h.LinearInt(
                v.mode === 1 ? 0 : 255,
                v.mode === 1 ? 255 : 0,
                0,
                f(s.durations[v.mode]),
                f(elapsed),
              ),
            ) & 255;
          for (const vertex of p.vertices)
            vertex.color = ((vertex.color & 0xffffff) | (a << 24)) >>> 0;
        }
        if ((v.mode === 0 ? v.tick : elapsed) > s.durations[v.mode]) {
          v.mode++;
          v.mark = v.tick;
        }
      } else resetWarukira(instance, n);
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
  },
};

function flowerAtlas(p, column, row) {
  for (const [n, vertex] of p.vertices.entries()) {
    vertex.u = f(column + (n % 2) * 0.5);
    vertex.v = f(row + (n < 2 ? 0 : 0.5));
  }
}
function flowerOpacity(p, value) {
  const a = integer(value) & 255;
  for (const vertex of p.vertices) vertex.color = ((vertex.color & 0xffffff) | (a << 24)) >>> 0;
}
function resetFlower(instance, index) {
  const s = instance.state,
    h = instance.host,
    v = s.particles[index],
    p = instance.particle(index),
    tile = h.rand() % 3;
  p.base.x = f(instance.parameters.width * 0.5);
  p.base.y = f(instance.parameters.height * 0.5);
  flowerAtlas(p, tile === 1 ? 0.5 : 0, tile === 2 ? 0.5 : 0);
  v.size = f(f(h.frand() * s.size) + f(s.size * 0.5));
  p.scale.set([0, 0, 1]);
  const sign = h.rand() & 1 ? 1 : -1;
  p.rot.set([0, 0, f(f(f(f(h.frand()) * 0.5) + 0.5) * sign)]);
  alpha(p, 0);
  let x = f(h.frand() - 0.5),
    y = f(h.frand() - 0.5);
  const length = f(Math.sqrt(f(f(f(y * y) + f(x * x)) + 0)));
  if (length > 0) {
    x = f(x / length);
    y = f(y / length);
  }
  const factorX = f(f(f(h.frand()) * f(1 - s.inner[0])) + s.inner[0]),
    factorY = f(f(f(h.frand()) * f(1 - s.inner[1])) + s.inner[1]);
  v.pos = [
    f(f(f(s.extent[0] * x) * factorX) + s.anchor[0]),
    f(f(f(s.extent[1] * y) * factorY) + s.anchor[1]),
    f(v.size + 0),
  ];
  p.pos.set(v.pos);
  v.tick = 0;
  v.mark = 0;
  v.mode = 0;
}
export const ohanaburst = {
  name: 'ohanaburst-js',
  apiVersion: 0x20001,
  init(instance) {
    const s = instance.state,
      r = instance.parameters.values;
    s.anchor = [r[0], r[1]];
    s.size = f(r[2] / 100);
    s.extent = [r[3], r[4]];
    s.inner = [f(r[5] / 100), f(r[6] / 100)];
    s.durations = Array.from({ length: 5 }, (_, n) => r[n + 7]);
    s.active = 0;
    s.particles = Array.from({ length: instance.count }, () => ({}));
    for (let n = 0; n < instance.count; n++) resetFlower(instance, n);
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
        v = s.particles[n],
        e = f((v.tick - v.mark) | 0),
        size = v.size,
        d = s.durations;
      if (v.mode < 5) {
        p.pos.set(v.pos);
        switch (v.mode) {
          case 0:
            p.scale.x = p.scale.y = h.LinearInt(0, f(size * f(1.3)), 0, d[0], f(v.tick));
            p.scale.z = 1;
            flowerOpacity(p, h.LinearInt(0, 255, 0, d[0], f(v.tick)));
            if (f(v.tick) > d[0]) {
              v.mode = 1;
              v.mark = v.tick;
            }
            break;
          case 1:
            p.rot.z = f(p.rot.z + f(0.1));
            p.scale.x = p.scale.y = h.LinearInt(f(size * f(1.3)), size, 0, d[1], e);
            p.scale.z = 1;
            if (e > d[1]) {
              v.mode = 2;
              v.mark = v.tick;
            }
            break;
          case 2:
            if (e > d[2]) {
              flowerAtlas(p, 0.5, 0.5);
              flowerOpacity(p, 0);
              v.mode = 3;
              v.mark = v.tick;
            }
            break;
          case 3:
            p.scale.x = p.scale.y = h.LinearInt(f(size * f(0.8)), f(size * f(1.2)), 0, d[3], e);
            p.scale.z = 1;
            flowerOpacity(p, h.LinearInt(0, 255, 0, d[3], e));
            if (e > d[3]) {
              v.mode = 4;
              v.mark = v.tick;
            }
            break;
          case 4:
            p.rot.z = f(p.rot.z + f(0.05));
            p.scale.x = p.scale.y = h.LinearInt(f(size * f(1.2)), f(size * f(0.1)), 0, d[4], e);
            p.scale.z = 1;
            flowerOpacity(p, h.LinearInt(170, 0, 0, d[4], e));
            if (e > d[4]) {
              v.mode = 5;
              v.mark = v.tick;
            }
            break;
        }
      } else resetFlower(instance, n);
      p.pos.x = f(p.pos.x + offset[0]);
      p.pos.y = f(p.pos.y + offset[1]);
      v.tick = (v.tick + step) | 0;
    }
  },
};
