// SPDX-License-Identifier: MPL-2.0
// Read-only semantic state for reviewed environment DLLs. Heap/code addresses
// never enter goldens or production; unused spline stack words are excluded.
import { floatBits } from '../src/kcs.mjs';

function writeSpline(view, at, path, limit) {
  for (let k = 0; k < 20; k++) {
    for (let axis = 0; axis < 3; axis++) {
      view.setFloat32(at + k * 32 + axis * 4, path.positions[k * 3 + axis], true);
      view.setFloat32(at + 12 + k * 32 + axis * 4, path.tangents[k * 3 + axis], true);
    }
    view.setFloat32(at + 28 + k * 32, path.lengths[k], true);
  }
  view.setFloat32(at + 640, path.duration, true);
  view.setFloat32(at + 644, path.total, true);
  view.setInt32(at + 648, limit, true);
  view.setInt32(at + 652, path.count, true);
}
function curveRecords(
  instance,
  {
    privatePointer = 60,
    stride = 692,
    pathOffset = 12,
    vectors = true,
    spinOffset,
    phaseOffset = 8,
  } = {},
) {
  if (instance.process) {
    const p = instance.process,
      bytes = instance.count
        ? Uint8Array.from(
            p.read(p.load(instance.instance + privatePointer), stride * instance.count),
          )
        : new Uint8Array(),
      view = new DataView(bytes.buffer);
    for (let n = 0; n < instance.count; n++)
      for (let k = 0; k < 20; k++) view.setUint32(n * stride + pathOffset + 24 + k * 32, 0, true);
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
      [phaseOffset, node.phase],
    ])
      view.setInt32(at + offset, value, true);
    writeSpline(view, at + pathOffset, node.path, node.pathLimit);
    if (vectors)
      for (let axis = 0; axis < 3; axis++) {
        view.setFloat32(at + pathOffset + 656 + axis * 4, node.previous[axis], true);
        view.setFloat32(at + pathOffset + 668 + axis * 4, node.direction?.[axis] ?? 0, true);
      }
    if (spinOffset != null) view.setFloat32(at + spinOffset, node.spin, true);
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
      records: curveRecords(instance, { privatePointer: 84 }),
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
export function dustOwnedState(instance) {
  const state = instance.state;
  return {
    cache: instance.process
      ? Array.from({ length: 5 }, (_, k) => instance.process.load(instance.instance + 60 + k * 4))
      : [
          state.active,
          floatBits(state.x),
          floatBits(state.y),
          floatBits(state.scale),
          floatBits(state.life),
        ],
    records: curveRecords(instance, {
      privatePointer: 80,
      stride: 684,
      pathOffset: 28,
      vectors: false,
      spinOffset: 24,
    }),
  };
}

function matrixPrecipitationOwnedState(instance, snow) {
  const stride = snow ? 196 : 192;
  if (instance.process) {
    const p = instance.process;
    return {
      matrix: Array.from({ length: 16 }, (_, k) => p.load(instance.instance + 64 + 4 * k)),
      cache: [
        128, 132, 136, 140, 144, 148, 152, 156, 160, 164, 180, 184, 188, 192, 196, 200, 204, 208,
        228, 232, 236,
      ].map((offset) => p.load(instance.instance + offset)),
      records: instance.count
        ? Buffer.from(p.read(p.load(instance.instance + 60), stride * instance.count)).toString(
            'hex',
          )
        : '',
    };
  }
  const state = instance.state,
    bytes = new Uint8Array(stride * instance.count),
    view = new DataView(bytes.buffer);
  state.particles.forEach((node, n) => {
    const at = n * stride;
    for (const [offset, value] of [
      [0, node.tick],
      [4, node.mark],
      [8, node.phase],
    ])
      view.setInt32(at + offset, value, true);
    node.matrix.forEach((value, k) => view.setFloat32(at + 12 + 4 * k, value, true));
    node.quad.flat().forEach((value, k) => view.setFloat32(at + 76 + 4 * k, value, true));
    view.setUint32(at + 124, node.tint, true);
    for (const [offset, values] of [
      [128, node.pos],
      [140, node.rot],
      [152, node.scale],
      [164, node.velocity],
    ])
      values.forEach((value, k) => view.setFloat32(at + offset + 4 * k, value, true));
    if (snow) view.setFloat32(at + 176, node.spin, true);
  });
  return {
    matrix: state.matrix.map(floatBits),
    cache: [
      ...state.anchor,
      ...state.globalScale,
      ...state.globalRot,
      state.elapsed,
      state.speed,
      state.speedRange,
      ...state.range,
    ]
      .map(floatBits)
      .concat(
        [state.active >>> 0, state.warm >>> 0],
        state.offset.slice(0, 2).map(floatBits),
        state.half.map(floatBits),
      ),
    records: Buffer.from(bytes).toString('hex'),
  };
}
export const matrixRainOwnedState = (instance) => matrixPrecipitationOwnedState(instance, false);
export const matrixSnowOwnedState = (instance) => matrixPrecipitationOwnedState(instance, true);

export function starOwnedState(instance) {
  let records = curveRecords(instance, {
    privatePointer: 100,
    stride: 708,
    pathOffset: 16,
    spinOffset: 696,
    phaseOffset: 12,
  });
  if (!instance.process) {
    const bytes = Buffer.from(records, 'hex'),
      view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    instance.state.particles.forEach((node, n) => {
      view.setFloat32(n * 708 + 700, node.size, true);
      view.setUint8(n * 708 + 704, node.alpha);
    });
    records = bytes.toString('hex');
  }
  const s = instance.state;
  return {
    cache: instance.process
      ? Array.from({ length: 10 }, (_, k) => instance.process.load(instance.instance + 60 + k * 4))
      : [
          ...s.origin.map(floatBits),
          ...s.target.map(floatBits),
          floatBits(s.scale),
          s.travel >>> 0,
          floatBits(s.fan),
          s.batch >>> 0,
        ],
    records,
  };
}

export function rubbleOwnedState(instance) {
  const bytes = instance.process
      ? Uint8Array.from(instance.process.read(instance.instance + 76, 656))
      : new Uint8Array(656),
    view = new DataView(bytes.buffer);
  if (!instance.process) writeSpline(view, 0, instance.state.launch, 20);
  for (let k = 0; k < 20; k++) view.setUint32(24 + k * 32, 0, true);
  const s = instance.state;
  return {
    launch: Buffer.from(bytes).toString('hex'),
    cache: instance.process
      ? [60, 64, 68, 72].map((offset) => instance.process.load(instance.instance + offset))
      : [s.active >>> 0, floatBits(s.scale), floatBits(s.life), s.batch >>> 0],
    records: curveRecords(instance, {
      privatePointer: 732,
      stride: 684,
      pathOffset: 28,
      vectors: false,
      spinOffset: 24,
    }),
  };
}

export function rainLineOwnedState(instance) {
  if (instance.process) {
    const p = instance.process;
    return {
      cache: [
        ...Array.from({ length: 10 }, (_, k) => p.load(instance.instance + 60 + k * 4)),
        p.load(instance.instance + 104),
      ],
      records: instance.count
        ? Buffer.from(p.read(p.load(instance.instance + 100), instance.count * 44)).toString('hex')
        : '',
    };
  }
  const s = instance.state,
    bytes = new Uint8Array(instance.count * 44),
    view = new DataView(bytes.buffer);
  s.particles.forEach((node, n) => {
    const at = n * 44;
    for (const [offset, value] of [
      [0, node.age],
      [4, node.mark],
      [8, node.mode],
    ])
      view.setInt32(at + offset, value, true);
    for (const [offset, vector] of [
      [12, node.velocity],
      [24, node.previous],
    ])
      vector.forEach((value, k) => view.setFloat32(at + offset + k * 4, value, true));
    view.setFloat32(at + 36, node.life, true);
    view.setFloat32(at + 40, node.alpha, true);
  });
  return {
    cache: [
      s.lifeMin >>> 0,
      s.lifeRange >>> 0,
      floatBits(s.angle),
      floatBits(s.spread),
      s.frequency >>> 0,
      s.batch >>> 0,
      s.warm >>> 0,
      floatBits(s.scale),
      floatBits(s.origin),
      floatBits(s.span),
      s.active >>> 0,
    ],
    records: Buffer.from(bytes).toString('hex'),
  };
}
