// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { FESPlayer } from '../src/fes/player.mjs';
import { FES_OBJECT_DEFINITION_ORDER } from '../src/fes/types.mjs';
import { memoryGame } from './helpers.mjs';

test('a fresh standalone FES player retains static and dynamic groups which allocate no objects', async () => {
  const game = memoryGame({
      'screen.fes': new TextEncoder().encode(
        '#DEFINE\nNUMIMG numbers[3]\nNUMIMG empty[0]\n#START\nnext WAIT\n#WAIT\n',
      ),
    }),
    make = () => {
      const player = new FESPlayer(game, {});
      player.nativeObjectAllocates = (type) => type !== 'NUMIMG';
      return player;
    },
    first = make();
  await first.start('screen');
  first.root.createObjects(FES_OBJECT_DEFINITION_ORDER.indexOf('NUMIMG'), 'later', 5);
  assert.deepEqual(Object.entries(first.root.declaredGroups), [
    ['numbers', 3],
    ['empty', 0],
    ['later', 5],
  ]);
  assert.equal(first.root.objects.length, 0);
  const fresh = make();
  await fresh.restore(structuredClone(first.snapshot()));
  assert.deepEqual(
    Object.entries(fresh.root.declaredGroups),
    Object.entries(first.root.declaredGroups),
  );
  assert.equal(fresh.root.objects.length, 0);
  for (const invalid of [null, [], { numbers: -1 }, { numbers: NaN }]) {
    const state = structuredClone(first.snapshot());
    state.root.declaredGroups = invalid;
    await assert.rejects(make().restore(state), /Invalid FES declared-group snapshot/);
  }
});
