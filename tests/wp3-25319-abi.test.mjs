// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeABI } from '../src/native/abi/index.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';
import { UnsupportedKCSNative } from '../src/native/runtime.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import { kcsProgram } from './helpers.mjs';

const PROFILE = 'utatemeguri-engine-2.5.3.19';
const DEAD_3DVIEW_RESERVED = [544, 545, 546, 553, 559, 562, 563, 573, 574];
const LIVE_NETWORK_UNKNOWN = Array.from({ length: 23 }, (_, i) => 169 + i);
const LIVE_3DVIEW_UNKNOWN = [
  543, 547, 548, 550, 551, 552, 554, 555, 556, 560, 561, 578, 579, 580, 581, 642, 643, 644, 652,
  656, 660, 661, 670, 671, 672, 673, 686, 687,
];
const EXPORT_UNKNOWN = [600, 601, 690, 691, 692];
const WIN32_ARCHIVE_UNKNOWN = [457, 682];

test('utatemeguri-engine-2.5.3.19 Option A exact-SHA slot accounting (620 rec / 7 decl / 16 res / 3 cz / 58 unk)', () => {
  const abi = nativeABI(PROFILE);
  const entries = abi.tables.main.entries;
  const counts = Object.fromEntries(
    ['recovered', 'declared', 'reserved', 'constant-zero', 'unknown'].map((status) => [
      status,
      entries.filter((e) => e.status === status).length,
    ]),
  );
  assert.deepEqual(counts, {
    recovered: 620,
    declared: 7,
    reserved: 16,
    'constant-zero': 3,
    unknown: 58,
  });

  for (const id of [208, 588, 688]) assert.equal(entries[id].status, 'recovered', `slot ${id}`);
  for (const id of DEAD_3DVIEW_RESERVED)
    assert.equal(entries[id].status, 'reserved', `dead 3DView slot ${id}`);

  const expectedUnknown = [
    ...LIVE_NETWORK_UNKNOWN,
    ...LIVE_3DVIEW_UNKNOWN,
    ...EXPORT_UNKNOWN,
    ...WIN32_ARCHIVE_UNKNOWN,
  ].sort((a, b) => a - b);
  assert.deepEqual(
    entries.filter((e) => e.status === 'unknown').map((e) => e.id),
    expectedUnknown,
    'exact 58 honest fail-closed unknown slots (23 Network + 28 live 3DView + 5 export + 2 Win32/archive)',
  );

  assert.equal(abi.messages.taskDumpWrapper, 33);
  assert.equal(mapABIMessage(PROFILE, 'sound', 'canonical', 186), 202);
  assert.equal(mapABIMessage(PROFILE, 'sound', 'raw', 202), 186);
});

test('utatemeguri-engine-2.5.3.19 executes recovered 208/688/588, reserved dead 3DView no-ops, and rejects live Network/3DView', async () => {
  const world = await dataWorld(PROFILE, {
    'case.kcs': kcsProgram(
      [
        [37, 256],
        [43, 208, 4],
        [38, 64],
        [37, 0],
        [37, 1],
        [37, 0],
        [43, 688, 12],
        [38, 68],
        // Execute all 9 exact-SHA proved dead kcTask3DView void wrappers (control 2 no-op).
        ...DEAD_3DVIEW_RESERVED.flatMap((id) => [[43, id, 0]]),
        [37, 0x4242],
        [38, 72],
        [59],
      ],
      [[256, 'dump19.txt']],
    ),
  });
  try {
    await world.tick();
    assert.equal(world.main.machine.load(64), 0, 'Main 208 writes 0 via raw Root 33');
    assert.equal(world.main.machine.load(68), 0, 'Main 688 returns 0 for null/Top/Script');
    assert.equal(world.main.machine.load(72), 0x4242, 'all 9 dead 3DView reserved slots no-op');

    // Live WinSock Network (169) and live D3D9 3DView (543) MUST fail closed.
    assert.throws(
      () => world.runtime.native('main', 169, [], world.main.machine, world.main),
      UnsupportedKCSNative,
      'live kcTaskNetwork slot 169 fails closed',
    );
    assert.throws(
      () => world.runtime.native('main', 543, [], world.main.machine, world.main),
      UnsupportedKCSNative,
      'live kcTask3DView slot 543 fails closed',
    );
  } finally {
    await world.close();
  }

  // Main 588 routes canonical sound 202 (raw 186) and throws on uninitialized native word.
  const soundWorld = await dataWorld(
    PROFILE,
    {
      'case.kcs': kcsProgram([[37, 0], [43, 588, 4], [59]]),
    },
    { initialize: false },
  );
  try {
    await assert.rejects(
      () => soundWorld.initialize('case.kcs'),
      /Original native 0x24C pushes an uninitialized result word/,
      '2.5.3.19 Main 588 routes raw sound 186 -> canonical 202',
    );
  } finally {
    await soundWorld.close();
  }
});
