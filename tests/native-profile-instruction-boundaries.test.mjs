// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { structuredTestPE } from './fixtures/structured-native-pe.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { readPEHandlerInstructions } from '../src/native/pe-instructions.mjs';
import {
  verifyNativeExecutableStructure,
  extractRuntimeNativeAnchors,
  selectNativeProfile,
} from '../src/native/profile.mjs';

const profile = 'sdk-4.01-engine-2.6.1.74',
  abi = nativeABI(profile),
  expected = { mainCount: 1009, blockSizes: [5628, 60, 28, 12] };
function executable(noise, tail = [0x6a, 28, 0xc2, 0x10, 0]) {
  const bytes = structuredTestPE({ mainCount: 1009 });
  // Replace the fixture's Main360 handler with an independently authored normal
  // prologue, configuration pushes and unrelated instructions between them.
  bytes.fill(0xcc, 0x440, 0x480);
  bytes.set(
    [0x53, 0x8b, 0x74, 0x24, 0x10, 0x68, 0xfc, 0x15, 0, 0, ...noise, 0x6a, 60, ...tail],
    0x440,
  );
  return bytes;
}

for (const [name, noise] of [
  ['relative CALL operand containing RET and PUSH bytes', [0xe8, 0x9c, 0xc3, 0x68, 0x6a]],
  ['relative CALL whose operand begins with RET', [0xe8, 0xc3, 0x0b, 0x2f, 0]],
  ['register immediate', [0xb8, 0xc3, 0x68, 0x6a, 0]],
  ['SIB displacement', [0x8b, 0x84, 0x24, 0xc3, 0x68, 0x6a, 0]],
  ['memory immediate', [0xc7, 0x44, 0x24, 0x04, 0xc3, 0x68, 0x6a, 0]],
  ['conditional branch displacement', [0x0f, 0x84, 0xc3, 0x68, 0x6a, 0]],
  ['operand-size prefix', [0x66, 0xb8, 0xc3, 0x68]],
  ['address-size prefix', [0x67, 0x8b, 0x06, 0xc3, 0x68]],
  ['TEST group immediate', [0xf7, 0xc0, 0xc3, 0x68, 0x6a, 0]],
  ['SSE compare opcode', [0x0f, 0xc2, 0xc0, 0]],
]) {
  test(`PE configuration anchors ignore ${name}`, async () => {
    const bytes = executable(noise);
    assert.deepEqual(verifyNativeExecutableStructure(bytes, abi), expected);
    assert.deepEqual(extractRuntimeNativeAnchors(bytes)?.blockSizes, expected.blockSizes);
    const selected = await selectNativeProfile({
      names: () => ['engine.exe'],
      require: async () => bytes,
    });
    assert.equal(selected.profile, profile);
    assert.equal(selected.executable.abiObservation.route, 'structural');
  });
}

test('PE configuration scan stops at a real RET and refuses unknown instruction boundaries', () => {
  assert.equal(verifyNativeExecutableStructure(executable([], [0xc3, 0x6a, 28, 0xc3]), abi), null);
  assert.equal(
    verifyNativeExecutableStructure(executable([0x0f, 0x04]), abi),
    null,
    'an undefined opcode cannot be skipped byte by byte to manufacture anchors',
  );
});

test('PE voice and field anchors exclude patterns inside CALL operands', () => {
  const bytes = executable([]),
    view = new DataView(bytes.buffer),
    put = (slot, raw, code) => {
      view.setUint32(0xc00 + slot * 4, 0x101000 + raw - 0x400, true);
      bytes.set(code, raw);
    },
    disp = (value) => [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, value >>> 24];
  put(583, 0x600, [0xe8, 0x83, 0xf8, 0x20, 0, 0x83, 0xf8, 0x30, 0xc3]);
  put(582, 0x640, [
    0xe8,
    0x8b,
    0x84,
    0x81,
    0,
    0x10,
    0,
    0,
    0xc0,
    0x8b,
    0x84,
    0x81,
    ...disp(0x1a000),
    0xc3,
  ]);
  put(589, 0x680, [
    0xe8,
    0x8b,
    0x81,
    0,
    0x10,
    0,
    0,
    0x8b,
    0x81,
    ...disp(0x1a004),
    0x8b,
    0x91,
    ...disp(0x1a008),
    0xc3,
  ]);
  const anchors = extractRuntimeNativeAnchors(bytes);
  assert.equal(anchors.systemVoiceRows, 48);
  assert.equal(anchors.systemVoiceQueryWordIndex, 1);
});

test('PE instruction observations refuse truncated, unknown and overlong encodings', () => {
  assert.equal(readPEHandlerInstructions(Uint8Array.of(0xe8, 0xc3, 0), 0, 3), null);
  assert.equal(readPEHandlerInstructions(Uint8Array.of(0x8b, 0x84, 0x24, 0xc3), 0, 4), null);
  assert.equal(readPEHandlerInstructions(new Uint8Array(16).fill(0x66), 0, 16), null);
  assert.equal(readPEHandlerInstructions(Uint8Array.of(0x0f, 0x04), 0, 2), null);
  assert.equal(readPEHandlerInstructions(Uint8Array.of(0xc5, 0xf8, 0x77), 0, 3), null);
  const instructions = readPEHandlerInstructions(Uint8Array.of(0xe8, 0xc3, 0x68, 0x6a, 0), 0, 5);
  assert.deepEqual(
    instructions.map(({ opcode, length }) => ({ opcode, length })),
    [{ opcode: 0xe8, length: 5 }],
  );
  const bounded = readPEHandlerInstructions(
    Uint8Array.of(0xe8, 0xc3, 0x68, 0x6a, 0, 0x8b, 0x84, 0x24, 0, 0, 0, 0),
    0,
    8,
  );
  assert.deepEqual(
    bounded.map(({ opcode, length }) => ({ opcode, length })),
    [{ opcode: 0xe8, length: 5 }],
  );
});

test('PE structural admission accepts a code-marked readable section without its execute flag', async () => {
  const bytes = executable([]),
    view = new DataView(bytes.buffer),
    firstSection = 0x80 + 24 + 224;
  view.setUint32(firstSection + 36, 0xc0000020, true);
  assert.deepEqual(verifyNativeExecutableStructure(bytes, abi), expected);
  assert.equal(
    (await selectNativeProfile({ names: () => ['engine.exe'], require: async () => bytes }))
      .profile,
    profile,
  );
  view.setUint32(firstSection + 36, 0xc0000040, true);
  assert.equal(verifyNativeExecutableStructure(bytes, abi), null, 'data-only sections remain data');
  assert.equal(
    verifyNativeExecutableStructure(structuredTestPE({ wrapperName: '.enigma1' }), abi),
    null,
    'code flags do not grant admission to a wrapped executable',
  );
});
