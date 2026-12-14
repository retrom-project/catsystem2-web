// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { EmoteDocument } from '../src/emote/document.mjs';
import { EmoteProfiles } from '../src/emote/profiles.mjs';
import { M2Model } from '../src/emote/m2-model.mjs';
import { M2Render } from '../src/emote/m2-render.mjs';
import { M2Variables } from '../src/emote/m2-variables.mjs';
import { NATIVE_M2_IDS, emoteNative } from '../src/native/emote-commands.mjs';
import { emoteM2Cases } from './fixtures/emote-m2-sequences.mjs';

const golden = JSON.parse(
  await readFile(new URL('./fixtures/emote-m2-golden.json', import.meta.url)),
);
const inputs = emoteM2Cases().filter((input) => !input.replacement);
async function modelFor(input) {
  const profiles = new EmoteProfiles(
      new Map(
        Object.entries(input.files)
          .filter(([name]) => !name.endsWith('.psb'))
          .map(([name, bytes]) => [name, new TextDecoder().decode(bytes)]),
      ),
    ),
    document = await EmoteDocument.open(input.files['authored.psb']);
  const model = new M2Model(document, { profiles, program: input.programs[0] });
  if (input.audio?.bytes)
    model.external.lip.install(new Uint8Array(input.audio.bytes), input.audio.kind);
  return model;
}
function request(input, model, index) {
  if (index === input.initialFrames) {
    model.setProgram(input.programs[1]);
    if (input.audio?.bytes)
      model.external.lip.install(new Uint8Array(input.audio.bytes), input.audio.kind);
  }
  if (input.audio) {
    model.external.soundFrame = index;
    if (!input.audio.bytes)
      model.external.lip.feedLevels(input.audio.levels?.[index] ?? Array(80).fill(100));
    if (index >= (input.audio.end ?? 1000)) model.external.lip.stop();
  }
  for (const operation of input.operations.filter((entry) => entry.index === index)) {
    if (operation.message === 535) {
      // The reviewed PSB path does not use the image-fallback color mode.
      continue;
    }
    if (operation.message === 545) {
      model.requestFade(operation.l);
      continue;
    }
    if (operation.message === 546) continue; // Next-load effect policy has no PSB controller of its own.
    if (operation.message === 51) model.position = operation.floats.slice();
    else if (operation.message === 543) model.external.spline.start(operation.text);
    else if (operation.message === 527) model.finish();
    else if (operation.message === 526) {
      model.variables.setPlaying(operation.l);
      model.bodyVariables.setPlaying(operation.l);
    } else if (operation.message === 552) model.external.actions.finish();
    else if (operation.message === 551) model.external.actions.start(operation.text);
    else assert.fail('Unhandled authored operation ' + operation.message);
  }
}

for (const input of inputs)
  test(`M2 ${input.name}: complete model frames match every oracle vertex word`, async () => {
    const expected = golden.cases.find((entry) => entry.name === input.name),
      model = await modelFor(input);
    assert.deepEqual(
      Object.entries(input.files).map(([name, bytes]) => [
        name,
        createHash('sha256').update(bytes).digest('hex'),
      ]),
      expected.inputs,
    );
    let draws;
    for (const [i, row] of expected.rows.entries()) {
      request(input, model, i);
      const commands = model.update(row.frame).commands;
      if (row.draws.length) draws = row.draws;
      assert.equal(commands.length, draws.length);
      commands.forEach((command, index) => {
        for (const key of ['type', 'count', 'stride', 'fvf'])
          assert.equal(command[key], draws[index][key]);
        assert.equal(
          Buffer.from(command.bytes).toString('hex'),
          draws[index].bytes,
          `${input.name} frame${row.frame} command${index}`,
        );
      });
    }
  });

test('fresh M2 models resume DIF, pending automatic writes, springs and shared RNG state', async () => {
  for (const input of inputs)
    for (const offset of input.name === 'action-finish-transitions' ? [3, 5] : [3]) {
      const first = await modelFor(input),
        second = await modelFor(input),
        rows = golden.cases.find((entry) => entry.name === input.name).rows,
        halfway = input.initialFrames + offset;
      for (let i = 0; i < halfway; i++) {
        request(input, first, i);
        first.update(rows[i].frame);
      }
      const saved = first.snapshot(),
        frozen = structuredClone(saved);
      second.restore(saved);
      for (let i = halfway; i < rows.length; i++) {
        request(input, first, i);
        request(input, second, i);
        first.update(rows[i].frame);
        second.update(rows[i].frame);
        assert.deepEqual(second.snapshot(), first.snapshot(), input.name + '/' + i);
        assert.deepEqual(
          second.geometry.commands.map((command) => command.bytes),
          first.geometry.commands.map((command) => command.bytes),
        );
      }
      assert.deepEqual(saved, frozen);
    }
});

test('M2Variables applies fade DIF curve immediately with zero duration and easing', () => {
  const calls = [],
    variables = new M2Variables({
      setVariable(name, value, duration = 0, mode = 0) {
        calls.push({ name, value, duration, mode });
      },
      controls: { transition: [] },
    });
  const definition = {
    defaults: {},
    patterns: {
      0: {
        a: { isDefault: true, assignments: { eye: 1 } },
        b: { isDefault: false, assignments: { eye: 2 } },
      },
    },
    chains: {
      0: { curve: 'fade', frames: 12, pairs: {} },
    },
  };
  variables.apply(definition, { 0: 'b' }, { animate: true });
  assert.deepEqual(calls, [{ name: 'eye', value: 2, duration: 0, mode: 0 }]);
  assert.equal(variables.activeTransitions.size, 0);
});

test('main native 1080 forwards timeline label via emote message 555 and returns 0', async () => {
  assert.ok(NATIVE_M2_IDS.includes(1080));
  const sent = [],
    mem = new Uint8Array(256);
  mem.set(new TextEncoder().encode('loop_01\0'), 32);
  const machine = {
      region: (at, len) => mem.subarray(at, at + len),
    },
    owner = {
      world: {
        runtime: {
          services: {
            formatBytes: (at) => {
              let end = at;
              while (mem[end]) end++;
              return mem.subarray(at, end);
            },
          },
        },
        sendNativeEngine: async (target, sender, message, w, l, opts) => {
          sent.push({
            target,
            sender,
            message,
            w,
            text: opts.payload.string(l),
          });
          return 0;
        },
      },
    };
  const reply = await emoteNative(owner, 1080, [77, 32], machine, { id: 9 });
  assert.deepEqual(reply, { control: 1, value: 0 });
  assert.deepEqual(sent, [{ target: 77, sender: 9, message: 555, w: 0, text: 'loop_01' }]);
});

test('M2Render applies non-neutral RGB tone modulation and preserves alpha on composite quad vertices', () => {
  const draws = [];
  const stage = {
    createSurface: () => 'surf-1',
    releaseSurface: () => {},
    drawEmoteSurface: () => 'tex-1',
    gpu: {
      target: 'primary',
      primaryTarget: 'primary',
      frameOpaqueTarget: true,
      drawGeometry(quad, texture, opts) {
        draws.push({
          texture,
          opts,
          colors: quad.flatMap((tri) => tri.vertices.map((v) => v.color)),
        });
      },
    },
  };
  const render = new M2Render(stage, 320, 240);
  render.draw([], { color: 0x80c86432, tone: [50, 100, 150] });
  // R: floor(floor(50*255/100) * 0xc8 / 255) = floor(127 * 200 / 255) = 99 (0x63)
  // G: floor(floor(100*255/100) * 0x64 / 255) = 100 (0x64)
  // B: min(255, floor(floor(150*255/100) * 0x32 / 255)) = floor(382 * 50 / 255) = 74 (0x4a)
  // A: preserved 0x80
  assert.equal(draws.length, 1);
  assert.deepEqual(draws[0].colors, Array(6).fill(0x8063644a));

  // Verify upper clamp at 255 when tone > 100 on a bright channel.
  render.draw([], { color: 0xffffffff, tone: [200, 0, 100] });
  assert.deepEqual(draws[1].colors, Array(6).fill(0xffff00ff));
  render.close();
});
