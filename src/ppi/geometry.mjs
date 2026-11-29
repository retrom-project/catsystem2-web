// SPDX-License-Identifier: MPL-2.0
import {
  identity,
  multiply,
  rotation,
  scaling,
  translation,
  transform,
} from '../motion/matrix.mjs';
import { readPPIRecord } from './abi.mjs';
import { nativeParticleNear } from './numeric.mjs';
const f = Math.fround;

// Produce the native pretransformed XYZRHW+DIFFUSE+UV triangle-strip records.
// The projection is not a conventional camera: z and reciprocal-w have distinct
// scales, and the original vertex w participates in texture interpolation.
export function projectParticle(
  particle,
  {
    width,
    height,
    priority = 0,
    near = nativeParticleNear(priority),
    alpha = 256,
    zShift = 0,
    screenMatrix = identity(),
    screenShift = [0, 0],
    camera = null,
  } = {},
) {
  let matrix = scaling(...particle.scale);
  for (const [index, axis] of ['x', 'y', 'z'].entries())
    matrix = multiply(matrix, rotation(axis, particle.rot[index]));
  matrix = multiply(matrix, translation(...particle.pos));
  const halfX = (width >>> 0) >>> 1,
    halfY = (height >>> 0) >>> 1,
    centerX = f(width * 0.5),
    centerY = f(height * 0.5);
  return particle.vertices.map((vertex) => {
    let position = transform(
      [
        f(vertex.x - particle.base[0]),
        f(vertex.y - particle.base[1]),
        f(vertex.z - particle.base[2]),
        vertex.w ?? 1,
      ],
      matrix,
    );
    const depth = f(65000 - f(position[2] + f(priority))),
      denominator = depth === near ? 1 : f(depth - near),
      scale = Math.max(0, f(1000 / denominator));
    position = [
      f(f(f(position[0] - halfX) * scale) + halfX),
      f(f(f(position[1] - halfY) * scale) + halfY),
      f(depth * f(1 / 65000)),
      f(position[3] * f(1 / denominator)),
    ];
    if (camera) {
      const transformed = transform(
        [
          f(f(position[0] - centerX) * camera.scale[0]),
          f(f(position[1] - centerY) * camera.scale[1]),
          position[2],
          position[3],
        ],
        camera.matrix,
      );
      position = [
        f(f(centerX - camera.pos[0]) + transformed[0]),
        f(f(centerY - camera.pos[1]) + transformed[1]),
        transformed[2],
        position[3],
      ];
    }
    position = transform(position, screenMatrix);
    position[0] = f(position[0] + screenShift[0]);
    position[1] = f(position[1] + screenShift[1]);
    position[2] = f(position[2] - zShift);
    const color = vertex.color >>> 0,
      opacity = (Math.imul(color >>> 24, alpha) >>> 8) & 255;
    return {
      x: position[0],
      y: position[1],
      z: position[2],
      w: position[3],
      color: ((color & 0xffffff) | (opacity << 24)) >>> 0,
      u: vertex.u,
      v: vertex.v,
    };
  });
}

export function scriptParticles(instance, order) {
  const read = (i) => {
    if (order) {
      instance.requireBuffer('visibility', i * 4, 4, true);
      if (!instance.visibility[i]) return { disp: 0 };
      for (const name of ['scales', 'rotations', 'bases'])
        instance.requireBuffer(name, i * 16, 12, true);
    }
    const vertices = instance.vertices(i);
    if (instance.partialBuffers) {
      for (const name of ['bases', 'positions', 'rotations', 'scales'])
        instance.requireBuffer(name, i * 16, 12, true);
      instance.requireBuffer('visibility', i * 4, 4, true);
    }
    return {
      vertices,
      base: [...instance.bases.subarray(i * 4, i * 4 + 3)],
      pos: [...instance.positions.subarray(i * 4, i * 4 + 3)],
      rot: [...instance.rotations.subarray(i * 4, i * 4 + 3)],
      scale: [...instance.scales.subarray(i * 4, i * 4 + 3)],
      disp: instance.visibility[i],
    };
  };
  if (!order) return Array.from({ length: instance.count }, (_, i) => read(i));
  const particles = new Array(instance.count);
  for (const { index } of order) particles[index] = read(index);
  return particles;
}
export function ppiParticles(instance) {
  const bytes = instance.records();
  return Array.from({ length: instance.count }, (_, i) => readPPIRecord(bytes, i * 148));
}

// The original sort takes the middle entry as pivot and moves only strictly
// lower depths to its left. Pivot swaps also determine equal-depth draw order.
export function sortParticleDepths(order, left, right) {
  while (left < right) {
    const middle = (left + right) >>> 1,
      pivot = order[middle];
    order[middle] = order[left];
    let lower = left,
      equal = true;
    for (let i = left + 1; i <= right; i++) {
      const entry = order[i];
      if (entry.depth < pivot.depth) {
        lower++;
        order[i] = order[lower];
        order[lower] = entry;
      }
      if (
        equal &&
        entry.depth !== pivot.depth &&
        !(Number.isNaN(entry.depth) && Number.isNaN(pivot.depth))
      )
        equal = false;
    }
    order[left] = order[lower];
    order[lower] = pivot;
    if (equal) {
      // Equal depths always place the pivot at the left boundary. Replay
      // those swaps without scanning the remaining suffix for every pivot.
      for (let i = left + 1; i < right; i++) {
        const next = (i + right) >>> 1,
          entry = order[next];
        order[next] = order[i];
        order[i] = entry;
      }
      return;
    }
    // The two partitions are independent. Recurse on the smaller one to
    // bound stack use even when a depth sequence repeatedly splits unevenly.
    if (lower - left < right - lower) {
      sortParticleDepths(order, left, lower - 1);
      left = lower + 1;
    } else {
      sortParticleDepths(order, lower + 1, right);
      right = lower - 1;
    }
  }
}

export function particleDepthOrder(particles, shifts) {
  const order = particles.map((p, index) => ({
    index,
    depth: f(f(f(p.pos[2] + p.base[2]) + p.vertices[0].z) - f((shifts[index] || 0) * 65000)),
  }));
  sortParticleDepths(order, 0, order.length - 1);
  return order;
}

export function particleGeometry(particles, options) {
  const shifts = options.zShifts || [],
    order = options.particleOrder ?? particleDepthOrder(particles, shifts);
  // The final shift uses sorted rank. The depth sort uses the original particle index.
  return order.flatMap(({ index }, rank) =>
    particles[index].disp
      ? [
          {
            index,
            vertices: projectParticle(particles[index], { ...options, zShift: shifts[rank] || 0 }),
          },
        ]
      : [],
  );
}
