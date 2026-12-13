// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataWorld } from './fixtures/data-world.mjs';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';
import { structuredTestPE } from './fixtures/structured-native-pe.mjs';
import { textConfig, packTextConfiguration } from '../src/native/text-config.mjs';
import { nativeABI, clearDynamicABIs } from '../src/native/abi/index.mjs';
import { extractRuntimeNativeAnchors, selectNativeProfile } from '../src/native/profile.mjs';

const glyphs = {
  measure: (_font, text) => ({
    width: text.length * 4,
    height: 6,
    ascent: 6,
    descent: 0,
    averageWidth: 4,
    maximumWidth: 4,
  }),
  glyph: () => ({
    width: 4,
    height: 6,
    originX: 0,
    originY: 6,
    advanceX: 4,
    advanceY: 0,
    alpha: new Uint8Array(24).fill(255),
  }),
};

const remainingWrapperPrefix = '8b4c24088b018b40108d542408528b5424108b126a006a006a0068';
const remainingWrapperSuffix = '528b510452ffd08b4c24108b5424088911b801000000c21000';

function peWithStringPlane2Remaining(
  peOptions,
  { rawMessage, sub = rawMessage - 4, maxOp = 15, negate = true, corrupt = null },
) {
  const bytes = structuredTestPE(peOptions),
    view = new DataView(bytes.buffer),
    imageBase = 0x100000,
    textRva = 0x1000,
    textRaw = 0x400,
    dataRva = 0x2000,
    dataRaw = 0xc00,
    defaultHandlerVA = imageBase + textRva + 0x10,
    codeVA = (raw) => imageBase + textRva + raw - textRaw,
    dataVA = (raw) => imageBase + dataRva + raw - dataRaw,
    u32 = (at, value) => view.setUint32(at, value, true),
    i32 = (at, value) => view.setInt32(at, value, true),
    ascii = (at, text) => {
      for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i);
    },
    putHex = (at, hexText) =>
      bytes.set(
        Uint8Array.from(hexText.match(/../g), (word) => parseInt(word, 16)),
        at,
      );

  // Main slot 616 wrapper at .text + 0x380.
  const wrapper = textRaw + 0x380,
    prefixBytes = remainingWrapperPrefix.length / 2;
  u32(dataRaw + 616 * 4, codeVA(wrapper));
  putHex(wrapper, remainingWrapperPrefix);
  u32(wrapper + prefixBytes, rawMessage);
  putHex(wrapper + prefixBytes + 4, remainingWrapperSuffix);

  // RTTI + vtable for .?AVkcTaskStringPlane2@@ in unused .data tail.
  const type = dataRaw + 0x1e00,
    locator = dataRaw + 0x1e40,
    vtable = dataRaw + 0x1e60,
    receiver = textRaw + 0x400,
    branch = textRaw + 0x500,
    callee = textRaw + 0x560,
    table = textRaw + 0x600;
  ascii(type + 8, '.?AVkcTaskStringPlane2@@\0');
  u32(locator + 12, dataVA(type));
  u32(vtable, dataVA(locator));
  for (let i = 0; i < 8; i++)
    u32(vtable + 4 + i * 4, i === 7 ? codeVA(receiver) : defaultHandlerVA);

  // Bounded switch jump table in receiver vtable[7]:
  // lea ecx, [eax - sub]; cmp ecx, maxOp; ja default; jmp [ecx*4 + table]
  bytes[receiver] = 0x8d;
  bytes[receiver + 1] = 0x88;
  i32(receiver + 2, -sub);
  bytes[receiver + 6] = 0x83;
  bytes[receiver + 7] = 0xf9;
  bytes[receiver + 8] = maxOp;
  bytes[receiver + 9] = 0x0f;
  bytes[receiver + 10] = 0x87;
  i32(receiver + 11, 0x10);
  bytes[receiver + 15] = 0xff;
  bytes[receiver + 16] = 0x24;
  bytes[receiver + 17] = 0x8d;
  u32(receiver + 18, codeVA(table));
  putHex(receiver + 0x26, '33c0c21800');

  const opIndex = rawMessage - sub;
  for (let i = 0; i <= maxOp; i++)
    u32(table + i * 4, codeVA(i === opIndex ? branch : receiver + 0x26));

  // Op 5 branch: mov edx, [esi+0x2a8]; push edx; call callee; mov ecx, [ebp+0x1c]; ...
  bytes[branch] = 0x8b;
  bytes[branch + 1] = 0x96;
  u32(branch + 2, 0x2a8);
  bytes[branch + 6] = 0x52;
  bytes[branch + 7] = 0xe8;
  i32(branch + 8, corrupt === 'bad-callee' ? 0x40000 : callee - (branch + 12));
  putHex(branch + 12, '8b4d1c');
  if (corrupt === 'unknown-tail') putHex(branch + 15, '909090909090909090');
  else if (negate) putHex(branch + 15, 'f7d81bc040890133c0');
  else putHex(branch + 15, '890133c0');
  putHex(callee, '33c0c3');

  return bytes;
}

const early2515Base = {
  version: '2.5.3.15',
  mainCount: 703,
  blockSizes: [2856, 52, 28],
  systemVoiceRows: 32,
  scriptNotify570: 383,
  slotImmediates: {
    156: 165,
    262: 257,
    272: 278,
    520: 325,
    571: 386,
    572: 385,
    611: 390,
    690: 403,
  },
};

const early2614Base = {
  version: '2.6.1.14',
  mainCount: 785,
  blockSizes: [2856, 56, 28],
  systemVoiceRows: 32,
  scriptNotify570: 386,
  slotImmediates: {
    156: 166,
    262: 257,
    272: 278,
    520: 328,
    571: 389,
    572: 388,
    611: 393,
    690: 416,
  },
};

const count2622Base = {
  version: '2.6.1.22',
  mainCount: 830,
  blockSizes: [2856, 56, 28],
  systemVoiceRows: 32,
  scriptNotify570: 400,
  slotImmediates: {
    156: 168,
    262: 260,
    272: 281,
    520: 342,
    571: 403,
    572: 402,
    611: 407,
    690: 438,
  },
};

test('PE receiver evidence classifies op 5 completion booleans vs count contracts across early builds', async () => {
  try {
    // 2.5.3.15 (Family 5) with negated op 5 branch -> completion boolean enabled.
    const bytes2515 = peWithStringPlane2Remaining(early2515Base, { rawMessage: 395, negate: true });
    assert.equal(
      extractRuntimeNativeAnchors(bytes2515)?.wrapperEvidence?.cp932RemainingIsComplete,
      true,
    );
    const sel2515 = await selectNativeProfile({
        names: () => ['engine.exe'],
        require: async () => bytes2515,
      }),
      abi2515 = nativeABI(sel2515.profile);
    assert.match(sel2515.profile, /^dynamic-engine-2\.5\.3\.15-/);
    assert.equal(abi2515.text.cp932TaskKind, 47);
    assert.equal(abi2515.text.resourceMessages.cp932RemainingIsComplete, true);
    assert.match(
      abi2515.tables.main.entries[616].evidence,
      /^Own 2\.5\.3\.15 Main616 forwards kind47 raw395: .*completion boolean/,
    );

    // 2.6.1.14 (Family 4) with negated op 5 branch -> completion boolean enabled.
    const bytes2614 = peWithStringPlane2Remaining(early2614Base, { rawMessage: 398, negate: true });
    assert.equal(
      extractRuntimeNativeAnchors(bytes2614)?.wrapperEvidence?.cp932RemainingIsComplete,
      true,
    );
    const sel2614 = await selectNativeProfile({
        names: () => ['engine.exe'],
        require: async () => bytes2614,
      }),
      abi2614 = nativeABI(sel2614.profile);
    assert.match(sel2614.profile, /^dynamic-engine-2\.6\.1\.14-/);
    assert.equal(abi2614.text.resourceMessages.cp932RemainingIsComplete, true);
    assert.match(
      abi2614.tables.main.entries[616].evidence,
      /^Own 2\.6\.1\.14 Main616 forwards kind48 raw398: .*completion boolean/,
    );

    // 2.6.1.22 (Family 4) with non-negated op 5 branch -> explicit false, count contract kept.
    const bytes2622 = peWithStringPlane2Remaining(count2622Base, {
      rawMessage: 412,
      negate: false,
    });
    assert.equal(
      extractRuntimeNativeAnchors(bytes2622)?.wrapperEvidence?.cp932RemainingIsComplete,
      false,
    );
    const sel2622 = await selectNativeProfile({
        names: () => ['engine.exe'],
        require: async () => bytes2622,
      }),
      abi2622 = nativeABI(sel2622.profile);
    assert.match(sel2622.profile, /^dynamic-engine-2\.6\.1\.22-/);
    assert.equal(abi2622.text.resourceMessages.cp932RemainingIsComplete, undefined);
    assert.doesNotMatch(abi2622.tables.main.entries[616].evidence, /completion boolean/);

    // Fail-closed on invalid callee VA or unknown op 5 tail bytes.
    const badCallee = peWithStringPlane2Remaining(early2515Base, {
      rawMessage: 395,
      corrupt: 'bad-callee',
    });
    const unknownTail = peWithStringPlane2Remaining(early2515Base, {
      rawMessage: 395,
      corrupt: 'unknown-tail',
    });
    assert.equal(
      extractRuntimeNativeAnchors(badCallee)?.wrapperEvidence?.cp932RemainingIsComplete,
      undefined,
    );
    assert.equal(
      extractRuntimeNativeAnchors(unknownTail)?.wrapperEvidence?.cp932RemainingIsComplete,
      undefined,
    );

    // Same-version structural 2.5.3.19 PE with verified op 5 receiver evidence enables remainingIsComplete.
    const bytes2519 = peWithStringPlane2Remaining(
      {
        version: '2.5.3.19',
        mainCount: 704,
        blockSizes: [2856, 52, 28],
        scriptNotify570: 383,
      },
      { rawMessage: 395, negate: true },
    );
    const sel2519 = await selectNativeProfile({
      names: () => ['engine.exe'],
      require: async () => bytes2519,
    });
    assert.equal(sel2519.profile, 'utatemeguri-engine-2.5.3.19');
    assert.equal(sel2519.executable.abiObservation.route, 'structural');
    assert.notEqual(
      sel2519.executable.sha256,
      nativeABI('utatemeguri-engine-2.5.3.19').executableSha256,
    );
    assert.equal(
      sel2519.executable.abiObservation.anchors?.wrapperEvidence?.cp932RemainingIsComplete,
      true,
    );
    const world2519 = await dataWorld(
      sel2519.profile,
      {},
      {
        glyphs,
        bootstrapOwner: sel2519,
        storage: { size: async () => null, read: async () => null, write: async () => true },
      },
    );
    try {
      assert.equal(world2519.text.remainingIsComplete, true);
    } finally {
      await world2519.close({ flushFiles: false });
    }
  } finally {
    clearDynamicABIs();
  }
});

test('derived 2.5.3.15 MesWnd2 main:616 negation advances past line-1 wait without softlocking', async () => {
  try {
    const bytes2515 = peWithStringPlane2Remaining(early2515Base, { rawMessage: 395, negate: true }),
      selected = await selectNativeProfile({
        names: () => ['engine.exe'],
        require: async () => bytes2515,
      }),
      world = await dataWorld(
        selected.profile,
        {},
        {
          glyphs,
          bootstrapOwner: selected,
          storage: { size: async () => null, read: async () => null, write: async () => true },
        },
      );
    try {
      assert.equal(world.text.remainingIsComplete, true);

      const id = await world.objects.create({ kind: 47, parent: world.main.id }),
        runtime = await world.text.runtime(),
        config = textConfig(selected.profile, 'cp932', world.configuration),
        view = new DataView(config.buffer);
      view.setUint32(4, 64, true);
      view.setUint32(8, 24, true);
      view.setUint32(112, 10, true);
      runtime.rate = 60;
      const packet = packTextConfiguration(runtime.bindings('cp932'), config, 0, 0, 1),
        m = world.main.machine,
        call = (code, args) => world.runtime.native('main', code, args, m, world.main),
        task = world.objects.objects.get(id).implementation;
      m.bytes(128, packet.length).set(packet);
      await call(612, [id, 128]);
      await task.message([world.main.id, 47, 0, 1]);

      // Simulate MesWnd2.kcs handleMessage case 4 (GCALL 616; LNOT) + sscript wait click handler:
      // If isDrawing is nonzero, click triggers finish (main:617) and stays on current line;
      // once isDrawing is 0, click advances to the next line.
      const isMesWndDrawing = async () => {
        const reply = await call(616, [id]);
        assert.equal(reply.control, 1);
        return reply.value === 0 ? 1 : 0;
      };
      const showLine = async (text) => {
        await call(615, [id]);
        m.writeString(text, 512);
        await call(614, [id, 512]);
        await call(619, [id, 0]);
      };

      let lineIndex = 1;
      await showLine('LINE1');
      assert.equal(await isMesWndDrawing(), 1, 'line 1 starts typing (main:616=0 -> isDrawing=1)');

      const click = async () => {
        if (await isMesWndDrawing()) {
          await call(617, [id]);
          return 'finished-line';
        }
        lineIndex++;
        await showLine(`LINE${lineIndex}`);
        return 'advanced';
      };

      // Click 1 finishes typing line 1; click 2 advances to line 2 (no softlock).
      assert.equal(await click(), 'finished-line');
      assert.equal(lineIndex, 1);
      assert.equal(await isMesWndDrawing(), 0, 'finished line 1 reports main:616=1 -> isDrawing=0');
      assert.equal(await click(), 'advanced');
      assert.equal(lineIndex, 2);
      assert.equal(await isMesWndDrawing(), 1, 'line 2 starts typing');
      assert.equal(await click(), 'finished-line');
      assert.equal(await click(), 'advanced');
      assert.equal(lineIndex, 3);
    } finally {
      await world.close({ flushFiles: false });
    }

    // Contrast: 2.6.1.23 keeps the raw remaining count contract.
    const world23 = await dataWorld('grisaia-jp-engine-2.6.1.23', {}, { glyphs });
    try {
      assert.equal(world23.text.remainingIsComplete, false);
      const id23 = await world23.objects.create({ kind: 48, parent: world23.main.id }),
        rt23 = await world23.text.runtime(),
        cfg23 = textConfig('grisaia-jp-engine-2.6.1.23', 'cp932', world23.configuration),
        v23 = new DataView(cfg23.buffer);
      v23.setUint32(4, 64, true);
      v23.setUint32(8, 24, true);
      v23.setUint32(112, 10, true);
      rt23.rate = 60;
      const pkt23 = packTextConfiguration(rt23.bindings('cp932'), cfg23, 0, 0, 1),
        m23 = world23.main.machine,
        call23 = (code, args) => world23.runtime.native('main', code, args, m23, world23.main);
      m23.bytes(128, pkt23.length).set(pkt23);
      await call23(612, [id23, 128]);
      m23.writeString('LINE1', 512);
      await call23(614, [id23, 512]);
      await call23(619, [id23, 0]);
      const remWhileDrawing = await call23(616, [id23]);
      assert(
        remWhileDrawing.value > 0,
        '2.6.1.23 returns positive pending glyph count while drawing',
      );
      await call23(617, [id23]);
      assert.deepEqual(await call23(616, [id23]), { control: 1, value: 0 });
    } finally {
      await world23.close({ flushFiles: false });
    }
  } finally {
    clearDynamicABIs();
  }
});

test('FES STRING isdraw polling loop inverts early CP932 op 5 completion booleans cleanly', async () => {
  try {
    const fesSource = `#DEFINE
STRING msg
#OBJECT SIZE
msg 64,24
#START
$11=-99
msg disp 1
msg layout frame 10
msg str ABC
msg draw
wait 1
msg isdraw
$10=\\0
#WAIT_LOOP
wait 1
msg isdraw
if (\\0!=0) next WAIT_LOOP
$11=\\0
$12=1
next DONE
#DONE
break
#FINISH
msg skip
next WAIT_LOOP
`;

    const bytes2515 = peWithStringPlane2Remaining(early2515Base, { rawMessage: 395, negate: true }),
      sel2515 = await selectNativeProfile({
        names: () => ['engine.exe'],
        require: async () => bytes2515,
      }),
      bytes2614 = peWithStringPlane2Remaining(early2614Base, { rawMessage: 398, negate: true }),
      sel2614 = await selectNativeProfile({
        names: () => ['engine.exe'],
        require: async () => bytes2614,
      });

    const cases = [
      {
        label: 'derived 2.5.3.15',
        profile: sel2515.profile,
        bootstrapOwner: sel2515,
        expectCompleteBool: true,
      },
      {
        label: 'derived 2.6.1.14',
        profile: sel2614.profile,
        bootstrapOwner: sel2614,
        expectCompleteBool: true,
      },
      {
        label: 'utatemeguri 2.5.3.19',
        profile: 'utatemeguri-engine-2.5.3.19',
        bootstrapOwner: null,
        expectCompleteBool: true,
      },
      {
        label: 'grisaia 2.6.1.23',
        profile: 'grisaia-jp-engine-2.6.1.23',
        bootstrapOwner: null,
        expectCompleteBool: false,
      },
      {
        label: 'sdk 2.6.1.74',
        profile: 'sdk-4.01-engine-2.6.1.74',
        bootstrapOwner: null,
        expectCompleteBool: false,
      },
    ];

    for (const entry of cases) {
      const world = await defaultFESWorld(
        entry.profile,
        { 'screen.fes': new TextEncoder().encode(fesSource) },
        entry.bootstrapOwner
          ? {
              bootstrapOwner: entry.bootstrapOwner,
              storage: { size: async () => null, read: async () => null, write: async () => true },
            }
          : {},
      );
      try {
        assert.equal(world.text.remainingIsComplete, entry.expectCompleteBool, entry.label);
        (await world.text.runtime()).rate = 60;

        const { task, instance } = await loadDefaultFES(world);
        // Advance until #START runs `frame 1`, records $10 = isdraw, and blocks on `wait msg`.
        for (let i = 0; i < 4; i++) await world.tick();

        const drawingVal = instance.global(10);
        if (entry.expectCompleteBool) {
          assert.equal(
            drawingVal,
            1,
            `${entry.label}: isdraw must invert op 5 completion 0 -> 1 while drawing`,
          );
        } else {
          assert(drawingVal > 0, `${entry.label}: isdraw must report positive remaining count`);
        }
        assert.equal(
          instance.global(12),
          0,
          `${entry.label}: wait msg must stay blocked while text is drawing`,
        );

        // Finish text via `msg skip`, then step frames until `wait msg` completes into #DONE.
        await task.player.notify('FINISH');
        for (let i = 0; i < 6; i++) await world.tick();

        assert.equal(
          instance.global(12),
          1,
          `${entry.label}: wait msg must complete cleanly after text finishes`,
        );
        assert.equal(
          instance.global(11),
          0,
          `${entry.label}: isdraw must return 0 once text is complete`,
        );
      } finally {
        await world.close({ flushFiles: false });
      }
    }
  } finally {
    clearDynamicABIs();
  }
});
