// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readPE } from '../scripts/native-audit.mjs';
import {
  extractRuntimeNativeAnchors,
  nativeTextToSpeechForExecutable,
} from '../src/native/profile.mjs';
import { deriveRuntimeNativeABI } from '../src/native/abi/index.mjs';

const file = process.env.CATSYSTEM2_TTS_EXECUTABLE,
  source = file ? await readFile(file) : null,
  profile = 'witchgarden-engine-2.6.1.92',
  unknown = '17'.repeat(32);
if (source)
  assert.equal(
    createHash('sha256').update(source).digest('hex'),
    '69a06b969d65ae2a52e9ca86da2044d441cb9b7e3d394fcf58ca60f21b76e1f1',
  );
const proof = (bytes) => extractRuntimeNativeAnchors(bytes)?.textToSpeech === true;

test(
  'connected text producers, actual sound dispatch, constructed stream and PCM read survive withheld identity/version',
  { skip: !source },
  () => {
    const anchors = extractRuntimeNativeAnchors(source);
    assert.equal(anchors.textToSpeech, true);
    const abi = deriveRuntimeNativeABI({
      engineVersion: '2.6.9.177',
      executableSha256: unknown,
      anchors,
    });
    assert.equal(abi.sound.textToSpeech, true);
    assert.equal(
      nativeTextToSpeechForExecutable(abi.profile, { bytes: source, sha256: unknown }),
      true,
    );
    assert.equal(
      deriveRuntimeNativeABI({
        engineVersion: '2.6.9.178',
        executableSha256: '18'.repeat(32),
        anchors: { ...anchors, textToSpeech: false },
      }).sound.textToSpeech,
      undefined,
    );
  },
);

for (const [label, va, expected, replacement] of [
  ['producer message', 0x5837d5, null, null],
  ['type selector record', 0x52dad4, 8, 4],
  ['speed configuration field', 0x512113, 0xa8, 0xac],
  ['stream PCM virtual method', 0x511dd7, null, null],
  ['UTF-8 source conversion', 0x5e9c4c, null, null],
])
  test('missing ' + label + ' evidence retains the previous dispatch', { skip: !source }, () => {
    const bytes = Buffer.from(source),
      pe = readPE(bytes);
    if (expected !== null) {
      assert.equal(bytes[pe.offset(va)], expected);
      bytes[pe.offset(va)] = replacement;
    } else {
      // Find the meaningful instruction inside its inspected native function,
      // rather than corrupting unrelated bytes or an arbitrary function prologue.
      const [start, end, needle, byte] =
          label === 'producer message'
            ? [0x583710, 0x58381b, '68e2000000', 1]
            : label === 'stream PCM virtual method'
              ? [0x511d20, 0x511e5b, 'ff5248', 2]
              : [0x5e9c20, 0x5e9d03, '68e9fd0000', 1],
        at = bytes.indexOf(Buffer.from(needle, 'hex'), pe.offset(start));
      assert.ok(at >= pe.offset(start) && at < pe.offset(end));
      bytes[at + byte] ^= 1;
    }
    assert.equal(proof(bytes), false);
    assert.equal(nativeTextToSpeechForExecutable(profile, { bytes, sha256: unknown }), false);
  });

test(
  'actual branch and constructed vtable targets cannot be replaced by unrelated compatible-address code',
  { skip: !source },
  () => {
    const pe = readPE(source);
    for (const [va, target] of [
      [0x52dcbc + 47 * 4, 0x52b2a4],
      [0x511c50, 0x8d4f64],
    ]) {
      const bytes = Buffer.from(source);
      bytes.writeUInt32LE(target, pe.offset(va));
      assert.equal(proof(bytes), false);
    }
  },
);

test(
  'relocation changes image addresses without changing the connected text-stream contract',
  { skip: !source },
  () => {
    const pe = readPE(source),
      bytes = Buffer.from(source),
      delta = 0x100000,
      valid = (value) =>
        pe.sections.some(
          (section) => value >= section.va && value < section.va + section.virtualSize,
        ),
      words = new Set();
    // The immutable image strips .reloc. Rebase real absolute instruction
    // operands and data pointers offline, leaving relative branches and RVAs.
    const assembly = [
      [0x50b380, 0x512300],
      [0x52b210, 0x52de00],
      [0x5829b0, 0x583920],
      [0x5e9c20, 0x5e9d03],
      [0x6e6680, 0x6e672a],
    ]
      .map(([start, end]) =>
        execFileSync(
          'objdump',
          ['-d', '-w', '-M', 'intel', '--start-address=' + start, '--stop-address=' + end, file],
          { encoding: 'utf8', maxBuffer: 8_000_000 },
        ),
      )
      .join('\n');
    for (const line of assembly.split('\n')) {
      const parts = line.split('\t');
      if (parts.length < 3 || !/^\s*[0-9a-f]+:$/.test(parts[0])) continue;
      const address = parseInt(parts[0], 16),
        body = Buffer.from(
          parts[1]
            .trim()
            .split(/ +/)
            .map((value) => parseInt(value, 16)),
        );
      if (
        body[0] === 232 ||
        body[0] === 233 ||
        (body[0] === 15 && body[1] >= 128 && body[1] <= 143)
      )
        continue;
      for (const literal of parts[2].matchAll(/0x[0-9a-f]+/g)) {
        const value = Number(literal[0]);
        if (!valid(value)) continue;
        for (let i = 0; i + 4 <= body.length; i++)
          if (body.readUInt32LE(i) === value) {
            words.add(pe.offset(address) + i);
            if (parts[2].startsWith('jmp'))
              for (
                let at = pe.offset(value);
                at + 4 <= source.length && pe.executable(source.readUInt32LE(at));
                at += 4
              )
                words.add(at);
          }
      }
    }
    for (const section of pe.sections.filter(
      (section) => !section.executable && ['.data', '.rdata'].includes(section.name),
    ))
      for (let at = section.rawOffset; at + 4 <= section.rawOffset + section.rawSize; at += 4)
        if (
          valid(source.readUInt32LE(at)) &&
          !(
            source[at + 3] === 0 &&
            [...source.subarray(at - 1, at + 3)].every((byte) => byte >= 32 && byte <= 126)
          )
        )
          words.add(at);
    const optional = source.readUInt32LE(60) + 24,
      imports = pe.offset(pe.imageBase + source.readUInt32LE(optional + 104));
    for (let at = imports; source.readUInt32LE(at + 12); at += 20) {
      for (const offset of [0, 12, 16]) words.delete(at + offset);
      for (const offset of [0, 16]) {
        const thunk = pe.offset(pe.imageBase + source.readUInt32LE(at + offset));
        for (let word = thunk; source.readUInt32LE(word); word += 4) words.delete(word);
      }
    }
    for (const at of words) bytes.writeUInt32LE(source.readUInt32LE(at) + delta, at);
    bytes.writeUInt32LE(pe.imageBase + delta, source.readUInt32LE(60) + 52);
    assert.ok(words.size > 1000);
    assert.equal(proof(bytes), true);
  },
);

test(
  'matching consumer bytes after return do not qualify a changed actual vtable method',
  { skip: !source },
  () => {
    const pe = readPE(source),
      bytes = Buffer.from(source),
      start = pe.offset(0x511d20),
      end = pe.offset(0x511e5b);
    bytes.set(source.subarray(start, end), start + 3000);
    const call = bytes.indexOf(Buffer.from('ff5248', 'hex'), start);
    assert.ok(call >= start && call < end);
    bytes[call + 2] = 64;
    assert.equal(proof(bytes), false);
  },
);
