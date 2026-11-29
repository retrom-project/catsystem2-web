// SPDX-License-Identifier: MPL-2.0
import {
  KCSMachine,
  nativeReply,
  floatBits,
  bitsFloat,
  formatNativeAt,
  nativeLogBytes,
} from '../kcs.mjs';
import { nativeCatalog } from '../native/catalog.mjs';
import { nativeABI } from '../native/abi/index.mjs';
import {
  floatBytes,
  floats,
  floatWords,
  matrixStorage,
  copyCalculationBytes,
} from '../native/calculation-memory.mjs';
import { multiplyNativeMatrix } from '../native/calculation-math.mjs';
import { nativeGeometry } from '../native/geometry.mjs';
import { nativeMatrix } from '../native/matrix.mjs';
import { nativeScalarMath, nativeTrigWord, scalarArgumentWords } from '../native/scalar-math.mjs';
import { ParticleRandom } from '../ppi/random.mjs';
import {
  degreeToRadian,
  radianToDegree,
  x87AngleConversion,
  x87Atan2Word,
  x87RemainderWord,
  x87TriangleWaveWord,
  linearInterpolate,
  x87LinearInterpolate,
  roundInteger,
  triangleWave,
  rotateVector,
  quietFloat32Bits,
  x87AddWords,
  x87MultiplyWords,
  x87RotateVectorWords,
} from '../ppi/numeric.mjs';
import { MOTION_ABI, initialMotionObject } from './abi.mjs';
import { rotateRelativeSSEWords, rotateRelativeX87, yawPitchRollX87 } from './native-rotation.mjs';
import {
  inverseSSEWords,
  normalizeSSEWords,
  transformSSEWords,
  linearInterpolateSSEWords,
  rotateVectorSSEWords,
  sseFloat32Arithmetic,
} from './native-sse.mjs';
import {
  identity,
  inverse,
  multiply,
  multiplySSE,
  transform,
  transformFloat32Pairs,
  normalize,
  lengthSquared,
  translation,
  scaling,
  rotation,
  rotationAxis,
  yawPitchRoll,
} from './matrix.mjs';

const f = Math.fround;
// Only MOT receivers can inherit untouched manager bytes. Ordinary KCS memory
// keeps its TypedArray path; masks are allocated only for a region with unknown
// bytes and follow that region through opaque copies and cold restore.
class MotionMachine extends KCSMachine {
  constructor(...args) {
    super(...args);
    this.unknownMemory = null;
  }
  requireKnown(buffer, at, count) {
    const mask = this.unknownMemory?.get(buffer);
    if (mask && mask.subarray(at, at + count).includes(0))
      throw new Error(`Native MOT reads uninitialized memory bytes at offset ${at}, pc ${this.pc}`);
  }
  setKnowledge(buffer, at, count, known = null) {
    let mask = this.unknownMemory?.get(buffer);
    if (!mask && known?.includes(0)) {
      mask = new Uint8Array(buffer.length).fill(1);
      (this.unknownMemory ??= new Map()).set(buffer, mask);
    }
    if (!mask) return;
    if (known) mask.set(known, at);
    else mask.fill(1, at, at + count);
    if (!mask.includes(0)) {
      this.unknownMemory.delete(buffer);
      if (!this.unknownMemory.size) this.unknownMemory = null;
    }
  }
  bytes(address, count) {
    const [buffer, at] = this.region(address, count);
    this.requireKnown(buffer, at, count);
    return buffer.subarray(at, at + count);
  }
  load(address, width = 4, signed = false) {
    if (this.unknownMemory) {
      const [buffer, at] = this.region(address >>> 0, width);
      this.requireKnown(buffer, at, width);
    }
    return super.load(address, width, signed);
  }
  store(address, value, width = 4) {
    super.store(address, value, width);
    if (this.unknownMemory) {
      const [buffer, at] = this.region(address >>> 0, width);
      this.setKnowledge(buffer, at, width);
    }
  }
  writeBytes(address, bytes) {
    super.writeBytes(address, bytes);
    if (this.unknownMemory) {
      const [buffer, at] = this.region(address, bytes.length);
      this.setKnowledge(buffer, at, bytes.length);
    }
  }
  copyBytes(target, source, count) {
    const [destination, to] = this.region(target, count),
      [buffer, from] = this.region(source, count),
      known = this.unknownMemory?.get(buffer)?.slice(from, from + count) ?? null;
    destination.set(buffer.subarray(from, from + count).slice(), to);
    this.setKnowledge(destination, to, count, known);
  }
  free(address) {
    const result = super.free(address);
    if (this.unknownMemory) {
      const live = new Set([this.memory, this.shared, ...this.blocks]);
      for (const buffer of this.unknownMemory.keys())
        if (!live.has(buffer)) this.unknownMemory.delete(buffer);
      if (!this.unknownMemory.size) this.unknownMemory = null;
    }
    return result;
  }
  snapshot() {
    const state = super.snapshot(),
      regions = [this.memory, this.shared, ...this.blocks];
    state.unknownMemory = [...(this.unknownMemory ?? [])].map(([buffer, mask]) => {
      const region = regions.indexOf(buffer);
      if (region < 0) throw new Error('MOT unknown memory has no live owner');
      return { region, mask: mask.slice() };
    });
    return state;
  }
  restore(state) {
    super.restore(state);
    if (!Array.isArray(state.unknownMemory)) throw new Error('Invalid MOT memory knowledge');
    const regions = [this.memory, this.shared, ...this.blocks],
      masks = new Map();
    for (const { region, mask } of state.unknownMemory) {
      const buffer = regions[region];
      if (
        !Number.isInteger(region) ||
        !buffer ||
        masks.has(buffer) ||
        !(mask instanceof Uint8Array) ||
        mask.length !== buffer.length ||
        mask.some((value) => value !== 0 && value !== 1)
      )
        throw new Error('Invalid MOT memory knowledge region');
      if (mask.includes(0)) masks.set(buffer, mask.slice());
    }
    this.unknownMemory = masks.size ? masks : null;
  }
}
const unary = new Map([
  [1, Math.sin],
  [2, Math.cos],
  [3, Math.tan],
  [4, Math.asin],
  [5, Math.acos],
  [6, Math.atan],
  [8, Math.ceil],
  [9, Math.abs],
  [10, Math.floor],
  [12, Math.sqrt],
  [14, degreeToRadian],
  [15, radianToDegree],
]);

const COMPACT_MOTION_ABI = Object.freeze({
  ...MOTION_ABI,
  objectSize: 0x8c,
  sharedSize: 1188,
  frame: 140,
  active: 144,
  skip: 148,
  registers: 152,
  extraData: 1176,
  extraSize: 1180,
  flags: 1184,
});

export class MotionInstance {
  constructor(
    script,
    {
      profile,
      registers = [],
      registerWords = null,
      extra = null,
      delay = 0,
      flags = 0,
      random = new ParticleRandom(),
      calculations,
      onDebug = null,
      budget = 5000000 /* instruction budget  */,
    } = {},
  ) {
    this.script = script;
    this.profile = profile;
    this.contracts = nativeCatalog(profile, 'generic');
    const abi = nativeABI(profile);
    this.math = abi.math;
    this.interpreterMath = this.math?.interpreterUsesNativeScalarMath ? this.math : null;
    this.multiplyMatrix = abi.math?.motionMatrixMultiplySSE ? multiplySSE : multiply;
    this.transformVector = abi.math?.vectorTransformPairwise ? transformFloat32Pairs : transform;
    this.orderedScalarRotations = abi.motion?.orderedScalarRotations;
    this.matrixMemoryOperationsUseNativeOrder = abi.motion?.matrixMemoryOperationsUseNativeOrder;
    this.matrixVectorUseScalarD3DX = abi.motion?.matrixVectorUseScalarD3DX;
    this.vectorTransformUsesSSEWords = abi.motion?.vectorTransformUsesSSEWords;
    this.vectorNormalizeUsesSSEWords = abi.motion?.vectorNormalizeUsesSSEWords;
    this.matrixInverseUsesSSEWords = abi.motion?.matrixInverseUsesSSEWords;
    this.relativeRotationUsesSSEWords = abi.motion?.relativeRotationUsesSSEWords;
    this.vectorOperationsUseNativeGeometry = abi.motion?.vectorOperationsUseNativeGeometry;
    this.vectorComponentsUseX87 = abi.motion?.vectorComponentsUseX87;
    this.vectorComponentsUseSSEWords = abi.motion?.vectorComponentsUseSSEWords;
    this.geometryArgumentsReadFrame = abi.motion?.geometryArgumentsReadFrame;
    this.controlIgnoresArgumentTail = abi.motion?.controlIgnoresArgumentTail;
    this.skipBypassesDelay = abi.motion?.skipBypassesDelay !== false;
    this.currentMatrixFallback = abi.motion?.currentMatrixFallback;
    this.zeroWidthRotationReadsStack = abi.motion?.zeroWidthRotationReadsStack;
    this.calculations = calculations;
    this.layout = abi.motion?.compactStateBytes === 0x8c ? COMPACT_MOTION_ABI : MOTION_ABI;
    this.shared = new Uint8Array(this.layout.sharedSize);
    this.view = new DataView(this.shared.buffer);
    this.displayTail = initialMotionObject().subarray(0x8c, 0x90);
    this.displayKnown = null;
    this.shared
      .subarray(0, this.layout.objectSize)
      .set(initialMotionObject().subarray(0, this.layout.objectSize));
    this.delay = delay >>> 0;
    this.random = random;
    this.onDebug = onDebug;
    this.budget = budget;
    this.calls = new Map();
    this.messages = [];
    this.machine = new MotionMachine(script, this, this.shared);
    this.view.setInt32(this.layout.active, 1, true);
    this.view.setUint32(this.layout.flags, flags, true);
    this.setRegisters(registers);
    if (registerWords) this.setRegisterWords(registerWords);
    if (extra) this.setExtra(extra);
  }
  get object() {
    if (this.layout.objectSize === MOTION_ABI.objectSize)
      return this.shared.subarray(0, MOTION_ABI.objectSize);
    const out = new Uint8Array(MOTION_ABI.objectSize);
    out.set(this.shared.subarray(0, this.layout.objectSize), 0);
    out.set(this.displayTail, 0x8c);
    return out;
  }
  setObject(bytes, known = null) {
    if (bytes.length !== MOTION_ABI.objectSize || (known && known.length !== bytes.length))
      throw new Error('Invalid MOT object bank size');
    this.shared.subarray(0, this.layout.objectSize).set(bytes.subarray(0, this.layout.objectSize));
    if (this.layout.objectSize < MOTION_ABI.objectSize) {
      this.displayTail = bytes.slice(0x8c, 0x90);
      this.displayKnown = known ? known.slice(0x8c, 0x90) : null;
    }
    this.machine.setKnowledge(
      this.shared,
      0,
      this.layout.objectSize,
      known ? known.subarray(0, this.layout.objectSize) : null,
    );
  }
  objectKnowledge() {
    const raw = this.machine.unknownMemory?.get(this.shared)?.slice(0, this.layout.objectSize);
    if (this.layout.objectSize === MOTION_ABI.objectSize) return raw?.includes(0) ? raw : null;
    if (!raw?.includes(0) && !this.displayKnown?.includes(0)) return null;
    const out = new Uint8Array(MOTION_ABI.objectSize).fill(1);
    if (raw) out.set(raw, 0);
    if (this.displayKnown) out.set(this.displayKnown, 0x8c);
    return out;
  }
  get frame() {
    return this.machine.load(0x80000000 + this.layout.frame) | 0;
  }
  get activeWord() {
    return this.machine.load(0x80000000 + this.layout.active);
  }
  get active() {
    return this.activeWord !== 0;
  }
  get skip() {
    return this.machine.load(0x80000000 + this.layout.skip) !== 0;
  }
  setRegisters(registers) {
    for (let i = 0; i < this.layout.registerCount; i++)
      this.view.setFloat32(this.layout.registers + i * 4, registers[i] ?? 0, true);
    this.machine.setKnowledge(this.shared, this.layout.registers, 1024);
    this.machine.store(0x80000000 + this.layout.active, 1);
  }
  setRegisterWords(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length % 4)
      throw new TypeError('MOT register words must be raw DWORDs');
    this.shared.fill(0, this.layout.registers, this.layout.registers + 1024);
    this.shared.set(bytes.subarray(0, 1024), this.layout.registers);
    this.machine.setKnowledge(this.shared, this.layout.registers, 1024);
    this.machine.store(0x80000000 + this.layout.active, 1);
  }
  setExtra(bytes) {
    if (!(bytes instanceof Uint8Array)) throw new TypeError('MOT extra data must be bytes');
    const old = this.machine.load(0x80000000 + this.layout.extraData);
    if (old) this.machine.free(old);
    const address = bytes.length ? this.machine.allocate(bytes.length) : 0;
    if (bytes.length) this.machine.writeBytes(address, bytes);
    this.machine.store(0x80000000 + this.layout.extraData, address);
    this.machine.store(0x80000000 + this.layout.extraSize, bytes.length);
  }
  setSkip(enabled = true) {
    this.machine.store(0x80000000 + this.layout.skip, Number(enabled));
  }
  run() {
    // Native sub_8773A0 resets PC/SP/floor/FP, retaining data and heap allocations.
    this.machine.start();
    const result = this.machine.run({ budget: this.budget });
    if (result.status !== 'halted' && !(result.status === 'yielded' && !this.active))
      throw new Error(
        `MOT ${this.script.name || '<script>'} ${result.status} at frame ${this.frame}`,
      );
    return { ...result, active: this.active, frame: this.frame };
  }
  update(elapsed) {
    if (!Number.isInteger(elapsed) || elapsed < 0 || elapsed > 0xffffffff)
      throw new RangeError('MOT elapsed frame must be uint32');
    if (elapsed < this.delay && (!this.skipBypassesDelay || !this.skip))
      return { active: this.active, executed: 0, delayed: true };
    this.machine.store(0x80000000 + this.layout.frame, elapsed - this.delay);
    // Native updates still execute inactive records until their owner removes them.
    return this.run();
  }
  finish() {
    const saved = this.shared.slice(this.layout.frame, this.layout.registers),
      known =
        this.machine.unknownMemory
          ?.get(this.shared)
          ?.slice(this.layout.frame, this.layout.registers) ?? null;
    this.machine.store(0x80000000 + this.layout.frame, 0xffffffff);
    this.setSkip();
    try {
      return this.run();
    } finally {
      this.shared.set(saved, this.layout.frame);
      this.machine.setKnowledge(this.shared, this.layout.frame, saved.length, known);
    }
  }
  native(id, args, machine) {
    const contract = this.contracts[id];
    if (!contract || contract.status === 'unknown' || !contract.parameters)
      throw new Error(`Unrecovered MOT native ${this.profile}:${id.toString(16)}`);
    const stackRotation = id === 23 && this.zeroWidthRotationReadsStack && args.length === 0;
    const scalarFrame = this.math?.scalarArgumentsReadFrame && contract.name.startsWith('math.');
    const geometryFrame =
      this.geometryArgumentsReadFrame && ((id >= 18 && id <= 37) || id === 43 || id === 44);
    if (
      id !== 0 &&
      !stackRotation &&
      !scalarFrame &&
      !geometryFrame &&
      !(this.controlIgnoresArgumentTail && id >= 38 && id <= 40) &&
      args.length !== contract.argumentWords
    )
      throw new Error(
        `MOT ${contract.name} expects ${contract.argumentWords} arguments, got ${args.length}`,
      );
    if (scalarFrame || geometryFrame)
      args = scalarArgumentWords(args, machine, contract.argumentWords);
    const word = (value) => nativeReply(1, value >>> 0),
      real = (value) => word(floatBits(f(value))),
      done = () => nativeReply(2),
      values = () => args.map(bitsFloat);
    const vector = (address, count) =>
      Array.from({ length: count }, (_, i) => bitsFloat(machine.load(address + i * 4)));
    const put = (address, numbers) =>
      numbers.forEach((value, i) => machine.store(address + i * 4, floatBits(value)));
    this.calls.set(id, (this.calls.get(id) || 0) + 1);
    if (stackRotation)
      return nativeMatrix(contract.name, args, machine, this.calculations, this.math);
    if (this.interpreterMath && id === 7) return word(x87Atan2Word(...args));
    if (this.interpreterMath && id === 11) return word(x87RemainderWord(...args));
    if (this.interpreterMath?.triangleWaveUsesX87 && id === 42)
      return word(x87TriangleWaveWord(...args));
    if (this.math?.lerpUsesSSEWords && id === 41) return word(linearInterpolateSSEWords(...args));
    if (
      (this.currentMatrixFallback && id >= 23 && id <= 26) ||
      (id === 43 && this.math?.yawPitchRollUsesSSEWords)
    )
      return nativeMatrix(contract.name, args, machine, this.calculations, this.math);
    if (id === 27 && this.matrixInverseUsesSSEWords) {
      const storage = matrixStorage(machine, args[0], this.calculations),
        bytes = storage.read(),
        result = inverseSSEWords(floatWords(bytes));
      if (result) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        result.forEach((word, i) => view.setUint32(i * 4, word, true));
        storage.write(bytes);
      }
      return done();
    }
    if (
      (id === 31 && this.vectorNormalizeUsesSSEWords) ||
      (id === 37 && this.vectorTransformUsesSSEWords)
    ) {
      const [target, source] = args;
      machine.region(target, 16);
      const read = (address, count) =>
        Array.from({ length: count }, (_, i) => machine.load((address + i * 4) >>> 0));
      let result;
      if (id === 31) result = normalizeSSEWords(read(target, 4));
      else {
        machine.region(source, 64);
        result = transformSSEWords(read(target, 4), read(source, 16));
      }
      result.forEach((value, i) => machine.store((target + i * 4) >>> 0, value));
      return done();
    }
    if (
      (this.matrixVectorUseScalarD3DX && (id === 27 || id === 29 || id === 31 || id === 37)) ||
      (this.matrixMemoryOperationsUseNativeOrder && (id === 28 || id === 30)) ||
      (id === 29 && this.math?.matrixMultiplyUsesSSEWords) ||
      (this.vectorOperationsUseNativeGeometry && id >= 32 && id <= 36)
    )
      return nativeGeometry(
        contract.name,
        args,
        machine,
        contract.argumentWords,
        this.calculations,
        this.math,
      );
    const scalarMath =
        this.interpreterMath ?? (id === 13 && this.math?.powUsesSSE2Identities ? this.math : null),
      scalarReply =
        scalarMath &&
        nativeScalarMath(
          contract.name,
          args,
          machine,
          contract.argumentWords,
          scalarMath.anglesUseX87,
          scalarMath.atan2UsesX87,
          scalarMath.powUsesSSE2Identities,
          scalarMath.trigUsesNativeReduction,
        );
    if (scalarReply) return scalarReply;
    if (id === 14 && this.math?.anglesUseX87)
      return real(x87AngleConversion(bitsFloat(args[0]), true));
    if (unary.has(id)) return real(unary.get(id)(bitsFloat(args[0])));
    switch (id) {
      case 0: {
        const text = new TextDecoder('shift_jis').decode(
          nativeLogBytes(formatNativeAt(args[0] ?? machine.nativeArgument(0), machine)),
        );
        this.messages.push({ frame: this.frame, text });
        this.onDebug?.(text);
        return done();
      }
      case 7:
        return real(Math.atan2(...values()));
      case 11: {
        const [a, b] = values();
        return real(a % b);
      }
      case 13:
        return real(Math.pow(...values()));
      case 16:
        return word(Math.abs(args[0] | 0));
      case 17:
        return word(roundInteger(bitsFloat(args[0]), this.interpreterMath?.roundIntegerResult));
      case 18:
      case 19:
      case 20: {
        if (this.vectorComponentsUseSSEWords) {
          const addresses = args.slice(0, 3),
            vector = addresses.map((address) => machine.load(address)),
            sine = nativeTrigWord('sin', args[3], this.math?.trigUsesNativeReduction),
            cosine = nativeTrigWord('cos', args[3], this.math?.trigUsesNativeReduction);
          rotateVectorSSEWords(vector, id - 18, sine, cosine).forEach((word, index) =>
            machine.store(addresses[index], word),
          );
          return done();
        }
        if (this.vectorComponentsUseX87) {
          const addresses = args.slice(0, 3),
            vector = addresses.map((address) => quietFloat32Bits(machine.load(address))),
            sine = nativeTrigWord('sin', args[3], this.math?.trigUsesNativeReduction),
            cosine = nativeTrigWord('cos', args[3], this.math?.trigUsesNativeReduction);
          x87RotateVectorWords(vector, id - 18, sine, cosine).forEach((word, index) =>
            machine.store(addresses[index], word),
          );
          return done();
        }
        const vector = args.slice(0, 3).map((address) => bitsFloat(machine.load(address)));
        const rotated = rotateVector(vector, ['x', 'y', 'z'][id - 18], bitsFloat(args[3]));
        args.slice(0, 3).forEach((address, i) => machine.store(address, floatBits(rotated[i])));
        return done();
      }
      case 21:
      case 22: {
        if (this.vectorComponentsUseSSEWords) {
          const operation = id === 21 ? 'add' : 'multiply';
          args.slice(0, 3).forEach((address, i) => {
            const component = machine.load(address),
              factor = args[i + 3];
            machine.store(
              address,
              i === 2
                ? sseFloat32Arithmetic(operation, component, factor)
                : sseFloat32Arithmetic(operation, factor, component),
            );
          });
          return done();
        }
        if (this.vectorComponentsUseX87) {
          const components = args.slice(0, 3).map((address) => {
              const bytes = machine.bytes(address, 4);
              return new DataView(bytes.buffer, bytes.byteOffset, 4);
            }),
            operation = id === 21 ? x87AddWords : x87MultiplyWords;
          // Translation and scaling read each component after the previous write.
          components.forEach((view, index) => {
            const component = view.getUint32(0, true),
              factor = quietFloat32Bits(args[index + 3]),
              result =
                index === 2
                  ? operation(component, factor, true)
                  : operation(factor, component, true);
            view.setUint32(0, result, true);
          });
          return done();
        }
        const vector = args.slice(0, 3).map((address) => bitsFloat(machine.load(address)));
        args
          .slice(0, 3)
          .forEach((address, i) =>
            machine.store(
              address,
              floatBits(
                f(
                  id === 21
                    ? vector[i] + bitsFloat(args[i + 3])
                    : vector[i] * bitsFloat(args[i + 3]),
                ),
              ),
            ),
          );
        return done();
      }
      case 23: {
        let matrix = vector(args[0], 16);
        args.slice(1).forEach((angle, i) => {
          matrix = this.multiplyMatrix(matrix, rotation(['x', 'y', 'z'][i], bitsFloat(angle)));
        });
        put(args[0], matrix);
        return done();
      }
      case 24:
      case 25:
        put(
          args[0],
          multiply(
            vector(args[0], 16),
            (id === 24 ? translation : scaling)(...args.slice(1).map(bitsFloat)),
          ),
        );
        return done();
      case 26:
        put(args[0], identity());
        return done();
      case 27: {
        const inverted = inverse(vector(args[0], 16));
        if (inverted) put(args[0], inverted);
        return done();
      }
      case 28:
        copyCalculationBytes(machine, args[0], args[1], 64);
        return done();
      case 29: {
        const product = this.matrixMemoryOperationsUseNativeOrder ? this.multiplyMatrix : multiply;
        put(args[0], product(vector(args[0], 16), vector(args[1], 16)));
        return done();
      }
      case 30:
        put(
          args[0],
          vector(args[0], 16).map((n, i) => f(n - vector(args[1], 16)[i])),
        );
        return done();
      case 31:
        put(args[0], normalize(vector(args[0], 4)));
        return done();
      case 32:
      case 33:
        put(
          args[0],
          vector(args[0], 4).map((n, i) =>
            f(id === 32 ? n + vector(args[1], 4)[i] : n - vector(args[1], 4)[i]),
          ),
        );
        return done();
      case 34:
        return real(Math.sqrt(lengthSquared(vector(args[0], 4))));
      case 35:
        return real(lengthSquared(vector(args[0], 4)));
      case 36:
        put(
          args[0],
          vector(args[0], 4).map((n) => f(n * bitsFloat(machine.load(args[1])))),
        );
        return done();
      case 37:
        put(args[0], transform(vector(args[0], 4), vector(args[1], 16)));
        return done();
      case 43: {
        if (this.orderedScalarRotations) {
          const destination = machine.bytes(args[0], 64);
          const matrix = floats(destination);
          if (matrix.some((value) => !Number.isFinite(value)))
            throw new RangeError('Non-finite scalar rotation matrix');
          destination.set(
            floatBytes(
              multiplyNativeMatrix(
                matrix,
                yawPitchRollX87(
                  ...args.slice(1).map(bitsFloat),
                  this.math?.d3dxUsesNativeReduction,
                ),
              ),
            ),
          );
          return done();
        }
        put(
          args[0],
          this.multiplyMatrix(vector(args[0], 16), yawPitchRoll(...args.slice(1).map(bitsFloat))),
        );
        return done();
      }
      case 44: {
        if (this.relativeRotationUsesSSEWords) {
          const destination = machine.bytes(args[0], 64),
            matrix = floatWords(destination),
            reference = floatWords(machine.bytes(args[1], 64)),
            angles = floatWords(machine.bytes(args[2], 12)),
            result = rotateRelativeSSEWords(
              matrix,
              reference,
              angles,
              this.math?.axisRotationUsesX87Words,
            ),
            view = new DataView(destination.buffer, destination.byteOffset, destination.byteLength);
          result.forEach((word, i) => view.setUint32(i * 4, word, true));
          return done();
        }
        if (this.orderedScalarRotations) {
          const destination = machine.bytes(args[0], 64),
            matrix = floats(destination),
            reference = floats(machine.bytes(args[1], 64)),
            angles = floats(machine.bytes(args[2], 12));
          if ([...matrix, ...reference].some((value) => !Number.isFinite(value)))
            throw new RangeError('Non-finite scalar rotation matrix');
          destination.set(
            floatBytes(
              rotateRelativeX87(matrix, reference, angles, this.math?.d3dxUsesNativeReduction),
            ),
          );
          return done();
        }
        const reference = vector(args[1], 16),
          angles = vector(args[2], 3);
        const x = this.transformVector([-1, 0, 0, 0], reference);
        x[1] = 0;
        const axes = [
          normalize(x),
          [0, -1, 0, 0],
          normalize(this.transformVector([0, 0, -1, 0], reference)),
        ];
        let matrix = vector(args[0], 16);
        axes.forEach((axis, i) => {
          matrix = this.multiplyMatrix(matrix, rotationAxis(axis.slice(0, 3), angles[i]));
        });
        put(args[0], matrix);
        return done();
      }
      case 38:
        this.machine.store(0x80000000 + this.layout.active, 0);
        return nativeReply(4);
      case 39:
        return word(this.random.rand());
      case 40:
        return real(this.random.frand(this.math?.randomFloatUsesX87));
      case 41:
        return real(
          (this.interpreterMath?.lerpUsesX87 ? x87LinearInterpolate : linearInterpolate)(
            ...values(),
          ),
        );
      case 42:
        return real(triangleWave(...values()));
      default:
        throw new Error(`MOT native ${contract.name} is not implemented`);
    }
  }
  snapshot() {
    return {
      profile: this.profile,
      name: this.script.name || null,
      shared: this.shared.slice(),
      delay: this.delay,
      machine: this.machine.snapshot(),
      random: this.random.snapshot(),
      calls: [...this.calls],
      messages: structuredClone(this.messages),
    };
  }
  restore(state) {
    if (
      state.profile !== this.profile ||
      state.name !== (this.script.name || null) ||
      !(state.shared instanceof Uint8Array) ||
      state.shared.length !== this.shared.length
    )
      throw new Error('MOT checkpoint profile/script/shared-state mismatch');
    this.shared.set(state.shared);
    this.delay = state.delay >>> 0;
    this.machine.restore(state.machine);
    this.random.restore(state.random);
    this.calls = new Map(state.calls);
    this.messages = structuredClone(state.messages);
  }
}
