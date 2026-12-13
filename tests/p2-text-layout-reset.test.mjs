// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';
import { authoredHG3 } from './fixtures/hg3.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { NativeFESTextLayout } from '../src/native/fes-text-layout.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';

const wideGlyphs = {
  measure: (_font, text) => ({
    width: text.length * 24,
    height: 24,
    ascent: 20,
    descent: 4,
    averageWidth: 24,
    maximumWidth: 24,
  }),
  glyph: () => ({
    width: 24,
    height: 24,
    originX: 0,
    originY: 20,
    advanceX: 24,
    advanceY: 0,
    alpha: new Uint8Array(24 * 24).fill(255),
  }),
};

const utf16leWithNul = (text) =>
  Uint8Array.from(
    [...text]
      .flatMap((char) => [char.charCodeAt(0) & 255, char.charCodeAt(0) >>> 8])
      .concat([0, 0]),
  );

function setMessageWipe(configuration, enabled) {
  const block = configuration.blocks[1];
  new DataView(block.buffer, block.byteOffset, block.byteLength).setUint32(
    56,
    enabled ? 1 : 0,
    true,
  );
}

for (const [profile, keyword] of [
  ['sdk-4.01-engine-2.6.1.74', 'STRING'],
  ['nekopara-vol3-engine-2.6.1.76', 'STRING'],
  ['nekopara-vol3-engine-2.6.1.76', 'STRING8'],
]) {
  test(`${profile} (${keyword}): SIZE2 decode -> str reset -> layout margin preserves 596x105 wrap width instead of clipping at 800`, async () => {
    const rect = authoredHG3([
      { id: 0, width: 800, height: 600, rgba: new Uint8Array(4) },
      { id: 10, width: 596, height: 105, offsetX: 98, offsetY: 484, rgba: new Uint8Array(4) },
    ]);
    const longDialogue = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほ';
    const script = [
      '#DEFINE',
      'PLANE pl',
      `${keyword} str`,
      '#OBJECT VRAM POS2 SIZE2 PRI DISP PARENT',
      'str 0,2304 box:10 box:10 60300 1 pl',
      '#START',
      'decode',
      'call STRLAYOUT',
      'next IDLE',
      '#STRLAYOUT',
      'str reset',
      'str layout margin 0 10 48 0',
      'return',
      '#IDLE',
      '#SAY',
      `str str ${longDialogue}`,
      'str draw -1',
      'str skip',
      'break',
      '#METRICS',
      'str linecnt 0',
      'str endpos 1 2',
      'str drawarea 3 4',
      'break',
    ].join('\n');

    const world = await defaultFESWorld(
      profile,
      {
        'screen.fes':
          keyword === 'STRING8' ? new TextEncoder().encode(script) : encodeCP932(script),
        'box.hg3': rect,
      },
      { glyphs: wideGlyphs },
    );
    try {
      const h = await loadDefaultFES(world);
      await h.task.tick();
      const str = h.instance.byKey.get('str');
      const layout = h.instance.runtime.strings.layout(str);
      assert.equal(str.width, 596);
      assert.equal(str.height, 105);
      assert.equal(layout.word(192), 596, 'reset must preserve SIZE2 view width');
      assert.equal(layout.word(193), 105, 'reset must preserve SIZE2 view height');
      assert.deepEqual(
        [layout.word(207), layout.word(208), layout.word(209), layout.word(210)],
        [0, 10, 48, 0],
      );

      const writer = await world.graphics.get(str.nativeTaskID).writer();
      const cfgView = new DataView(
        writer.config.buffer,
        writer.config.byteOffset,
        writer.config.byteLength,
      );
      assert.equal(
        cfgView.getInt32(4, true),
        596,
        'writer config must receive preserved 596 width',
      );
      assert.equal(
        cfgView.getInt32(8, true),
        105,
        'writer config must receive preserved 105 height',
      );

      await h.task.player.notify('SAY');
      await h.task.syncObjects();
      await h.task.player.notify('METRICS');

      const lines = h.instance.global(0);
      const endX = h.instance.global(1);
      const drawW = h.instance.global(3);
      assert.ok(
        lines >= 2,
        `30 wide glyphs (720px) in 596-48=548px must wrap (got ${lines} lines)`,
      );
      assert.ok(drawW <= 596, `rendered text width (${drawW}px) must not exceed 596px view`);
      assert.ok(endX <= 596, `final cursor X (${endX}px) must stay within 596px view`);
    } finally {
      await world.close({ flushFiles: false });
    }
  });
}

for (const [profile, types] of [
  ['sdk-4.01-engine-2.6.1.74', [21]],
  ['nekopara-vol3-engine-2.6.1.76', [21, 37]],
  ['island-engine-2.6.1.80', [21, 37]],
  ['amakano2-engine-2.6.1.90', [21, 37]],
  ['witchgarden-engine-2.6.1.92', [21, 37]],
]) {
  for (const type of types) {
    test(`${profile} (type ${type}): NativeFESTextLayout.reset preserves view/scrolltype/colors/wipe/font-tail and keeps UTF-16LE font intact`, async () => {
      const world = await defaultFESWorld(profile);
      try {
        const abi = nativeABI(profile);
        const charBytes = abi.text.settingsCharacterBytes;
        const layout = new NativeFESTextLayout({ profile, type });
        const mode = type === 37 ? 'utf8' : 'cp932';
        layout.bytes.set(layout.config(), 764);

        // Configure non-default layout state before reset.
        layout.apply('view', [596, 105], Number);
        layout.apply('scrolltype', [1], Number);
        layout.apply('color', [17, 34, 51, 68, 85, 102, 119, 136, 153], Number);
        layout.apply('wipewidth', [144], Number);
        layout.apply('margin', [12, 14, 48, 6], Number);
        layout.apply('fontind', [3, 'VeryLongPreviousFaceName'], Number);
        layout.word(layout.abi.dirty, 0);

        // Mutate Settings configuration so reset must pull fresh Settings font/weight/shadow.
        world.configuration.fields.font.name = 'Meiryo';
        world.configuration.fields.font.weight = 1;
        world.configuration.fields.font.rightdown = 2;
        world.configuration.fields.font.around = 1;
        setMessageWipe(world.configuration, false);

        layout.reset(world.configuration);

        assert.equal(layout.word(191), 1, 'scrolltype preserved across reset');
        assert.equal(layout.word(192), 596, 'view width preserved across reset');
        assert.equal(layout.word(193), 105, 'view height preserved across reset');
        assert.deepEqual(
          [layout.word(194), layout.word(195), layout.word(196)],
          [0xff332211, 0xff665544, 0xff998877],
          'saved colors preserved across reset',
        );
        assert.equal(layout.word(layout.abi.wipe), 144, 'wipewidth preserved across reset');
        assert.equal(layout.word(layout.abi.dirty), 1, 'reset marks layout dirty');
        assert.equal(layout.word(layout.abi.fontIndex), 0, 'reset zeroes fontIndex');
        assert.deepEqual(
          [-1, 0, 1, 2].map((at) => layout.word(layout.abi.flags + at)),
          [1, 1, 1, 1],
          'reset restores default-tracking flags',
        );
        assert.deepEqual(
          [layout.word(207), layout.word(208), layout.word(209), layout.word(210)],
          [0, 0, 0, 0],
          'reset clears margin back to defaults',
        );
        assert.equal(layout.word(layout.abi.weight), 700, 'reset refreshes weight from Settings');
        assert.equal(layout.word(layout.abi.shadow), 2, 'reset refreshes shadow rightdown');
        assert.equal(layout.word(layout.abi.shadow + 1), 1, 'reset refreshes shadow around');

        // Critically: on UTF-16LE builds (2.6.1.76+), ASCII chars have 0x00 high bytes;
        // reset must find the 2-byte NUL terminator instead of stopping at byte 129.
        assert.equal(
          layout.fontName(),
          'Meiryo',
          `${mode} reset must not corrupt ASCII/UTF-16LE Settings font name`,
        );

        const faceBytes = layout.bytes.subarray(892, 892 + layout.abi.fontBytes);
        const expectedPrefix =
          charBytes === 1
            ? Uint8Array.from([...encodeCP932('Meiryo'), 0])
            : utf16leWithNul('Meiryo');
        assert.deepEqual(faceBytes.subarray(0, expectedPrefix.length), expectedPrefix);

        // Trailing bytes after the NUL terminator remain from the previous font buffer.
        const previousFull =
          charBytes === 1
            ? Uint8Array.from([...encodeCP932('VeryLongPreviousFaceName'), 0])
            : utf16leWithNul('VeryLongPreviousFaceName');
        assert.deepEqual(
          faceBytes.subarray(expectedPrefix.length, previousFull.length),
          previousFull.subarray(expectedPrefix.length),
          'bytes past the NUL terminator stay intact like strcpy/wcscpy',
        );
      } finally {
        await world.close({ flushFiles: false });
      }
    });
  }
}

for (const [profile, nvTypes] of [
  ['sdk-4.01-engine-2.6.1.74', [['NVSTRING', 29, false]]],
  [
    'nekopara-vol3-engine-2.6.1.76',
    [
      ['NVSTRING', 29, false],
      ['NVSTRING8', 39, true],
    ],
  ],
  [
    'amakano2-engine-2.6.1.90',
    [
      ['NVSTRING', 29, false],
      ['NVSTRING8', 39, true],
    ],
  ],
]) {
  for (const [keyword, type, utf8] of nvTypes) {
    test(`${profile} (${keyword}): reset preserves view/rects/division/colors while refreshing scrolltype from Settings`, async () => {
      const script = [
        '#DEFINE',
        `${keyword} nv`,
        '#OBJECT SIZE DIV',
        'nv 620,140 160',
        '#START',
        'nv layout color 17 34 51 68 85 102 119 136 153',
        'nv layout margin 5 6 7 8',
        'next IDLE',
        '#IDLE',
        '#RESET',
        'nv reset',
        'break',
      ].join('\n');
      const world = await defaultFESWorld(profile, {
        'screen.fes': encodeCP932(script),
      });
      try {
        setMessageWipe(world.configuration, false);
        const h = await loadDefaultFES(world);
        await h.task.tick();

        const obj = h.instance.byKey.get('nv');
        assert.equal(obj.nativeType, type);

        // Toggle message wipe in Settings before reset: NVSTRING::InitConfig writes scrolltype from Settings.
        setMessageWipe(world.configuration, true);
        await h.task.player.notify('RESET');
        await h.task.syncObjects();

        const abi = nativeABI(profile);
        const size = abi.layouts.textCores[utf8 ? 'utf8' : 'cp932'].configSize;
        const subRect = 24 + size;
        const subConfig = subRect + 16;
        const nv = obj.nativeTextState.nv;
        const view = new DataView(nv.buffer, nv.byteOffset, nv.byteLength);
        const i32 = (at) => view.getInt32(at, true);
        const u32 = (at) => view.getUint32(at, true);

        // Outer view + mainRect (division=160, width=620-160=460, height=140)
        assert.deepEqual([i32(0), i32(4)], [620, 140], 'outer NV view preserved');
        assert.deepEqual(
          [i32(8), i32(12), i32(16), i32(20)],
          [160, 0, 460, 140],
          'mainRect preserved',
        );
        assert.deepEqual([i32(28), i32(32)], [460, 140], 'mainConfig view preserved');

        // SubRect (0, 0, 160, 140) + subConfig view
        assert.deepEqual(
          [i32(subRect), i32(subRect + 4), i32(subRect + 8), i32(subRect + 12)],
          [0, 0, 160, 140],
          'subRect preserved',
        );
        assert.deepEqual(
          [i32(subConfig + 4), i32(subConfig + 8)],
          [160, 140],
          'subConfig view preserved',
        );

        // Saved colors preserved in both main and sub configs
        assert.deepEqual(
          [u32(36), u32(40), u32(44)],
          [0xff332211, 0xff665544, 0xff998877],
          'mainConfig colors preserved',
        );
        assert.deepEqual(
          [u32(subConfig + 12), u32(subConfig + 16), u32(subConfig + 20)],
          [0xff332211, 0xff665544, 0xff998877],
          'subConfig colors preserved',
        );

        // Scrolltype refreshed from Settings message.wipe = true -> 1
        assert.equal(i32(24), 1, 'mainConfig scrolltype refreshed from Settings');
        assert.equal(i32(subConfig), 1, 'subConfig scrolltype refreshed from Settings');

        // Margin reset back to defaults
        assert.deepEqual([i32(24 + 64), i32(24 + 68), i32(24 + 72), i32(24 + 76)], [0, 0, 0, 0]);
        assert.equal(obj.nativeTextState.nvFontDefault, true);
        assert.equal(obj.nativeTextState.nvWeightDefault, true);
        assert.equal(obj.nativeTextState.nvShadowDefault, true);

        // Toggle message.wipe back off and reset again: scrolltype must clear while rects/colors stay intact.
        setMessageWipe(world.configuration, false);
        await h.task.player.notify('RESET');
        await h.task.syncObjects();
        const nv2 = obj.nativeTextState.nv;
        const view2 = new DataView(nv2.buffer, nv2.byteOffset, nv2.byteLength);
        assert.equal(view2.getInt32(24, true), 0, 'mainConfig scrolltype clears when wipe=0');
        assert.equal(view2.getInt32(subConfig, true), 0, 'subConfig scrolltype clears when wipe=0');
        assert.deepEqual([view2.getInt32(28, true), view2.getInt32(32, true)], [460, 140]);
        assert.deepEqual(
          [view2.getInt32(subConfig + 4, true), view2.getInt32(subConfig + 8, true)],
          [160, 140],
        );
      } finally {
        await world.close({ flushFiles: false });
      }
    });
  }
}
