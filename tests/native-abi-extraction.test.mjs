// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  inspectNativeTables,
  inspectHandler,
  parseDisassembly,
  extractNativeABI,
  analyzeNativeExecutable,
  proposeNativeABI,
} from '../scripts/extract-native-abi.mjs';
import { readPE, sources } from '../scripts/native-audit.mjs';

function fixture() {
  const bytes = Buffer.alloc(0x2600);
  bytes.write('MZ');
  bytes.writeUInt32LE(0x80, 60);
  bytes.write('PE\0\0', 0x80);
  bytes.writeUInt16LE(0x14c, 0x84);
  bytes.writeUInt16LE(2, 0x86);
  bytes.writeUInt16LE(224, 0x94);
  bytes.writeUInt16LE(0x10b, 0x98);
  bytes.writeUInt32LE(0x400000, 0xb4);
  for (const [i, name, rva, raw, size, flags] of [
    [0, '.text', 0x1000, 0x200, 0x400, 0x60000020],
    [1, '.data', 0x8000, 0x600, 0x2000, 0xc0000040],
  ]) {
    const at = 0x178 + i * 40;
    bytes.write(name, at);
    bytes.writeUInt32LE(size, at + 8);
    bytes.writeUInt32LE(rva, at + 12);
    bytes.writeUInt32LE(size, at + 16);
    bytes.writeUInt32LE(raw, at + 20);
    bytes.writeUInt32LE(flags, at + 36);
  }
  for (const [at, count] of [
    [0x600, 256],
    [0xb00, 45],
    [0xc00, 44],
    [0xcb8, 51],
  ])
    for (let i = 0; i < count; i++) bytes.writeUInt32LE(0x401000 + (i % 8) * 16, at + 4 * i);
  return bytes;
}

test('static table discovery uses writable structures, handles aliases and relocates', () => {
  const bytes = fixture(),
    found = inspectNativeTables(bytes);
  assert.equal(found.status, 'candidate');
  assert.deepEqual(
    found.tables.map((t) => [t.name, t.count]),
    [
      ['main', 256],
      ['generic', 45],
      ['particle-v1', 44],
      ['particle-v2', 51],
    ],
  );
  assert.equal(found.tables[0].distinctHandlers, 8);
  assert.equal(found.tables[0].entries[3].handlerVA, '0x00401030');
  const moved = Buffer.from(bytes);
  moved.writeUInt32LE(0x500000, 0xb4);
  for (const table of found.tables)
    for (const entry of table.entries) {
      const pe = readPE(bytes),
        at = pe.offset(Number(table.tableVA) + entry.id * 4);
      moved.writeUInt32LE(Number(entry.handlerVA) + 0x100000, at);
    }
  assert.equal(inspectNativeTables(moved).tables[0].tableVA, '0x00508000');
});

test('ambiguous, malformed and wrapped images never yield an accepted table', () => {
  const bytes = fixture();
  for (let i = 0; i < 45; i++) bytes.writeUInt32LE(0x401000, 0x1200 + 4 * i);
  assert.equal(inspectNativeTables(bytes).status, 'needs-review');
  const wrapped = fixture();
  wrapped.fill(0, 0x1a0, 0x1a8);
  wrapped.write('.bind', 0x1a0);
  assert.equal(inspectNativeTables(wrapped).status, 'needs-unwrapped-sample');
  assert.deepEqual(inspectNativeTables(wrapped).tables, []);
  assert.throws(() => inspectNativeTables(Buffer.from('MZ')), /bounds|offset|buffer/i);
  const truncated = fixture();
  truncated.writeUInt32LE(0xffffff, 0x1b0);
  assert.throws(() => inspectNativeTables(truncated), /exceeds/);
});

test('bounded CFG retains both return controls and reports argument reads as partial', () => {
  const instructions = parseDisassembly(`
  401000: 8b 44 24 0c     mov eax,DWORD PTR [esp+0xc]
  401004: 8b 48 08        mov ecx,DWORD PTR [eax+0x8]
  401007: 85 c9           test ecx,ecx
  401009: 74 07           je 0x401012
  40100b: b8 01 00 00 00  mov eax,0x1
  401010: c3              ret
  401012: 33 c0           xor eax,eax
  401014: c3              ret
`);
  const bytes = fixture(),
    result = inspectHandler(bytes, readPE(bytes), instructions, 0x401000);
  assert.equal(result.complete, true);
  assert.equal(result.signature.parameters, null);
  assert.deepEqual(result.signature.directArgumentByteOffsets, [8]);
  assert.deepEqual(result.signature.controlCodes, [0, 1]);
  assert.equal(result.signature.controlsComplete, true);
  const tail = parseDisassembly('401000: e9 fb ff 00 00 jmp 0x411000');
  assert.equal(inspectHandler(bytes, readPE(bytes), tail, 0x401000).complete, false);
});

function syntheticProposePE({
  version = '2.6.1.41',
  mainCount = 890,
  blockSizes = [4264, 56, 28],
  voiceRows = 48,
  sysplayOff = 0x9940,
  queryOff = 0x660c,
  slotImms = {
    262: 264,
    272: 293,
    520: 355,
    534: 282,
    570: 413,
    571: 416,
    572: 415,
    611: 420,
    690: 455,
  },
  markers = [],
} = {}) {
  const imageBase = 0x400000,
    textRva = 0x1000,
    textRaw = 0x400,
    textSize = 0x800,
    dataRva = 0x2000,
    dataRaw = 0xc00,
    dataSize = 0x2000,
    rsrcRva = 0x4000,
    rsrcRaw = 0x2c00,
    rsrcSize = 0x200,
    bytes = Buffer.alloc(rsrcRaw + rsrcSize);
  bytes.write('MZ', 0);
  bytes.writeUInt32LE(0x80, 0x3c);
  bytes.write('PE\0\0', 0x80);
  bytes.writeUInt16LE(0x14c, 0x84);
  bytes.writeUInt16LE(3, 0x86);
  bytes.writeUInt16LE(224, 0x94);
  bytes.writeUInt16LE(0x10b, 0x98);
  bytes.writeUInt32LE(imageBase, 0xb4);
  bytes.writeUInt32LE(rsrcRva, 0x98 + 96 + 16);
  bytes.writeUInt32LE(rsrcSize, 0x98 + 96 + 20);
  for (const [i, name, rva, raw, size, flags] of [
    [0, '.text', textRva, textRaw, textSize, 0x60000020],
    [1, '.data', dataRva, dataRaw, dataSize, 0xc0000040],
    [2, '.rsrc', rsrcRva, rsrcRaw, rsrcSize, 0x40000040],
  ]) {
    const at = 0x178 + i * 40;
    bytes.write(name, at);
    bytes.writeUInt32LE(size, at + 8);
    bytes.writeUInt32LE(rva, at + 12);
    bytes.writeUInt32LE(size, at + 16);
    bytes.writeUInt32LE(raw, at + 20);
    bytes.writeUInt32LE(flags, at + 36);
  }
  let codeAt = 0x10;
  const emitHandler = (machineBytes) => {
    const va = imageBase + textRva + codeAt;
    Buffer.from(machineBytes).copy(bytes, textRaw + codeAt);
    codeAt = (codeAt + machineBytes.length + 15) & ~15;
    return va;
  };
  const defaultVA = emitHandler([0xc2, 0x10, 0x00]);
  const slotMap = new Map();
  // Slot 360: push b0, push b1, push b2, ret 0x10
  const b360 = [];
  for (const sz of blockSizes) {
    if (sz <= 127) b360.push(0x6a, sz);
    else {
      const tmp = Buffer.alloc(5);
      tmp[0] = 0x68;
      tmp.writeUInt32LE(sz, 1);
      b360.push(...tmp);
    }
  }
  b360.push(0xc2, 0x10, 0x00);
  slotMap.set(360, emitHandler(b360));
  // Slot 582: mov eax, [edx+ecx*4+sysplayOff]; ret 0x10
  const b582 = Buffer.from([0x8b, 0x84, 0x8a, 0, 0, 0, 0, 0xc2, 0x10, 0x00]);
  b582.writeInt32LE(sysplayOff, 3);
  slotMap.set(582, emitHandler(b582));
  // Slot 583: cmp eax, voiceRows; ret 0x10
  slotMap.set(583, emitHandler([0x83, 0xf8, voiceRows, 0xc2, 0x10, 0x00]));
  // Slot 589: mov ecx, [edx+queryOff]; mov ecx, [edx+queryOff+4]; ret 0x10
  const b589 = Buffer.from([0x8b, 0x8a, 0, 0, 0, 0, 0x8b, 0x8a, 0, 0, 0, 0, 0xc2, 0x10, 0x00]);
  b589.writeInt32LE(queryOff, 2);
  b589.writeInt32LE(queryOff + 4, 8);
  slotMap.set(589, emitHandler(b589));
  for (const [id, imm] of Object.entries(slotImms)) {
    const tmp = Buffer.from([0x68, 0, 0, 0, 0, 0xc2, 0x10, 0x00]);
    tmp.writeUInt32LE(imm, 1);
    slotMap.set(Number(id), emitHandler(tmp));
  }
  for (let i = 0; i < mainCount; i++)
    bytes.writeUInt32LE(slotMap.get(i) ?? defaultVA, dataRaw + i * 4);
  for (let i = 0; i < 45; i++) bytes.writeUInt32LE(defaultVA, dataRaw + 0x1200 + i * 4);
  for (let i = 0; i < 44; i++) bytes.writeUInt32LE(defaultVA, dataRaw + 0x1400 + i * 4);
  for (let i = 0; i < 51; i++) bytes.writeUInt32LE(defaultVA, dataRaw + 0x1400 + 184 + i * 4);
  let strAt = dataRaw + 0x1c00;
  for (const m of markers) {
    bytes.write(`${m}\0`, strAt);
    strAt += m.length + 1;
  }
  for (const [at, id, target] of [
    [0, 16, 0x80000018],
    [24, 1, 0x80000030],
    [48, 0, 72],
  ]) {
    bytes.writeUInt16LE(1, rsrcRaw + at + 14);
    bytes.writeUInt32LE(id, rsrcRaw + at + 16);
    bytes.writeUInt32LE(target, rsrcRaw + at + 20);
  }
  bytes.writeUInt32LE(rsrcRva + 88, rsrcRaw + 72);
  bytes.writeUInt32LE(92, rsrcRaw + 76);
  bytes.writeUInt16LE(92, rsrcRaw + 88);
  bytes.writeUInt16LE(52, rsrcRaw + 90);
  Array.from('VS_VERSION_INFO').forEach((ch, idx) =>
    bytes.writeUInt16LE(ch.charCodeAt(0), rsrcRaw + 94 + idx * 2),
  );
  bytes.writeUInt32LE(0xfeef04bd, rsrcRaw + 128);
  bytes.writeUInt32LE(0x10000, rsrcRaw + 132);
  const [a, b, c, d] = version.split('.').map(Number);
  bytes.writeUInt32LE((a << 16) | b, rsrcRaw + 136);
  bytes.writeUInt32LE((c << 16) | d, rsrcRaw + 140);
  return bytes;
}

test('analyzeNativeExecutable and proposeNativeABI extract config layout, offsets and strategy', () => {
  const pe = syntheticProposePE();
  const analysis = analyzeNativeExecutable(pe);
  assert.equal(analysis.engineVersion, '2.6.1.41');
  assert.deepEqual(analysis.configuration.blockSizes, [4264, 56, 28, 12]);
  assert.equal(analysis.configuration.systemVoiceRows, 48);
  assert.equal(analysis.configuration.systemVoiceQueryWordIndex, -3277);
  assert.deepEqual(analysis.configuration.voiceRecords, { count: 48, firstByte: 20, stride: 88 });
  assert.deepEqual(analysis.messages.offsetsRelativeTo76, {
    areaOffset: -22,
    controlOffset: -22,
    screenPrimaryOffset: -22,
    screenMosaicOffset: -52,
  });
  assert.equal(analysis.messages.particleTaskMessageStart, 292);
  assert.equal(analysis.messages.textCp932First, 420);
  const proposal = proposeNativeABI(pe);
  assert.equal(proposal.disposition, 'new-version-proposal');
  assert.equal(proposal.proposal.strategy, 'deriveLegacy63ABI');
  assert.equal(proposal.proposal.derivation.systemVoiceQueryWordIndex, -3277);
  const known = proposeNativeABI(syntheticProposePE({ version: '2.6.1.39', mainCount: 884 }));
  assert.equal(known.disposition, 'already-admitted-by-fallback');
  assert.equal(known.registeredProfile, 'futsuuno-engine-2.6.1.39');
});

test(
  'two reviewed private ABIs agree with address-independent extraction in extended mode',
  {
    skip: process.env.ABI_SURVEY_EXTENDED !== '1',
  },
  async () => {
    const root = process.env.ABI_SURVEY_FIXTURE_ROOT;
    assert.ok(root, 'ABI_SURVEY_FIXTURE_ROOT is required in extended mode');
    for (const source of sources) {
      const path = `${root}/${source.path}`,
        bytes = await readFile(path);
      const found = await extractNativeABI(path);
      assert.equal(found.sha256, source.sha256);
      assert.equal(found.status, 'candidate');
      for (const table of found.tables) {
        assert.equal(Number(table.tableVA), source.tables[table.name]);
        assert.equal(table.count, source.counts[table.name]);
        const pe = readPE(bytes);
        for (const entry of table.entries)
          assert.equal(
            Number(entry.handlerVA),
            bytes.readUInt32LE(pe.offset(Number(table.tableVA) + entry.id * 4)),
          );
      }
    }
  },
);
