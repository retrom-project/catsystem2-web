// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { openZipArchive, nodeGame } from '../scripts/node-files.mjs';
import {
  scanKCSBytecode,
  scanGame,
  validateFESExpression,
  auditEmoteDirectives,
  extractMplSpecFromCst,
  extractRwipeMaskFromCst,
  extractWipeMaskFromFes,
  extractParticleAuditFromCst,
  auditEmoteProgramHeaderTokens,
  auditPSZDocument,
  readHG3Headers,
  scanNativeTextEscapesAndCR,
  classifyArchiveHygiene,
  inspectPEMainTable,
  classifyPESlotBody,
  isStubJSHandler,
  hasAsciiCString,
  checkPEAgainstABI,
} from '../scripts/static-scan.mjs';
import { readKCS } from '../src/kcs.mjs';
import { nativeReply } from '../src/kcs/vm.mjs';
import { EmoteProfiles } from '../src/emote/profiles.mjs';
import { encodeAuthoredPSB } from './fixtures/emote-psb-fixture.mjs';
import { kcsProgram } from './helpers.mjs';

function buildZip(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = new TextEncoder().encode(entry.name);
    const raw =
      entry.data instanceof Uint8Array ? entry.data : new TextEncoder().encode(entry.data);
    const method = entry.deflate ? 8 : 0;
    const payload = method === 8 ? deflateRawSync(raw) : raw;

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    localChunks.push(lfh, payload);
    centralChunks.push(cd);
    offset += lfh.length + payload.length;
  }

  const cdOffset = offset;
  const cdSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdOffset, true);

  const total = cdOffset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of [...localChunks, ...centralChunks, eocd]) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

test('openZipArchive and nodeGame read both stored and deflated entries cleanly', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cs2-zip-test-'));
  try {
    const startupXml =
      '<?xml version="1.0" encoding="utf-8"?><document><APP><title>ZipScanTest</title><utfmode>1</utfmode></APP><SCREEN><width>800</width><height>600</height></SCREEN></document>';
    const fesText = '#DEFINE\nUNKNOWN_OBJ foo\n#OBJECT BADCOL\nfoo 1\n#START\nwait 1\n';
    const dummyKcs = kcsProgram([[59]]);
    const zipBytes = buildZip([
      { name: 'startup.xml', data: startupXml, deflate: false },
      { name: 'fes/test.fes', data: fesText, deflate: true },
      { name: 'kcs/main.kcs', data: dummyKcs, deflate: false },
    ]);
    const zipPath = join(dir, 'sample.zip');
    await writeFile(zipPath, zipBytes);

    const archive = await openZipArchive(zipPath);
    try {
      assert.equal(archive.entries.length, 3);
      const xmlEntry = archive.entries.find((e) => e.path === 'startup.xml');
      assert.equal(new TextDecoder().decode(await xmlEntry.read(0, 5)), '<?xml');
      const fesEntry = archive.entries.find((e) => e.path === 'fes/test.fes');
      assert.equal(new TextDecoder().decode(await fesEntry.read(0, 7)), '#DEFINE');
    } finally {
      await archive.close();
    }

    const game = await nodeGame(zipPath);
    try {
      assert.equal(game.title, 'ZipScanTest');
      assert.equal(game.width, 800);
      assert.equal(game.height, 600);
      assert.ok(game.names('fes').includes('test.fes'));
    } finally {
      await game.close();
    }

    const report = await scanGame(zipPath);
    assert.equal(report.startup.title, 'ZipScanTest');
    assert.equal(report.startup.utfMode, 1);
    assert.deepEqual(
      report.fes.unsupportedObjectTypes.map((e) => e.name),
      ['UNKNOWN_OBJ (unknown)'],
    );
    assert.deepEqual(
      report.fes.unknownColumns.map((e) => e.name),
      ['BADCOL'],
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('scanKCSBytecode extracts native calls and constant task creation kinds with names', async () => {
  // push 32 (kind), push 0 (parent), push 64 (name offset in data), gcall 0x42 (12 bytes), halt
  const bytes = kcsProgram(
    [[37, 32], [37, 0], [37, 64], [43, [3, 0x42], [3, 12]], [60], [59]],
    [[64, 'DebugDlg']],
  );
  const script = await readKCS(bytes);
  const result = scanKCSBytecode(script, { table: 'main', name: 'debug.kcs' });
  assert.equal(result.nativeCalls.length, 1);
  assert.equal(result.nativeCalls[0].id, 0x42);
  assert.equal(result.nativeCalls[0].argc, 3);
  assert.equal(result.taskCreates.length, 1);
  assert.deepEqual(result.taskCreates[0], {
    script: 'debug.kcs',
    pc: result.taskCreates[0].pc,
    kind: 32,
    taskName: 'DebugDlg',
  });
});

function buildSyntheticHG3({ width = 16, height = 16, bpp = 32, blendType = 0, extraTag = null }) {
  const sections = [];
  const stdinfo = new Uint8Array(40);
  const sv = new DataView(stdinfo.buffer);
  sv.setUint32(0, width, true);
  sv.setUint32(4, height, true);
  sv.setUint32(8, bpp, true);
  sections.push(['stdinfo', stdinfo]);
  if (blendType !== null) {
    const cptype = new Uint8Array(4);
    new DataView(cptype.buffer).setUint32(0, blendType, true);
    sections.push(['cptype', cptype]);
  }
  // Dummy compressed pixel payload that readHG3Headers must skip without decoding.
  sections.push(['img0000', new Uint8Array(64).fill(0xaa)]);
  if (extraTag) sections.push([extraTag, new Uint8Array(4)]);

  const secChunks = sections.map(([name, body], idx) => {
    const chunk = new Uint8Array(16 + body.length);
    for (let i = 0; i < Math.min(8, name.length); i++) chunk[i] = name.charCodeAt(i);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(8, idx + 1 < sections.length ? chunk.length : 0, true);
    dv.setUint32(12, body.length, true);
    chunk.set(body, 16);
    return chunk;
  });
  const totalSec = secChunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(12 + 8 + totalSec);
  out.set([0x48, 0x47, 0x2d, 0x33], 0); // HG-3
  const hv = new DataView(out.buffer);
  hv.setUint32(4, 12, true); // first frame offset
  hv.setUint32(8, 0x300, true);
  hv.setUint32(12, 0, true); // next frame = 0
  hv.setUint32(16, 0, true); // frame id = 0
  let cursor = 20;
  for (const chunk of secChunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

function buildMinimalPE32({
  imageBase = 0x100000,
  slotCount = 260,
  realSlots = [],
  constZeroSlots = [],
  wrapperSection = null,
} = {}) {
  // Layout: DOS(0x80) + NT/Opt/SecHeaders up to 0x200, .text at 0x200..0x600 (RVA 0x1000),
  // .data at 0x600..0x1000 (RVA 0x2000).
  const bytes = new Uint8Array(0x1000);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x4d; // 'M'
  bytes[1] = 0x5a; // 'Z'
  view.setUint32(0x3c, 0x80, true);
  bytes.set([0x50, 0x45, 0x00, 0x00], 0x80); // PE\0\0
  view.setUint16(0x80 + 6, wrapperSection ? 3 : 2, true); // NumberOfSections
  view.setUint16(0x80 + 20, 0xe0, true); // SizeOfOptionalHeader
  const opt = 0x80 + 24;
  view.setUint16(opt, 0x10b, true); // PE32 magic
  view.setUint32(opt + 28, imageBase, true);

  const writeSection = (idx, name, vSize, rva, rawSize, rawOff, flags) => {
    const at = opt + 0xe0 + idx * 40;
    for (let i = 0; i < Math.min(8, name.length); i++) bytes[at + i] = name.charCodeAt(i);
    view.setUint32(at + 8, vSize, true);
    view.setUint32(at + 12, rva, true);
    view.setUint32(at + 16, rawSize, true);
    view.setUint32(at + 20, rawOff, true);
    view.setUint32(at + 36, flags, true);
  };
  writeSection(0, '.text', 0x400, 0x1000, 0x400, 0x200, 0x60000020);
  writeSection(1, '.data', 0xa00, 0x2000, 0xa00, 0x600, 0xc0000040);
  if (wrapperSection) writeSection(2, wrapperSection, 0x100, 0x3000, 0x100, 0xf00, 0x60000020);

  // Stub 0 (noop): mov eax, 2; ret 0x10 at raw 0x200 (VA imageBase + 0x1000)
  const noopVA = imageBase + 0x1000;
  bytes.set([0xb8, 0x02, 0x00, 0x00, 0x00, 0xc2, 0x10, 0x00], 0x200);

  // Stub 1 (const-zero): xor eax, eax; mov [ecx], eax; mov eax, 1; ret 0x10 at raw 0x220
  const czVA = imageBase + 0x1020;
  bytes.set([0x33, 0xc0, 0x89, 0x01, 0xb8, 0x01, 0x00, 0x00, 0x00, 0xc2, 0x10, 0x00], 0x220);

  // Stub 2 (real): call +0; mov eax, 1; ret 0x10 at raw 0x240
  const realVA = imageBase + 0x1040;
  bytes.set([0xe8, 0x00, 0x00, 0x00, 0x00, 0xb8, 0x01, 0x00, 0x00, 0x00, 0xc2, 0x10, 0x00], 0x240);

  const realSet = new Set(realSlots);
  const czSet = new Set(constZeroSlots);
  for (let i = 0; i < slotCount; i++) {
    const va = realSet.has(i) ? realVA : czSet.has(i) ? czVA : noopVA;
    view.setUint32(0x600 + i * 4, va, true);
  }
  view.setUint32(0x600 + slotCount * 4, 0, true);
  return bytes;
}

test('validateFESExpression accepts native-tolerant expressions and rejects malformed syntax', () => {
  assert.equal(validateFESExpression('/55').ok, true);
  assert.equal(validateFESExpression('100+@').ok, true);
  assert.equal(validateFESExpression('$str0').ok, true);
  assert.equal(validateFESExpression('10/0').ok, true);
  assert.equal(validateFESExpression('970^').ok, true);
  const unclosed = validateFESExpression('(1 + 2');
  assert.equal(unclosed.ok, false);
  assert.match(unclosed.error, /Missing '\)'/i);
  const badCall = validateFESExpression('window.alert(1)');
  assert.equal(badCall.ok, false);
});

test('auditEmoteDirectives flags unknown directives in m2view.cnf, .dif, .pfl, and action files', () => {
  const texts = new Map([
    [
      'm2view.cnf',
      '#screenmag\n1.5\n#linked_with_window\n1\n#wndsize\n1280 720\n#mystery_cnf\nfoo\n#profile\nch01 ch01.pfl\n#action\nact.txt\n',
    ],
    ['ch01.pfl', '#charaname\na model.psz\n#bad_pfl\nx\n'],
    [
      'ch01_face.dif',
      '#scale\n1.0\n#position\n0 0\n#pattern\n%1 a 1\n#pattern_shift\n%1 a\n#same\n1 2\n#start\n1 2\n#smooth\nvar\n#group\nch01\n#group_inertia\nvar\n#waiting\nch01.wt\n#lip\n1 1\n#mystery_dif\n42\n',
    ],
    ['act.txt', '#action\njump\n#bad_act\n1\n'],
  ]);
  const res = auditEmoteDirectives(texts);
  assert.deepEqual(res.m2viewEditorDirectives, ['#wndsize']);
  assert.deepEqual(res.m2viewUnknownDirectives, ['#mystery_cnf']);
  assert.deepEqual(res.pflUnknownDirectives, [{ directive: '#bad_pfl', files: ['ch01.pfl'] }]);
  assert.deepEqual(res.difUnknownDirectives, [
    { directive: '#mystery_dif', files: ['ch01_face.dif'] },
  ]);
  assert.deepEqual(res.actionUnknownDirectives, [{ directive: '#bad_act', files: ['act.txt'] }]);
});

test('extractMplSpecFromCst handles bracketed/range slots and ignores subcommands', () => {
  assert.equal(extractMplSpecFromCst('mpl 1 ch01,0,a,b'), 'ch01,0,a,b');
  assert.equal(extractMplSpecFromCst('mpl [1,4,5] ch01,0,a'), 'ch01,0,a');
  assert.equal(extractMplSpecFromCst('mpl 1-3 load ch01,0,a'), 'ch01,0,a');
  assert.equal(extractMplSpecFromCst('fmpl ch01,0,a'), 'ch01,0,a');
  assert.equal(extractMplSpecFromCst('mpl [1,4,5] off'), null);
  assert.equal(extractMplSpecFromCst('mpl [1,4,5] pos 100,200'), null);
  assert.equal(extractMplSpecFromCst('mpl 1 pos 100,200'), null);
});

test('auditEmoteProgramHeaderTokens detects 3-token vs 2-token header mismatches', () => {
  const texts = new Map([
    ['m2view.cnf', '#profile\nch01 ch01.pfl\n'],
    ['ch01.pfl', '#charaname\n00 body.psz\n#motname\n00 face.dif\n'],
    ['face.dif', '#pattern\n%1\ta\t1\n%1\tb\t2\n%2\tc\t1\n%2\td\t2\n'],
  ]);
  const profiles = new EmoteProfiles(texts, { programHeaderTokens: 2 });
  // Specs authored for 3-token header: profile, chara, motion, %1, %2 (5 tokens total)
  const specs = [
    { spec: 'ch01,00,00,a,c', script: 's1.cst' },
    { spec: 'ch01,00,00,b,d', script: 's1.cst' },
    { spec: 'ch01,00,00,a,d', script: 's1.cst' },
    { spec: 'ch01,00,00,b,c', script: 's1.cst' },
  ];
  const mismatch = auditEmoteProgramHeaderTokens(profiles, specs, 2);
  assert.equal(mismatch.tested, 4);
  assert.equal(mismatch.inferred, 3);
  assert.equal(mismatch.mismatch, true);
  assert.equal(mismatch.overflowCount, 4);

  const aligned = auditEmoteProgramHeaderTokens(profiles, specs, 3);
  assert.equal(aligned.inferred, 3);
  assert.equal(aligned.mismatch, false);
  assert.equal(aligned.overflowCount, 0);
});

test('auditPSZDocument compiles valid PSB2 models and flags unsupported texture/layer types', async () => {
  const makeRoot = (texType, layerType) => ({
    id: 'motion',
    spec: 'win',
    version: 3.03,
    label: 'sample',
    screenSize: { width: 64, height: 64, originX: 0, originY: 0 },
    source: {
      tex0: {
        texture: { width: 2, height: 2, type: texType, pixel: { resource: 0 } },
      },
    },
    object: {
      main: {
        motion: {
          idle: {
            type: 0,
            loopTime: -1,
            bounds: { bottom: 0, left: 0, right: 0, top: 0 },
            parameter: [],
            variable: [],
            tag: [],
            priority: [{ time: 0, type: 1, content: [0] }],
            layerIndexMap: { root: 0 },
            lastTime: 10,
            layer: [
              {
                label: 'root',
                type: layerType,
                children: [],
                stencilType: 0,
                frameList: [],
              },
            ],
          },
        },
      },
    },
    metadata: { version: 1 },
  });

  const makePSZ = (root, resource) => {
    const raw = encodeAuthoredPSB(root, [resource], { version: 3 });
    const packed = deflateSync(raw);
    const out = new Uint8Array(16 + packed.length);
    out.set([80, 83, 90, 0]);
    const dv = new DataView(out.buffer);
    dv.setUint32(4, packed.length, true);
    dv.setUint32(8, raw.length, true);
    out.set(packed, 16);
    return out;
  };

  const goodRes = await auditPSZDocument(
    makePSZ(makeRoot('RGBA8', 0), new Uint8Array(16).fill(255)),
    'good.psz',
    { decodeTextures: true },
  );
  assert.equal(goodRes.ok, true);
  assert.equal(goodRes.decodedPixels, true);
  assert.deepEqual(goodRes.textureTypes, ['RGBA8']);

  const badRes = await auditPSZDocument(
    makePSZ(makeRoot('BC7_BAD', 99), new Uint8Array(16)),
    'bad.psz',
    { decodeTextures: false },
  );
  assert.equal(badRes.ok, false);
  assert.ok(badRes.errors.some((e) => /Unsupported texture type BC7_BAD/.test(e)));
  assert.ok(badRes.errors.some((e) => /Unsupported layer type 99/.test(e)));
});

test('readHG3Headers reads blendType/bpp without decompressing pixels and scanGame flags unsupported blendTypes', async () => {
  const hg3Bytes = buildSyntheticHG3({ width: 32, height: 24, bpp: 32, blendType: 2 });
  const fakeHit = {
    size: hg3Bytes.length,
    offset: 0,
    file: { read: async (off, len) => hg3Bytes.subarray(off, off + len) },
  };
  const parsed = await readHG3Headers(fakeHit);
  assert.equal(parsed.frames.length, 1);
  assert.equal(parsed.frames[0].width, 32);
  assert.equal(parsed.frames[0].height, 24);
  assert.equal(parsed.frames[0].bpp, 32);
  assert.equal(parsed.frames[0].blendType, 2);

  const dir = await mkdtemp(join(tmpdir(), 'cs2-hg3-scan-'));
  try {
    const badBlendHg3 = buildSyntheticHG3({ width: 16, height: 16, bpp: 32, blendType: 99 });
    const zipBytes = buildZip([
      {
        name: 'startup.xml',
        data: '<document><APP><title>BlendTest</title></APP><SCREEN><width>800</width><height>600</height></SCREEN></document>',
      },
      { name: 'kcs/main.kcs', data: kcsProgram([[59]]) },
      { name: 'image/badblend.hg3', data: badBlendHg3 },
    ]);
    const zipPath = join(dir, 'blend.zip');
    await writeFile(zipPath, zipBytes);
    const report = await scanGame(zipPath, { profile: '2.6.1.92' });
    assert.ok(report.blockers.some((b) => b.code === 'HG3_UNSUPPORTED_BLEND_TYPES'));
    assert.deepEqual(report.media.blendTypes, [99]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('scanNativeTextEscapesAndCR detects bare CR vertical offsets and unknown native escapes', () => {
  const crRes = scanNativeTextEscapesAndCR('Hello\\r\x1fWorld\\q');
  assert.equal(crRes.hasCrEscape, true);
  assert.equal(crRes.hasVerticalCrOffset, true);
  assert.deepEqual(crRes.unknownNativeEscapes, ['\\q']);

  const rawCr = scanNativeTextEscapesAndCR('Line1\rLine2');
  assert.equal(rawCr.hasRawBareCr, true);

  const clean = scanNativeTextEscapesAndCR('Hello\\n\\c01World\\pc\\\\\\@\\_');
  assert.equal(clean.hasCrEscape, false);
  assert.equal(clean.hasRawBareCr, false);
  assert.deepEqual(clean.unknownNativeEscapes, []);
});

test('inspectPEMainTable, classifyPESlotBody, isStubJSHandler, hasAsciiCString, and checkPEAgainstABI work on synthetic PE32', () => {
  const pe = buildMinimalPE32({ slotCount: 260, realSlots: [5], constZeroSlots: [7] });
  const table = inspectPEMainTable(pe);
  assert.ok(table?.main);
  assert.equal(table.main.count, 260);
  assert.equal(classifyPESlotBody(pe, table, 0), 'noop');
  assert.equal(classifyPESlotBody(pe, table, 5), 'real');
  assert.equal(classifyPESlotBody(pe, table, 7), 'const-zero');

  const wrappedPe = buildMinimalPE32({ wrapperSection: '.vmp0' });
  const wrappedAudit = checkPEAgainstABI(wrappedPe, { fes: {} });
  assert.equal(wrappedAudit.peInspectable, false);
  assert.equal(wrappedAudit.reason, 'wrapped-executable');

  assert.equal(
    isStubJSHandler(() => nativeReply(2)),
    true,
  );
  assert.equal(
    isStubJSHandler(() => nativeReply(1, 0)),
    true,
  );
  assert.equal(
    isStubJSHandler((args) => nativeReply(1, args[0] + 1)),
    false,
  );

  const buf = new TextEncoder().encode('foo\0messagebox8\0bar');
  assert.equal(hasAsciiCString(buf, 'messagebox8'), true);
  assert.equal(hasAsciiCString(buf, 'messagebox'), false);
});

test('classifyArchiveHygiene separates non-root stray saves from root saves', () => {
  const res = classifyArchiveHygiene([
    'savegen.dat',
    'bonus/savegen.dat',
    'extra/omake/clear.sav',
    'omake/save01.dat',
    'data/startup.xml',
  ]);
  assert.deepEqual(res.rootShippedSaves, ['savegen.dat']);
  assert.deepEqual(res.straySubfolderSaves, [
    'bonus/savegen.dat',
    'extra/omake/clear.sav',
    'omake/save01.dat',
  ]);
});

test('scanGame detects pending FES commands, malformed expressions, TYPE 1 alpha-mask buttons, and stray subfolder saves', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cs2-fes-scan-'));
  try {
    const fesText = [
      '#DEFINE',
      'BUTTON btn0',
      '#OBJECT TYPE VRAM',
      'btn0 1 1948,(970+1',
      '#START',
      'debug /55',
      'dbgtime 1',
      '\\1 = (2 + 3',
    ].join('\n');
    const zipBytes = buildZip([
      {
        name: 'startup.xml',
        data: '<document><APP><title>FesAuditTest</title></APP><SCREEN><width>800</width><height>600</height></SCREEN></document>',
      },
      { name: 'kcs/main.kcs', data: kcsProgram([[59]]) },
      { name: 'fes/test.fes', data: fesText },
      { name: 'bonus/savegen.dat', data: new Uint8Array(8) },
    ]);
    const zipPath = join(dir, 'fes.zip');
    await writeFile(zipPath, zipBytes);
    const report = await scanGame(zipPath, { profile: '2.6.1.80' });

    assert.ok(report.blockers.some((b) => b.code === 'FES_PENDING_OR_UNHANDLED_COMMANDS'));
    assert.ok(report.blockers.some((b) => b.code === 'FES_EXPRESSION_ERRORS'));
    assert.equal(report.fes.expressionErrors.length, 2);
    assert.equal(report.fes.alphaMaskButtons.count, 1);
    assert.ok(report.warnings.some((w) => w.code === 'ARCHIVE_STRAY_SUBFOLDER_SAVES'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('extractRwipeMaskFromCst, extractWipeMaskFromFes and extractParticleAuditFromCst flag missing masks, textures, banks and corrupt efk', async () => {
  assert.equal(extractRwipeMaskFromCst('rwipe wipe01 30'), 'wipe01');
  assert.equal(extractRwipeMaskFromCst('rwipe $str1 30'), null);
  assert.equal(extractWipeMaskFromFes('rwipe 30 wipe01 0 50000', false), 'wipe01');
  assert.equal(extractWipeMaskFromFes('rwipe 30 $str1', false), null);
  assert.equal(extractWipeMaskFromFes('plane wipe 20 area_mask', true), 'area_mask');
  assert.equal(extractWipeMaskFromFes('plane wipe 20 %var', true), null);
  assert.deepEqual(extractParticleAuditFromCst('particle3 9 snow flake 20 10000 0'), {
    verb: 'particle3',
    bank: 9,
    invalidBank: true,
    program: 'snow',
    texture: 'flake',
  });
  assert.deepEqual(extractParticleAuditFromCst('particle3 0 stop'), {
    verb: 'particle3',
    bank: 0,
    invalidBank: false,
    program: null,
    texture: null,
  });

  const dir = await mkdtemp(join(tmpdir(), 'cs2-cst-efk-scan-'));
  try {
    const { catScene } = await import('./helpers.mjs');
    const cst = catScene([
      [0x30, 'rwipe missing_mask 30'],
      [0x30, 'particle3 9 snow missing_tex 10 10000 0'],
    ]);
    const zipBytes = buildZip([
      {
        name: 'startup.xml',
        data: '<document><APP><title>AuditTest</title></APP><SCREEN><width>800</width><height>600</height></SCREEN></document>',
      },
      { name: 'kcs/main.kcs', data: kcsProgram([[59]]) },
      {
        name: 'fes/test.fes',
        data: '#DEFINE\nPLANE p\n#START\nrwipe 30 fes_missing_mask\np wipe 20 fes_missing_area\n',
      },
      { name: 'scene/s01.cst', data: cst },
      { name: 'efk/broken.efk', data: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]) },
    ]);
    const zipPath = join(dir, 'audit.zip');
    await writeFile(zipPath, zipBytes);
    const report = await scanGame(zipPath, { profile: '2.6.1.76' });
    assert.ok(report.warnings.some((w) => w.code === 'CST_RWIPE_MISSING_MASK'));
    assert.ok(report.warnings.some((w) => w.code === 'FES_WIPE_MISSING_MASK'));
    assert.ok(report.fes.wipeMissingMasks.some((m) => m.name === 'rwipe:fes_missing_mask'));
    assert.ok(report.fes.wipeMissingMasks.some((m) => m.name === 'wipe:fes_missing_area'));
    assert.ok(report.warnings.some((w) => w.code === 'CST_PARTICLE_INVALID_BANK'));
    assert.ok(report.warnings.some((w) => w.code === 'CST_PARTICLE_MISSING_TEXTURE'));
    assert.ok(report.warnings.some((w) => w.code === 'EFK_INVALID_EFFECT'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
