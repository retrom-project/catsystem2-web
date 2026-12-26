// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { NATIVE_ABIS, nativeABI } from '../src/native/abi/index.mjs';
import { parseNativeXML } from '../src/native/xml.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import { kcsProgram } from './helpers.mjs';

const ascii = (text) => new TextEncoder().encode(text);

test('WP-2 ABI invariants: nekopara-vol3-2.6.1.76 stays untouched and sdk-74 desktop/DRM/Win32 slots remain guarded', () => {
  const abi76 = nativeABI('nekopara-vol3-engine-2.6.1.76');
  assert.equal(
    abi76.tables.main.entries.filter((e) => e.status === 'declared').length,
    11,
    'nekopara-vol3-2.6.1.76 has no unwrapped exact-SHA EXE and must keep its 11 declared slots',
  );
  for (const id of [1014, 1015, 1016, 1017])
    assert.equal(abi76.tables.main.entries[id].status, 'declared');
  for (const id of [442, 443]) assert.equal(abi76.tables.main.entries[id].status, 'unknown');

  const abi74 = nativeABI('sdk-4.01-engine-2.6.1.74');
  assert.equal(abi74.tables.main.entries[442].status, 'recovered');
  assert.equal(abi74.tables.main.entries[443].status, 'recovered');
  assert.equal(abi74.tables.main.entries[973].status, 'reserved');
  for (const id of [
    457, 600, 601, 682, 690, 691, 692, 837, 838, 839, 840, 841, 842, 843, 983, 984, 985, 986, 987,
    1003, 1004, 1005, 1007, 1008,
  ])
    assert.equal(
      abi74.tables.main.entries[id].status,
      'unknown',
      `sdk-74 slot ${id} must stay fail-closed unknown`,
    );

  // Every exact-SHA static profile (15/16, all except nekopara-vol3) retains only the 7 debug-dialog declared slots.
  for (const [profile, abi] of Object.entries(NATIVE_ABIS)) {
    if (profile === 'nekopara-vol3-engine-2.6.1.76') continue;
    const declaredIds = abi.tables.main.entries
      .filter((e) => e.status === 'declared')
      .map((e) => e.id);
    assert.deepEqual(declaredIds, [279, 280, 281, 282, 283, 287, 288], `${profile} declared slots`);
  }
});

for (const profile of [
  'sdk-4.01-engine-2.6.1.74',
  'island-engine-2.6.1.80',
  'witchgarden-engine-2.6.1.92',
  'rebellions-jp-engine-2.6.1.63',
  'bokutomo-engine-2.6.1.67',
]) {
  test(`${profile} Main 442/443 reset and query Script update accumulator (u32(x + (x >>> 2)))`, async () => {
    const start = [
      [43, 442, 0],
      [43, 443, 0],
      [38, 64],
      [43, 65, 0],
      [43, 65, 0],
      [43, 65, 0],
      [43, 65, 0],
      [43, 443, 0],
      [38, 68],
      [43, 442, 0],
      [43, 443, 0],
      [38, 72],
      [59],
    ];
    const world = await dataWorld(profile, { 'case.kcs': kcsProgram(start) });
    try {
      for (let i = 0; i < 6; i++) await world.tick();
      assert.equal(world.main.machine.load(64), 0, 'accumulator right after 442 reset');
      assert.equal(world.main.machine.load(68), 5, '4 ticks -> 4 + (4 >>> 2) = 5');
      assert.equal(world.main.machine.load(72), 0, 'second 442 reset returns to 0');
    } finally {
      await world.close();
    }
  });
}

test('sdk-4.01-engine-2.6.1.74 reserved Main 973 returns control 2 without side effects', async () => {
  const world = await dataWorld('sdk-4.01-engine-2.6.1.74', {
    'case.kcs': kcsProgram([
      [37, 0x1234],
      [38, 64],
      [37, 0],
      [43, 973, 4],
      [37, 0x5678],
      [38, 68],
      [59],
    ]),
  });
  try {
    await world.tick();
    assert.equal(world.main.machine.load(64), 0x1234);
    assert.equal(world.main.machine.load(68), 0x5678);
  } finally {
    await world.close();
  }
});

test('harukaze-engine-2.6.1.68 recovered sound-config 938..960 (including 941/942 1-arg quirk) and 966..971', async () => {
  const soundDoc = parseNativeXML(
    ascii(`<?xml version="1.0" encoding="Shift_JIS"?>
<document>
  <MASTER><volume>80</volume><play>1</play><sysplay>1</sysplay><mute>0</mute></MASTER>
  <PART>
    <BGM><head>bgm</head><volume>65</volume><play>1</play><sysplay>0</sysplay><mastervol>100</mastervol><voicevol>0</voicevol><mute>0</mute></BGM>
  </PART>
</document>`),
    'Shift_JIS',
  );
  const world = await dataWorld(
    'harukaze-engine-2.6.1.68',
    {
      'case.kcs': kcsProgram(
        [
          [43, 938, 0],
          [38, 64],
          [43, 939, 0],
          [38, 68],
          // Native 2.6.1.68 quirk: 941 and 942 accept 1 formatted arg word (discarded) OR 0 arg words.
          [37, 256],
          [43, 941, 4],
          [38, 72],
          [37, 256],
          [43, 942, 4],
          [38, 76],
          [43, 941, 0],
          [38, 80],
          [37, 288],
          [43, 943, 4],
          [38, 84],
          [59],
        ],
        [
          [256, 'ignored'],
          [288, 'bgm01'],
        ],
      ),
    },
    { initialize: false },
  );
  try {
    world.soundConfiguration.load(soundDoc);
    world.soundConfiguration.loaded = true;
    await world.initialize('case.kcs');
    await world.tick();
    assert.equal(world.main.machine.load(64), 1, '938 configurationLoaded');
    assert.equal(world.main.machine.load(68), 80, '939 master.volume');
    assert.equal(world.main.machine.load(72), 1, '941 master.sysplay with 1 discarded arg');
    assert.equal(world.main.machine.load(76), 0, '942 master.mute with 1 discarded arg');
    assert.equal(world.main.machine.load(80), 1, '941 master.sysplay with 0 args');
    assert.equal(world.main.machine.load(84), 65, '943 filename.volume');
    const abi68 = nativeABI('harukaze-engine-2.6.1.68');
    for (const id of [906, 933, 938, 941, 942, 960, 961, 962, 966, 971])
      assert.equal(abi68.tables.main.entries[id].status, 'recovered', `harukaze slot ${id}`);
  } finally {
    await world.close();
  }
});

test('amakano-ss-plus-engine-2.6.1.74 recovered recordQueue 1010..1013 and effekseer 1014..1017 execute cleanly', async () => {
  const world = await dataWorld('amakano-ss-plus-engine-2.6.1.74', {
    'case.kcs': kcsProgram(
      [
        // Create recordQueue of 4-byte records, push [1234], pop into offset 128, release.
        [37, 4],
        [43, 1010, 4],
        [38, 64],
        [37, 1234],
        [38, 96],
        [37, [0x13, 64]],
        [37, 96],
        [43, 1012, 8],
        [37, [0x13, 64]],
        [37, 128],
        [43, 1013, 8],
        [38, 68],
        [37, [0x13, 64]],
        [43, 1011, 4],
        // Effekseer 1014..1017 with 0 target cleanly no-op and return control 2.
        [37, 0],
        [37, 256],
        [43, 1014, 8],
        [37, 0],
        [37, 1],
        [43, 1016, 8],
        [37, 0],
        [43, 1017, 4],
        [37, 0],
        [43, 1015, 4],
        [59],
      ],
      [[256, 'fx.efk']],
    ),
  });
  try {
    await world.tick();
    assert.ok(world.main.machine.load(64) !== 0, 'recordQueue handle allocated');
    assert.equal(world.main.machine.load(68), 1, 'recordQueue pop succeeded');
    assert.equal(world.main.machine.load(128), 1234, 'recordQueue popped exact FIFO payload');
  } finally {
    await world.close();
  }
});

test('exact-SHA 2.6.1.23, 2.6.1.63, and 2.6.1.67 execute recovered 208, 588, and 688 cleanly', async () => {
  for (const profile of [
    'grisaia-jp-engine-2.6.1.23',
    'rebellions-jp-engine-2.6.1.63',
    'bokutomo-engine-2.6.1.67',
  ]) {
    const abi = nativeABI(profile);
    assert.equal(abi.tables.main.entries[208].status, 'recovered');
    assert.equal(abi.tables.main.entries[588].status, 'recovered');
    assert.equal(abi.tables.main.entries[688].status, 'recovered');
    assert.equal(abi.messages.taskDumpWrapper, abi.messages.root.start + 4);

    // 208 writes 0 (control 1); 688 returns 0 for null/Top/Script globalFile.
    const world = await dataWorld(profile, {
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
          [59],
        ],
        [[256, 'dump.txt']],
      ),
    });
    try {
      await world.tick();
      assert.equal(world.main.machine.load(64), 0, `${profile} Main208 result`);
      assert.equal(world.main.machine.load(68), 0, `${profile} Main688 result`);
    } finally {
      await world.close();
    }

    // 588 sends canonical sound 202 and fails fast on uninitialized native result word.
    const soundWorld = await dataWorld(
      profile,
      {
        'case.kcs': kcsProgram([[37, 0], [43, 588, 4], [59]]),
      },
      { initialize: false },
    );
    try {
      await assert.rejects(
        () => soundWorld.initialize('case.kcs'),
        /Original native 0x24C pushes an uninitialized result word/,
        `${profile} Main588 must route canonical 202 and throw`,
      );
    } finally {
      await soundWorld.close();
    }
  }
});
