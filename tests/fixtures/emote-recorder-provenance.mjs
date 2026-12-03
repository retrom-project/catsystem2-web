// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Frozen controller/geometry generators only moved the original host import.
// Preserve their old provenance while checking exactly that source-only move.
export async function compareEmoteRecording(current, frozen, generator, harness = false) {
  const source = await readFile(new URL('../../scripts/' + generator, import.meta.url), 'utf8');
  assert.equal(current.generatorSHA256, hash(source), 'current generator provenance');
  assert.equal(
    hash(source.replace("'../oracle/m2-device-original.mjs'", "'../src/emote/native-device.mjs'")),
    frozen.generatorSHA256,
    'frozen generator differs only by its reviewed oracle import relocation',
  );
  const actual = { ...current },
    expected = { ...frozen };
  delete actual.generatorSHA256;
  delete expected.generatorSHA256;
  if (harness) {
    const frames = await readFile(
      new URL('../../oracle/plugin-frames.mjs', import.meta.url),
      'utf8',
    );
    assert.equal(current.harnessSHA256, hash(frames), 'current harness provenance');
    assert.equal(
      frozen.harnessSHA256,
      '9d2f710c46aa569a52aac94f68747cfa689104fc52b01bafd51a8fdfdb6b0b33',
    );
    // capturePPIFrame was extracted after recordEmoteFrames. The entire shared
    // prefix through the E-mote recorder remains exactly the frozen source.
    assert.equal(
      hash(frames.split('\nexport function capturePPIFrame')[0]),
      '38c44df8aa35894195f03698b102efa4cff77f69325810cbb1d3e0996ed6f29e',
    );
    delete actual.harnessSHA256;
    delete expected.harnessSHA256;
  }
  assert.deepEqual(actual, expected);
}
