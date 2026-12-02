// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { NativeEngineProcess } from '../oracle/engine-process.mjs';
import { extractRuntimeNativeAnchors } from '../src/native/profile.mjs';
import { floatBits } from '../src/kcs.mjs';

test(
  'another original native build confirms reset-all scales, retained speeds and distinct model fields',
  { skip: !process.env.CATSYSTEM2_ENGINE_EXE },
  async () => {
    const bytes = new Uint8Array(await readFile(process.env.CATSYSTEM2_ENGINE_EXE)),
      engine = await NativeEngineProcess.open({ profile: 'nekopara-vol3-engine-2.6.1.76', bytes });
    try {
      // This is a positive semantic/implementation comparison, not permission to
      // reuse the older physical-layout recognizer on this different SDK layout.
      assert.equal(extractRuntimeNativeAnchors(bytes).midEmote.driver, false);
      const p = engine.process,
        owner = p.allocate(1024, true),
        trees = [p.allocate(256, true), p.allocate(256, true)],
        nodes = [p.allocate(256, true), p.allocate(256, true)];
      for (let i = 0; i < 2; i++) {
        for (let word = 0; word < 3; word++) {
          p.store(trees[i] + word * 4, nodes[i]);
          p.store(nodes[i] + word * 4, trees[i]);
        }
        p.write(trees[i] + 13, Uint8Array.of(1));
      }
      p.store(owner + 4, trees[0]);
      p.store(owner + 20, trees[1]);
      await engine.call(0x56d980, [floatBits(3)], owner);
      await engine.call(0x56dd10, [floatBits(2)], owner);
      for (const [node, speed, scale] of [
        [nodes[0], 92, 96],
        [nodes[1], 40, 44],
      ]) {
        assert.equal(p.load(node + speed), floatBits(3));
        assert.equal(p.load(node + scale), floatBits(2));
      }
      p.store(owner + 28, 0);
      await engine.call(0x56da50, [], owner);
      for (const [node, speed, scale] of [
        [nodes[0], 92, 96],
        [nodes[1], 40, 44],
      ]) {
        assert.equal(p.load(node + speed), floatBits(3));
        assert.equal(p.load(node + scale), floatBits(1));
      }
      assert.equal(p.load(owner + 28), 1, 'scale reset dirties the variable owner');
      // The later native model stores these fields twelve bytes after the mid
      // layout. Identical public semantics cannot substitute for layout evidence.
      await engine.call(0x5745d0, [0x12345678], owner);
      await engine.call(0x5743c0, [7], owner);
      assert.equal(p.load(owner + 308), 0x12345678);
      assert.equal(p.load(owner + 160), 7);
      assert.equal(p.load(owner + 156), 1);
      assert.equal(p.load(owner + 296), 0);
      assert.equal(p.load(owner + 148), 0);

      const lipOwner = p.allocate(256, true),
        lipTree = p.allocate(32, true);
      for (let i = 0; i < 3; i++) p.store(lipTree + i * 4, lipTree);
      p.write(lipTree + 13, Uint8Array.of(1));
      p.store(lipOwner + 12, lipTree);
      p.store(lipOwner + 32, 700);
      p.store(lipOwner + 36, 700);
      await engine.call(0x584cd0, [], lipOwner);
      assert.equal(p.load(lipOwner + 32), 0, 'native lip disable resets the cached previous level');
      assert.equal(p.load(lipOwner + 36), 0, 'native lip disable also resets the current level');

      const definition = p.allocate(64, true),
        outer = p.allocate(64, true),
        group = p.allocate(64, true),
        inner = p.allocate(128, true),
        item = p.allocate(128, true),
        output = p.allocate(12, true);
      for (const [sentinel, node] of [
        [outer, group],
        [inner, item],
      ]) {
        for (let word = 0; word < 3; word++) {
          p.store(sentinel + word * 4, node);
          p.store(node + word * 4, sentinel);
        }
        p.write(sentinel + 13, Uint8Array.of(1));
      }
      p.store(definition + 36, outer);
      p.store(group + 48, inner);
      p.write(item + 16, new TextEncoder().encode('chosen\0'));
      p.store(item + 32, 6);
      p.store(item + 36, 15);
      for (const [selected, count, expected] of [
        [1, 1, 'chosen'],
        [0, 1, 'chosen'],
        [0, 0, '$'],
      ]) {
        p.store(item + 88, selected);
        p.store(group + 52, count);
        if (!count) for (let word = 0; word < 3; word++) p.store(inner + word * 4, inner);
        await engine.call(0x587400, [output], definition);
        const begin = p.load(output);
        assert.equal((p.load(output + 4) - begin) / 24, 1);
        assert.equal(p.string(p.load(begin + 20) < 16 ? begin : p.load(begin)), expected);
      }
    } finally {
      await engine.close();
    }
  },
);
