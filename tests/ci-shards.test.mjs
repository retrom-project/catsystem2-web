// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { selectNativeTests } from '../scripts/test-native.mjs';

const groups = {
  js: ['tests/z.test.mjs', 'tests/a.test.mjs', 'tests/b.test.mjs'],
  oracle: ['tests/d.test.mjs', 'tests/c.test.mjs'],
  differential: ['tests/f.test.mjs', 'tests/e.test.mjs'],
};

test('four shards are disjoint and cover every group exactly once', () => {
  const before = structuredClone(groups);
  const shards = [1, 2, 3, 4].map((index) => selectNativeTests(groups, 'all', `${index}/4`));
  const selected = shards.flat();
  assert.equal(new Set(selected).size, selected.length);
  assert.deepEqual(selected.toSorted(), Object.values(groups).flat().toSorted());
  assert.deepEqual(groups, before);
  assert.ok(
    Math.max(...shards.map((files) => files.length)) -
      Math.min(...shards.map((files) => files.length)) <=
      1,
  );
});

test('selection is stable and also supports an individual group', () => {
  const reordered = Object.fromEntries(Object.entries(groups).reverse());
  assert.deepEqual(
    selectNativeTests(groups, 'all', '2/4'),
    selectNativeTests(reordered, 'all', '2/4'),
  );
  assert.deepEqual(selectNativeTests(groups, 'js', '2/2'), ['tests/b.test.mjs']);
  assert.deepEqual(selectNativeTests(groups), Object.values(groups).flat().toSorted());
});

test('invalid shard coordinates fail instead of silently dropping files', () => {
  for (const shard of [
    '',
    '0/4',
    '5/4',
    '1/0',
    '-1/4',
    '1',
    '1/2/3',
    '1/1.5',
    '1/9007199254740992',
  ])
    assert.throws(() => selectNativeTests(groups, 'all', shard), /shard|Shard/);
});
