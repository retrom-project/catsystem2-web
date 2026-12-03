// SPDX-License-Identifier: MPL-2.0
// Read-only semantic state for reviewed environment DLLs. Heap/code addresses
// never enter goldens or production; unused spline stack words are excluded.
import { floatBits } from '../src/kcs.mjs';

function curveRecords(instance, privatePointer = 60) {
  const stride = 692;
  if (instance.process) {
    const p = instance.process,
      bytes = instance.count
        ? Uint8Array.from(
            p.read(p.load(instance.instance + privatePointer), stride * instance.count),
          )
        : new Uint8Array(),
      view = new DataView(bytes.buffer);
    for (let n = 0; n < instance.count; n++)
      for (let k = 0; k < 20; k++) view.setUint32(n * stride + 36 + k * 32, 0, true);
    return Buffer.from(bytes).toString('hex');
  }
  const bytes = new Uint8Array(stride * instance.count),
    view = new DataView(bytes.buffer),
    state = instance.state;
  state.particles.forEach((node, n) => {
    const at = n * stride;
    for (const [offset, value] of [
      [0, node.tick],
      [4, node.mark],
      [8, node.phase],
      [660, node.pathLimit],
      [664, node.path.count],
    ])
      view.setInt32(at + offset, value, true);
    for (let k = 0; k < 20; k++) {
      for (let axis = 0; axis < 3; axis++) {
        view.setFloat32(at + 12 + k * 32 + axis * 4, node.path.positions[k * 3 + axis], true);
        view.setFloat32(at + 24 + k * 32 + axis * 4, node.path.tangents[k * 3 + axis], true);
      }
      view.setFloat32(at + 40 + k * 32, node.path.lengths[k], true);
    }
    for (const [offset, value] of [
      [652, node.path.duration],
      [656, node.path.total],
    ])
      view.setFloat32(at + offset, value, true);
    for (let axis = 0; axis < 3; axis++) {
      view.setFloat32(at + 668 + axis * 4, node.previous[axis], true);
      view.setFloat32(at + 680 + axis * 4, node.direction?.[axis] ?? 0, true);
    }
  });
  return Buffer.from(bytes).toString('hex');
}
export function paperOwnedState(instance) {
  if (instance.process) {
    const p = instance.process,
      tls = instance.runtime.services.tlsSlot(p.load(instance.module.base + 0x113b8), false),
      thread = tls ? p.load(tls) : 0;
    return {
      cache: Array.from({ length: 7 }, (_, k) => p.load(instance.instance + 64 + 4 * k)),
      crtSeed: thread ? p.load(thread + 20) : 1,
      records: curveRecords(instance),
    };
  }
  const state = instance.state;
  return {
    cache: [
      state.active >>> 0,
      state.life >>> 0,
      floatBits(state.scale),
      state.frequency >>> 0,
      state.batch >>> 0,
      state.warm >>> 0,
      state.repeat >>> 0,
    ],
    crtSeed: instance.module.shared.crtSeed ?? 1,
    records: curveRecords(instance),
  };
}
export function sakuraOwnedState(instance) {
  const state = instance.state;
  return {
    cache: instance.process
      ? Array.from({ length: 5 }, (_, k) => instance.process.load(instance.instance + 64 + 4 * k))
      : [
          floatBits(state.scale),
          floatBits(state.speed),
          floatBits(state.life),
          state.warm >>> 0,
          state.active >>> 0,
        ],
    records: curveRecords(instance),
  };
}
export function fallSparkOwnedState(instance) {
  const state = instance.state;
  if (instance.process) {
    const p = instance.process,
      tls = instance.runtime.services.tlsSlot(p.load(instance.module.base + 0x113b8), false),
      thread = tls ? p.load(tls) : 0;
    return {
      cache: [60, 64, 68, 72, 76, 80, 88].map((offset) => p.load(instance.instance + offset)),
      crtSeed: thread ? p.load(thread + 20) : 1,
      records: curveRecords(instance, 84),
    };
  }
  return {
    cache: [
      state.life >>> 0,
      floatBits(state.scale),
      state.frequency >>> 0,
      state.batch >>> 0,
      state.repeat >>> 0,
      state.warm >>> 0,
      state.active >>> 0,
    ],
    crtSeed: instance.module.shared.crtSeed ?? 1,
    records: curveRecords(instance),
  };
}
