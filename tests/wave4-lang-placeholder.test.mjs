// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { parseNativeXML } from '../src/native/xml.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { nativeReply } from '../src/kcs/vm.mjs';
import { memoryGame, kcsProgram } from './helpers.mjs';

const MULTILINGUAL_STARTUP = parseNativeXML(
  new TextEncoder().encode(
    '<?xml version="1.0" encoding="UTF-8"?><document><language>' +
      '<default>0</default>' +
      '<L00><code>1041</code><prefix>jp</prefix><lang>Japanese</lang></L00>' +
      '<L01><code>2052</code><prefix>cn</prefix><lang>Chinese</lang></L01>' +
      '<L02><code>1033</code><prefix>en</prefix><lang>English</lang></L02>' +
      '</language></document>',
  ),
);

function idleScript() {
  return kcsProgram([[59]]);
}

function createWorld(profile, { startup = MULTILINGUAL_STARTUP, script = idleScript() } = {}) {
  const game = memoryGame({ 'main.kcs': script }),
    random = new ParticleRandom(),
    configuration = new NativeConfiguration({ profile, startup });
  return new NativeWorld({
    game,
    images: {},
    host: {},
    profile,
    random,
    configuration,
    storage: {
      read: (name) => game.read(name),
      write: async () => true,
      remove: async () => true,
      stat: async () => null,
    },
    motionLibrary: new MotionLibrary(game, { profile, random }),
  });
}

function readCStringBytes(machine, address) {
  const [region, start] = machine.region(address, 1),
    end = region.indexOf(0, start);
  assert.ok(end >= start, 'expected NUL-terminated buffer');
  return region.subarray(start, end).slice();
}

test('main[0x426] expands %LANG% (mode=0) via UI prefix and %LANG_M% (mode=1) via Main prefix in-place', async () => {
  const world = createWorld('amakano2-engine-2.6.1.90');
  try {
    await world.initialize('main.kcs');
    const main = world.main,
      m = main.machine,
      call = (args) => world.runtime.native('main', 0x426, args, m, main, world.runtime.scheduler);

    world.configuration.language.ui = 2; // en
    world.configuration.language.main = 1; // cn

    // mode=1 expands %LANG_M% (e.g. localized CG filename parts_kuma_1_%LANG_M%).
    m.bytes(256, 48).fill(0xaa);
    m.writeString('parts_kuma_1_%LANG_M%', 256);
    assert.deepEqual(await call([1, 256]), nativeReply(2));
    assert.equal(m.string(256), 'parts_kuma_1_cn');
    // Exactly one NUL written after replacement, preserving bytes beyond old string.
    assert.equal(m.load(256 + 'parts_kuma_1_cn'.length, 1), 0);
    assert.equal(m.load(256 + 47, 1), 0xaa);

    // Switch Main language to jp and verify expansion updates dynamically.
    world.configuration.language.main = 0;
    m.writeString('parts_kuma_1_%LANG_M%', 256);
    assert.deepEqual(await call([1, 256]), nativeReply(2));
    assert.equal(m.string(256), 'parts_kuma_1_jp');

    // mode=0 expands ONLY %LANG% (leaving %LANG_M% untouched); mode=1 then expands %LANG_M%.
    m.writeString('ui_%LANG%_story_%LANG_M%', 320);
    assert.deepEqual(await call([0, 320]), nativeReply(2));
    assert.equal(m.string(320), 'ui_en_story_%LANG_M%');

    world.configuration.language.main = 1;
    assert.deepEqual(await call([1, 320]), nativeReply(2));
    assert.equal(m.string(320), 'ui_en_story_cn');
  } finally {
    await world.close();
  }
});

test('main[0x426] replaces multiple occurrences, is case-sensitive, and handles growth, empty prefix, and self-referential prefix', async () => {
  const world = createWorld('amakano2-engine-2.6.1.90');
  try {
    await world.initialize('main.kcs');
    const main = world.main,
      m = main.machine,
      call = (args) => world.runtime.native('main', 0x426, args, m, main, world.runtime.scheduler);

    world.configuration.language.ui = 1; // cn
    world.configuration.language.main = 2; // en

    // Multiple occurrences + adjacent tokens + leading %.
    m.writeString('%%LANG%/%LANG%%LANG%/end', 256);
    assert.deepEqual(await call([0, 256]), nativeReply(2));
    assert.equal(m.string(256), '%cn/cncn/end');

    m.writeString('%LANG_M%_%LANG_M%_%LANG_M%', 320);
    assert.deepEqual(await call([1, 320]), nativeReply(2));
    assert.equal(m.string(320), 'en_en_en');

    // Exact case sensitivity: lowercase/mixed-case and unknown tokens remain untouched.
    const unchanged = 'parts_%lang%_%Lang%_%lang_m%_%LANG_S%';
    m.writeString(unchanged, 400);
    assert.deepEqual(await call([0, 400]), nativeReply(2));
    assert.deepEqual(await call([1, 400]), nativeReply(2));
    assert.equal(m.string(400), unchanged);

    // No-match buffer stays completely unchanged (including guard bytes past NUL).
    m.bytes(512, 32).fill(0x55);
    m.writeString('plain_bg_01', 512);
    const before = m.bytes(512, 32).slice();
    assert.deepEqual(await call([0, 512]), nativeReply(2));
    assert.deepEqual(await call([1, 512]), nativeReply(2));
    assert.deepEqual(m.bytes(512, 32), before);

    // Longer replacement expands cleanly in-place.
    world.configuration.language.entries[1].prefix = 'zh_hans';
    m.writeString('a_%LANG%_b', 600);
    assert.deepEqual(await call([0, 600]), nativeReply(2));
    assert.equal(m.string(600), 'a_zh_hans_b');

    // Self-referential prefix does not loop (left-to-right non-overlapping advance).
    world.configuration.language.entries[2].prefix = '%LANG_M%';
    m.writeString('x_%LANG_M%_y', 660);
    assert.deepEqual(await call([1, 660]), nativeReply(2));
    assert.equal(m.string(660), 'x_%LANG_M%_y');

    // Empty string prefix removes placeholder token cleanly.
    world.configuration.language.entries[1].prefix = '';
    m.writeString('cg_%LANG%_01', 720);
    assert.deepEqual(await call([0, 720]), nativeReply(2));
    assert.equal(m.string(720), 'cg__01');
  } finally {
    await world.close();
  }
});

test('main[0x426] handles out-of-range fallback, empty language table, unknown modes, and null/unmapped pointers safely', async () => {
  const world = createWorld('amakano2-engine-2.6.1.90');
  try {
    await world.initialize('main.kcs');
    const main = world.main,
      m = main.machine,
      call = (args) => world.runtime.native('main', 0x426, args, m, main, world.runtime.scheduler);

    // Out-of-range UI/Main indices fall back to default entry.
    world.configuration.language.default = 1; // cn
    world.configuration.language.ui = 99;
    world.configuration.language.main = 0xffffffff;
    m.writeString('ui_%LANG%', 256);
    m.writeString('main_%LANG_M%', 300);
    assert.deepEqual(await call([0, 256]), nativeReply(2));
    assert.deepEqual(await call([1, 300]), nativeReply(2));
    assert.equal(m.string(256), 'ui_cn');
    assert.equal(m.string(300), 'main_cn');

    // Unknown modes are no-ops and leave buffers untouched.
    m.writeString('keep_%LANG%_%LANG_M%', 360);
    for (const badMode of [2, 3, 99, 0xffffffff]) {
      assert.deepEqual(await call([badMode, 360]), nativeReply(2));
      assert.equal(m.string(360), 'keep_%LANG%_%LANG_M%');
    }

    // Both selected and default out of range -> no-op (native jna early return).
    world.configuration.language.default = 99;
    m.writeString('oob_%LANG_M%', 420);
    assert.deepEqual(await call([1, 420]), nativeReply(2));
    assert.equal(m.string(420), 'oob_%LANG_M%');

    // Empty language table -> no-op, buffer unchanged.
    world.configuration.language.entries = [];
    world.configuration.language.default = 0;
    world.configuration.language.ui = 0;
    world.configuration.language.main = 0;
    m.writeString('empty_%LANG%', 480);
    assert.deepEqual(await call([0, 480]), nativeReply(2));
    assert.equal(m.string(480), 'empty_%LANG%');

    // Missing language configuration -> safe no-op, buffer unchanged.
    const savedLanguage = world.configuration.language;
    world.configuration.language = null;
    m.writeString('nolang_%LANG%', 480);
    assert.deepEqual(await call([0, 480]), nativeReply(2));
    assert.equal(m.string(480), 'nolang_%LANG%');
    world.configuration.language = savedLanguage;

    // Restore valid language entry for pointer/buffer safety tests.
    world.configuration.language.entries = [{ prefix: 'jp' }, { prefix: 'cn' }];
    world.configuration.language.ui = 1;
    world.configuration.language.main = 1;

    // Null / unmapped VM pointers safely no-op and return control 2.
    assert.deepEqual(await call([0, 0xffffffff]), nativeReply(2));
    assert.deepEqual(await call([1, 0xffffffff]), nativeReply(2));
    assert.deepEqual(await call([0, 0x7fffff00]), nativeReply(2));
    assert.deepEqual(await call([1, 0x80ffffff]), nativeReply(2));

    // Empty string at offset 0 (default zeroed data) is a safe no-op.
    assert.equal(m.load(0, 1), 0);
    assert.deepEqual(await call([0, 0]), nativeReply(2));
    assert.equal(m.load(0, 1), 0);

    // VM offset 0 is a mapped data address in native KCS (vm_resolve_ptr(0) -> data+0).
    m.writeString('z_%LANG%', 0);
    assert.deepEqual(await call([0, 0]), nativeReply(2));
    assert.equal(m.string(0), 'z_cn');
    m.store(0, 0, 1);

    // Empty string at non-zero pointer stays empty.
    m.writeString('', 540);
    assert.deepEqual(await call([1, 540]), nativeReply(2));
    assert.equal(m.string(540), '');

    // Shared memory (0x80000000+) and heap allocations work in-place.
    const sharedPtr = 0x80000100;
    m.writeString('shared_%LANG_M%', sharedPtr);
    assert.deepEqual(await call([1, sharedPtr]), nativeReply(2));
    assert.equal(m.string(sharedPtr), 'shared_cn');

    const heapPtr = m.allocate(64);
    m.writeString('heap_%LANG%', heapPtr);
    assert.deepEqual(await call([0, heapPtr]), nativeReply(2));
    assert.equal(m.string(heapPtr), 'heap_cn');
  } finally {
    await world.close();
  }
});

test('main[0x426] preserves surrounding raw narrow bytes (CP932 / GBK / UTF-8) verbatim', async () => {
  const world = createWorld('amakano2-engine-2.6.1.90');
  try {
    await world.initialize('main.kcs');
    const main = world.main,
      m = main.machine,
      call = (args) => world.runtime.native('main', 0x426, args, m, main, world.runtime.scheduler);

    world.configuration.language.main = 1; // cn

    // Raw CP932 bytes ("画像_" = 89 E6 91 9C 5F) + "%LANG_M%" + ".hg3"
    const cp932Head = Uint8Array.of(0x89, 0xe6, 0x91, 0x9c, 0x5f);
    const tail = new TextEncoder().encode('.hg3');
    const token = new TextEncoder().encode('%LANG_M%');
    m.writeStringBytes(Uint8Array.from([...cp932Head, ...token, ...tail]), 200);
    assert.deepEqual(await call([1, 200]), nativeReply(2));
    assert.deepEqual(
      readCStringBytes(m, 200),
      Uint8Array.from([...cp932Head, ...new TextEncoder().encode('cn'), ...tail]),
    );

    // Raw GBK bytes ("熊_" = D0 DC 5F) + "%LANG_M%" + ".hg3"
    const gbkHead = Uint8Array.of(0xd0, 0xdc, 0x5f);
    const input = Uint8Array.from([...gbkHead, ...token, ...tail]);
    m.writeStringBytes(input, 256);

    assert.deepEqual(await call([1, 256]), nativeReply(2));
    const expected = Uint8Array.from([...gbkHead, ...new TextEncoder().encode('cn'), ...tail]);
    assert.deepEqual(readCStringBytes(m, 256), expected);

    // Raw UTF-8 bytes ("雪恋_" = E9 9B AA E6 81 8B 5F) + "%LANG%"
    world.configuration.language.ui = 0; // jp
    const utf8Head = new TextEncoder().encode('雪恋_');
    m.writeStringBytes(Uint8Array.from([...utf8Head, ...new TextEncoder().encode('%LANG%')]), 320);
    assert.deepEqual(await call([0, 320]), nativeReply(2));
    assert.deepEqual(
      readCStringBytes(m, 320),
      Uint8Array.from([...utf8Head, ...new TextEncoder().encode('jp')]),
    );
  } finally {
    await world.close();
  }
});

for (const profile of [
  'island-engine-2.6.1.80',
  'amakano2-engine-2.6.1.90',
  'witchgarden-engine-2.6.1.92',
  'amakano2-plus-engine-2.6.1.92',
]) {
  test(`end-to-end KCS bytecode dispatch of main[1062] on ${profile}`, async () => {
    const uiAddr = 256,
      mainAddr = 320;
    const script = kcsProgram(
      [
        // main[0x426](0, uiAddr) -> expands %LANG% using UI prefix (en)
        [37, 0],
        [37, uiAddr],
        [43, 0x426, 8],
        // main[0x426](1, mainAddr) -> expands %LANG_M% using Main prefix (cn)
        [37, 1],
        [37, mainAddr],
        [43, 0x426, 8],
        [59],
      ],
      [
        [uiAddr, 'btn_%LANG%_ok'],
        [mainAddr, 'parts_kuma_1_%LANG_M%'],
      ],
    );
    const world = createWorld(profile, { script });
    try {
      world.configuration.language.ui = 2; // en
      world.configuration.language.main = 1; // cn
      await world.initialize('main.kcs');
      const spBefore = world.main.machine.sp;
      await world.runtime.scheduler.tick();
      assert.equal(world.main.machine.halted, true);
      // Control code 2 pushes no return word onto the VM stack.
      assert.equal(world.main.machine.sp, spBefore);
      assert.equal(world.main.machine.string(uiAddr), 'btn_en_ok');
      assert.equal(world.main.machine.string(mainAddr), 'parts_kuma_1_cn');
    } finally {
      await world.close();
    }
  });
}
