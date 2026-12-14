// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { fesByteView } from '../src/fes/tokens.mjs';
import { parseProgram } from '../src/fes/program.mjs';
import { FESInstance } from '../src/fes/instance.mjs';
import { FESPlayer } from '../src/fes/player.mjs';

test('bare DEFINE counts use raw integer expressions without property units', () => {
  const program = parseProgram('#DEFINE\nCIMAGE n[3/2]\n#START\nbreak\n'),
    instance = new FESInstance('integer-count', program, new FESPlayer(null, null));
  assert.equal(fesByteView(program.definitions[1]), 'CIMAGE n[3/2]');
  assert.equal(instance.declaredGroups.n, 1);
  assert.equal(instance.objects.length, 1);
  assert.equal(instance.objects[0].key, 'n[0]');
  // Native kcInterpriter evaluates `2%` as trailing binary `%` with NULL left
  // child -> 0, proving #DEFINE does not strip `%` as a unit suffix (which would be 2).
  const trailing = new FESInstance(
    'unsupported-unit',
    parseProgram('#DEFINE\nCIMAGE n[2%]\n#START\nbreak\n'),
    new FESPlayer(null, null),
  );
  assert.equal(
    trailing.declaredGroups.n,
    0,
    'count text must not use the property getter percentage-suffix convenience',
  );
  assert.equal(trailing.objects.length, 0);
});
