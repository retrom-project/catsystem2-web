// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { FESPlayer } from '../src/fes/player.mjs';
import { memoryGame } from './helpers.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { fesByteView } from '../src/fes/tokens.mjs';

async function player(source) {
  const game = memoryGame({ 'screen.fes': encodeCP932(source) }),
    value = new FESPlayer(game, {});
  await value.start('screen');
  return value;
}

test('FES assignment decodes narrow expression text without rewriting its owned source bytes', async () => {
  const source = '$897 =　$897 + 1',
    p = await player('#START\n' + source + '\nnext WAIT\n#WAIT\n');
  p.globals[897] = 9;
  assert.deepEqual(p.root.program.blocks.START[0], encodeCP932(source));
  await p.step();
  assert.equal(p.globals[897], 10);
  assert.equal(p.root.label, 'WAIT');
  assert.deepEqual(p.root.program.blocks.START[0], encodeCP932(source));
});

test('FES condition decodes only its numeric slice and retains inline command byte identities', async () => {
  const source =
      '#START\n$1=3\nif ($1　==　3) $2 =　7\nif ($1　!=　3) $2 =　99\nnext WAIT\n#WAIT\n',
    p = await player(source),
    lines = p.root.program.blocks.START.map((line) => line.slice());
  await p.step();
  assert.equal(p.globals[2], 7);
  assert.equal(p.root.label, 'WAIT');
  assert.deepEqual(p.root.program.blocks.START, lines);
  assert.equal(fesByteView(lines[1]), fesByteView(encodeCP932('if ($1　==　3)')));
});
