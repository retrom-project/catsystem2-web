// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { FESInstance } from '../src/fes/instance.mjs';
import { FESPlayer } from '../src/fes/player.mjs';
import { parseProgram } from '../src/fes/program.mjs';

const bytes = (text) => new TextEncoder().encode(text);
function instance() {
  return new FESInstance(
    'scan',
    parseProgram('#START\nwait 1\n'),
    new FESPlayer(null, null, { fesMacroLiterals: () => ({ string: 'raw', character: 'raw' }) }),
  );
}

test('read-only FES skipping preserves nesting, inline conditions and exact byte terminators', () => {
  const fes = instance(),
    lines = ['ordinary', 'if (1)', 'nested', 'endif', 'else', 'tail', 'endif', 'after'].map(bytes),
    saved = lines.map((line) => line.slice());
  assert.equal(fes.skip(lines, 0, true), 5);
  assert.equal(fes.skip(lines, 0, false), 7);
  assert.deepEqual(lines, saved);
  assert.equal(fes.skip(['if(1) ordinary', 'endif', 'after'].map(bytes), 0, true), 2);
  assert.equal(fes.skip([bytes('endif\0ignored'), bytes('else')], 0, true), 1);
  assert.equal(fes.skip([Uint8Array.of(0x81, 0x65), bytes('else')], 0, true), 2);
  assert.equal(fes.skip(['ENDIF', 'endif ', 'else'].map(bytes), 0, true), 3);
  assert.throws(() => fes.skip([bytes('if (')], 0, true), /Unclosed condition/);
});

test('FES skip observes macro Map and value mutations on every scan', () => {
  const fes = instance(),
    lines = ['END', 'else', 'endif'].map(bytes),
    value = bytes('endif');
  fes.macros.set('END', value);
  assert.equal(fes.skip(lines, 0, true), 1);
  value.set(bytes('other'));
  assert.equal(fes.skip(lines, 0, true), 2);
  fes.macros.set('END', bytes('if (1)'));
  assert.equal(fes.skip(lines, 0, true), 3);
  fes.macros.set('END', bytes('NEXT'));
  fes.macros.set('NEXT', bytes('endif'));
  assert.equal(fes.skip(lines, 0, true), 2, 'replacement is not expanded recursively');
  fes.macros.clear();
  assert.equal(fes.skip(lines, 0, true), 2);
});

test('FES skip reads changed source bytes while ordinary macro emission still owns its copy', () => {
  const fes = instance(),
    head = bytes('endif'),
    lines = [head, bytes('else')];
  assert.equal(fes.skip(lines, 0, true), 1);
  head[0] = 65;
  assert.equal(fes.skip(lines, 0, true), 2);
  const emitted = fes.expandMacros(head);
  emitted[0] = 66;
  assert.equal(head[0], 65);
});
