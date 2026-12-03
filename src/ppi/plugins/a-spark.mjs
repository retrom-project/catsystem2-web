// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta, uv } from './common.mjs';
import { multiplyX87Integer } from '../x87.mjs';
import { spline, addPoint, prepareSpline, sampleSpline } from './spline.mjs';
import { trailGroups, trailOpacity, directedTrailPath } from './trail.mjs';

const cells = [
  [0, 0],
  [0.5, 0],
  [0, 0.5],
];
function reset(instance, group) {
  const { state, parameters, host } = instance,
    config = state.config,
    node = state.particles[group.head],
    head = instance.particle(group.head);
  head.base.x = f(parameters.width * 0.5);
  head.base.y = f(parameters.height * 0.5);
  uv(head, ...cells[host.rand() % 3], 0.5, 0.5);
  const scale = f(f(host.frand() * config[0]) + config[0]);
  head.scale.set([scale, scale, 1]);
  for (const vertex of head.vertices)
    vertex.color = (0xff0000 | ((integer(f(host.frand() * 255)) & 255) << 8)) >>> 0;
  const origin = Array.from(sampleSpline(state.line, f(host.frand() * 100)));
  head.pos.set(origin);
  head.rot.z = f(host.frand() * f(Math.PI));
  node.tick = node.phase = 0;
  node.previous = [...origin];
  directedTrailPath(instance, node, origin, config, true);
}
export const a_spark = {
  name: 'a-spark-js',
  apiVersion: 0x20001,
  init(instance) {
    const { state, parameters, host } = instance,
      v = parameters.values;
    // The original allocator ignores register zero and creates only leaders.
    trailGroups(instance, 0);
    state.config = [
      f(v[5] / 100),
      v[6],
      integer(v[7]),
      integer(v[8]),
      integer(v[9]),
      v[10],
      f(v[11] / 100),
      f(v[12] / 100),
      integer(v[13]),
      f(v[14] / 100),
      integer(v[15]),
    ];
    state.line = spline();
    addPoint(state.line, [v[1], v[2], 0]);
    addPoint(state.line, [v[3], v[4], 0]);
    prepareSpline(state.line, 100, 1);
    state.active = state.config[10] ? state.groups.length >>> 1 : 1;
    instance.blendMode = 1;
    for (const node of state.particles) node.direction = [0, 0, 0];
    for (const [index, group] of state.groups.entries()) {
      reset(instance, group);
      if (state.config[10] && index < state.active)
        state.particles[group.head].tick = integer(
          multiplyX87Integer(
            (state.config[2] + state.config[3] + state.config[4]) | 0,
            host.frand(),
          ),
        );
    }
  },
  exec(instance) {
    const { state, host } = instance,
      config = state.config,
      step = delta(instance);
    if (!(host.rand() % 10)) state.active++;
    state.active = Math.min(state.active, state.groups.length);
    for (const group of state.groups.slice(0, state.active)) {
      const node = state.particles[group.head],
        head = instance.particle(group.head),
        elapsed = (node.tick - node.mark) | 0;
      if (node.phase <= 2) {
        head.pos.set(sampleSpline(node.path, f(node.tick)));
        if (node.phase === 0) {
          trailOpacity(head, host.LinearInt(0, 255, 0, f(config[2]), f(node.tick)));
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
          trailOpacity(head, host.LinearInt(255, 0, 0, f(config[4]), f(elapsed)));
          if (elapsed > config[4]) {
            node.phase = 3;
            node.mark = node.tick;
          }
        }
      } else reset(instance, group);
      node.previous = Array.from(head.pos);
      node.tick = (node.tick + step) | 0;
    }
  },
  stop() {},
  destruct(instance) {
    instance.state = {};
  },
};
