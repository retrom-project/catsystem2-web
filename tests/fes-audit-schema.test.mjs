// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { registry, validateRegistry } from '../scripts/fes-audit.mjs';

test('fes-audit validateRegistry accepts the reviewed contracts including subclauses', async () => {
  await assert.doesNotReject(() => validateRegistry(registry));
  const withSubclauses = registry.contracts.filter((c) => Array.isArray(c.subclauses));
  assert.ok(withSubclauses.length >= 25, 'expected structured subclauses on partial contracts');
});

test('fes-audit validateRegistry rejects malformed subclauses fail-fast', async () => {
  const baseRow = {
    id: 'test.contract',
    domain: 'fes-object',
    names: ['TEST'],
    status: 'partial',
    source: 'https://cs2.suki.jp/manual/fes/code/object.html',
    implementation: 'src/fes/instance.mjs',
    evidence: ['tests/fes-contracts.test.mjs'],
    note: 'Test contract.',
  };

  await assert.rejects(
    () => validateRegistry({ contracts: [{ ...baseRow, subclauses: [] }] }),
    /Invalid subclauses/,
  );
  await assert.rejects(
    () =>
      validateRegistry({
        contracts: [
          {
            ...baseRow,
            subclauses: [
              {
                id: 'dup',
                summary: 'first',
                status: 'partial',
              },
              {
                id: 'dup',
                summary: 'second',
                status: 'partial',
              },
            ],
          },
        ],
      }),
    /Duplicate subclause/,
  );
  await assert.rejects(
    () =>
      validateRegistry({
        contracts: [
          {
            ...baseRow,
            subclauses: [{ id: 'no-ev', summary: 'missing proof', status: 'implemented' }],
          },
        ],
      }),
    /Implemented subclause without evidence/,
  );
  await assert.rejects(
    () =>
      validateRegistry({
        contracts: [
          {
            ...baseRow,
            subclauses: [
              {
                id: 'bad-status',
                summary: 'unknown status',
                status: 'bogus',
              },
            ],
          },
        ],
      }),
    /Incomplete subclause/,
  );
  await assert.rejects(
    () =>
      validateRegistry({
        contracts: [
          {
            ...baseRow,
            subclauses: [
              {
                id: 'missing-with-ev',
                summary: 'contradictory',
                status: 'missing',
                evidence: ['tests/fes-contracts.test.mjs'],
              },
            ],
          },
        ],
      }),
    /Contradictory missing subclause/,
  );
});
