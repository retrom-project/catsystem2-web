// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, opacity, uv } from './common.mjs';
import { scaling } from '../../motion/matrix.mjs';
import { multiplyFloat32, rotateFloat32, transformFloat32 } from '../matrix.mjs';

const snowCells = [
  [0, 0],
  [0, 0.5],
  [0.5, 0],
  [0.5, 0.5],
];
function reset(instance, n, snow, warm = false) {
  const { state, host, parameters } = instance,
    node = state.particles[n],
    particle = instance.particle(n),
    tile = host.rand() & 3;
  if (snow) uv(particle, ...snowCells[tile], 0.5, 0.5);
  else uv(particle, tile * 0.25, 0, 0.25, 1);
  node.tint = 0xffffff;
  opacity(particle, 0);
  node.quad = [
    [0, 0, 0],
    [parameters.width, 0, 0],
    [0, parameters.height, 0],
    [parameters.width, parameters.height, 0],
  ];
  node.pos = [
    f(f(f(host.frand() * 2) - 1) * state.range[0]),
    f(f(f(host.frand() * 2) - 1) * state.range[1]),
    snow ? -3000 : -2000,
  ];
  let tick = 0;
  if (warm) {
    tick = host.rand() % 1000;
    node.pos[2] = host.LinearInt(-2000, 300, 0, 999, f(tick));
  }
  particle.pos.set(node.pos);
  node.rot = snow ? [0, 0, f(host.frand() * 360)] : [300, 350, f(3.12)];
  node.scale = [1, 1, 1];
  particle.scale.set(node.scale);
  node.velocity = [0, 0, 0];
  if (snow) {
    const angle = f(integer(f(host.Deg2Rad(f(f(host.frand() * 720) - 360)) * 1000)) / 1000),
      sine = host.sin(angle);
    node.velocity[0] = f(f(host.frand() * 0.5) * sine);
    const y = f(host.frand() * 0.5);
    node.velocity[1] = f(host.sin(angle) * y);
  }
  node.velocity[2] = f(f(host.frand() * state.speedRange) + state.speed);
  if (snow) node.spin = f(f(f(host.frand() * 2) - 1) / 800);
  node.tick = tick;
  node.mark = 0;
  node.phase = 0;
}
function definition(name, snow) {
  return {
    name,
    apiVersion: 0x20002,
    init(instance) {
      const { state, parameters } = instance,
        r = parameters.values;
      state.anchor = [r[0], r[1], 0];
      state.globalScale = [f(r[2] / 100), f(r[3] / 100), 1];
      state.globalRot = [f(r[8] / 100), f(r[9] / 100), f(r[10] / 100)];
      state.speed = r[4];
      state.speedRange = r[5];
      state.range = [r[6], r[7]];
      state.warm = integer(r[11]);
      if (integer(r[12])) instance.blendMode = 1;
      state.active = state.warm ? instance.count >>> 1 : 0;
      state.elapsed = 0;
      state.half = [f(parameters.screenWidth * 0.5), f(parameters.screenHeight * 0.5), 0];
      state.matrix ??= Array(16).fill(0);
      state.offset ??= [0, 0, 0];
      state.particles = Array.from({ length: instance.count }, () => ({
        matrix: Array(16).fill(0),
        tick: 0,
        mark: 0,
        phase: 0,
      }));
      for (let n = 0; n < instance.count; n++) reset(instance, n, snow, n < state.active);
    },
    exec(instance) {
      const { state, host, parameters } = instance,
        r = parameters.values,
        step = delta(instance);
      state.offset = [
        f(instance.attachPos[0] - state.half[0]),
        f(instance.attachPos[1] - state.half[1]),
        0,
      ];
      state.anchor[0] = f(r[0] + state.offset[0]);
      state.anchor[1] = f(r[1] + state.offset[1]);
      let global = scaling(...state.globalScale);
      for (let axis = 0; axis < 3; axis++)
        global = rotateFloat32(global, ['x', 'y', 'z'][axis], state.globalRot[axis]);
      for (let axis = 0; axis < 3; axis++)
        global[12 + axis] = f(global[12 + axis] + state.anchor[axis]);
      state.matrix = global;
      state.active = Math.min(instance.count, (state.active + 1) | 0);
      for (let n = 0; n < state.active; n++) {
        const node = state.particles[n],
          particle = instance.particle(n);
        if (node.phase === 0 || node.phase === 1) {
          let alpha;
          if (node.phase === 0)
            alpha = host.LinearInt(0, snow ? 255 : 20, 0, snow ? 60 : 10, f(node.tick));
          else {
            const [x, y, z] = node.pos,
              outside = snow
                ? x <= -640 || x >= 640 || y <= -360 || y >= 360
                : x <= 320 || x >= 960 || y <= 180 || y >= 540;
            alpha = outside
              ? snow
                ? 255
                : 20
              : host.LinearInt(snow ? 255 : 20, 0, snow ? 0 : -2000, snow ? 500 : -300, z);
          }
          opacity(particle, alpha);
          if (snow)
            for (let axis = 0; axis < 3; axis++)
              node.pos[axis] = f(node.pos[axis] + node.velocity[axis]);
          else node.pos[2] = f(node.pos[2] + node.velocity[2]);
          if (snow) {
            particle.pos.set(node.pos);
            node.rot[2] = f(node.rot[2] + node.spin);
            particle.rot.z = node.rot[2];
          } else particle.pos.z = node.pos[2];
          if (node.phase === 0 && node.tick > (snow ? 60 : 10)) {
            node.phase = 1;
            node.mark = node.tick;
          } else if (node.phase === 1 && node.pos[2] > (snow ? 1000 : 300)) {
            node.phase = 3;
            node.mark = node.tick;
          }
        } else reset(instance, n, snow);
        let matrix = scaling(...node.scale);
        for (let axis = 0; axis < 3; axis++)
          matrix = rotateFloat32(matrix, ['x', 'y', 'z'][axis], node.rot[axis]);
        for (let axis = 0; axis < 3; axis++)
          matrix[12 + axis] = f(matrix[12 + axis] + node.pos[axis]);
        node.matrix = multiplyFloat32(matrix, global);
        for (let k = 0; k < 4; k++) {
          const point = transformFloat32(node.quad[k], node.matrix);
          for (let axis = 0; axis < 3; axis++)
            particle.vertices[k][['x', 'y', 'z'][axis]] = point[axis];
        }
        node.tick = (node.tick + step) | 0;
      }
      state.elapsed = f(state.elapsed + f(step));
    },
  };
}
export const matrix_rain = definition('matrix-rain-js', false);
export const matrix_snow = definition('matrix-snow-js', true);
