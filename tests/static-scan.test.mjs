// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { openZipArchive, nodeGame } from '../scripts/node-files.mjs';
import { scanKCSBytecode, scanGame } from '../scripts/static-scan.mjs';
import { readKCS } from '../src/kcs.mjs';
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
