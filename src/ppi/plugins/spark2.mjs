// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, uv } from './common.mjs';
import { spline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups, trailOpacity, directedTrailPath } from './trail.mjs';

const cells = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
  [0.5, 0.5],
];
function reset(instance, group) {
  const { state, parameters, host } = instance,
    config = state.config,
    node = state.particles[group.head],
    particle = instance.particle(group.head);
  particle.base.x = f(parameters.width * 0.5);
  particle.base.y = f(parameters.height * 0.5);
  uv(particle, ...cells[host.rand() & 3], 0.5, 0.5);
  const scale = f(f(host.frand() * config[0]) + config[0]);
  particle.scale.set([scale, scale, 1]);
  for (const vertex of particle.vertices) vertex.color = 0xffffff;
  const origin = Array.from(sampleSpline(state.line, f(host.frand() * 100)));
  particle.pos.set(origin);
  particle.rot.z = f(host.frand() * f(Math.PI));
  node.tick = node.phase = 0;
  node.previous = [...origin];
  node.angular = [
    f(f(f(host.frand() * config[17]) + config[16]) - f(config[17] * 0.5)),
    f(f(f(host.frand() * config[19]) + config[18]) - f(config[19] * 0.5)),
    f(f(f(host.frand() * config[15]) + config[14]) - f(config[15] * 0.5)),
  ];
  directedTrailPath(instance, node, origin, config, true);
}
export const spark2 = {
  name: 'spark2-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters, host } = instance,
      v = parameters.values;
    trailGroups(instance, 0);
    state.config = [
      Math.max(f(0.01), f(v[4] / 100)),
      v[5],
      Math.max(0, integer(v[6])),
      Math.max(0, integer(v[7])),
      Math.max(0, integer(v[8])),
      f(v[5] * f(1.25)),
      f(v[9] / 100),
      f(v[10] / 100),
      integer(v[11]),
      f(v[12] / 100),
      Math.min(60, Math.max(1, (61 - integer(v[13])) | 0)),
      integer(v[14]),
      integer(v[15]),
      integer(v[16]),
      ...Array.from(v.subarray(17, 23), (x) => f(x / 100)),
    ];
    if (state.config[13]) instance.blendMode = 1;
    state.line = spline();
    addPoint(state.line, [v[0], v[1], 0]);
    addPoint(state.line, [v[2], v[3], 0]);
    prepareSpline(state.line, 100, 1);
    state.active = state.config[12] ? instance.count >>> 1 : 1;
    for (const node of state.particles) {
      node.direction = [0, 0, 0];
      node.angular = [0, 0, 0];
    }
    for (const [n, group] of state.groups.entries()) {
      reset(instance, group);
      if (state.config[12] && n < state.active) {
        const node = state.particles[n],
          particle = instance.particle(n),
          config = state.config;
        node.tick = integer(f(host.frand() * f((config[2] + config[3] + config[4]) | 0)));
        if (node.tick > config[2]) {
          node.phase++;
          node.mark = (node.mark + config[2]) | 0;
          trailOpacity(particle, 255);
        }
        if (node.tick > config[3]) {
          node.phase++;
          node.mark = (node.mark + config[3]) | 0;
        }
      }
    }
  },
  exec(instance) {
    const { state, host } = instance,
      config = state.config,
      step = delta(instance);
    if (!(host.rand() % config[10])) state.active = (state.active + config[11]) >>> 0;
    state.active = Math.min(state.active, instance.count);
    for (const group of state.groups.slice(0, state.active)) {
      const node = state.particles[group.head],
        particle = instance.particle(group.head),
        elapsed = (node.tick - node.mark) | 0;
      if (node.phase <= 2) {
        particle.pos.set(sampleSpline(node.path, f(node.tick)));
        particle.rot.z = f(node.angular[2] + particle.rot.z);
        particle.rot.x = f(node.angular[0] + particle.rot.x);
        particle.rot.y = f(node.angular[1] + particle.rot.y);
        if (node.phase === 0) {
          trailOpacity(particle, host.LinearInt(0, 255, 0, f(config[2]), f(node.tick)));
          if (node.tick > config[2]) {
            node.phase = 1;
            node.mark = node.tick;
          }
        } else if (node.phase === 1) {
          if (elapsed > config[3]) {
            node.phase = 2;
            node.mark = node.tick;
          }
        } else {
          trailOpacity(particle, host.LinearInt(255, 0, 0, f(config[4]), f(elapsed)));
          if (elapsed > config[4]) {
            node.phase = 3;
            node.mark = node.tick;
          }
        }
      } else reset(instance, group);
      node.previous = Array.from(particle.pos);
      node.tick = (node.tick + step) | 0;
    }
  },
  stop() {},
  destruct(instance) {
    instance.state = {};
  },
};
