// SPDX-License-Identifier: MPL-2.0
// Authored structural PE fixture; it establishes no native semantic evidence.
export function structuredTestPE({
  version = '2.6.1.74',
  mainCount = 1012,
  blockSizes = [5628, 60, 28],
  scriptNotify570 = 437,
  utf8Marker = false,
  wrapperName = null,
  markers = [],
  slotImmediates = {},
  systemVoiceRows = null,
  sysplayDisp = null,
  queryDisp = null,
  utf8FromCP932At1063 = false,
  nativeSendWrappers = {},
  drawValueReceiver = false,
} = {}) {
  const imageBase = 0x100000,
    textRva = 0x1000,
    textRaw = 0x400,
    textSize = 0x800,
    dataRva = 0x2000,
    dataRaw = 0xc00,
    dataSize = 0x2000,
    rsrcRva = 0x4000,
    rsrcRaw = 0x2c00,
    rsrcSize = 0x200,
    bytes = new Uint8Array(rsrcRaw + rsrcSize),
    view = new DataView(bytes.buffer),
    u16 = (at, v) => view.setUint16(at, v, true),
    u32 = (at, v) => view.setUint32(at, v, true),
    i32 = (at, v) => view.setInt32(at, v, true),
    ascii = (at, text) => {
      for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i);
    };
  ascii(0, 'MZ');
  u32(0x3c, 0x80);
  ascii(0x80, 'PE\0\0');
  const sectionCount = wrapperName ? 4 : 3;
  u16(0x80 + 6, sectionCount);
  u16(0x80 + 20, 224);
  const opt = 0x80 + 24;
  u16(opt, 0x10b);
  u32(opt + 28, imageBase);
  u32(opt + 96 + 16, rsrcRva);
  u32(opt + 96 + 20, rsrcSize);
  const writeSec = (idx, name, vsize, rva, rsize, roff, flags) => {
    const at = opt + 224 + idx * 40;
    ascii(at, name);
    u32(at + 8, vsize);
    u32(at + 12, rva);
    u32(at + 16, rsize);
    u32(at + 20, roff);
    u32(at + 36, flags);
  };
  writeSec(0, '.text', textSize, textRva, textSize, textRaw, 0x60000020);
  writeSec(1, '.data', dataSize, dataRva, dataSize, dataRaw, 0xc0000040);
  writeSec(2, '.rsrc', rsrcSize, rsrcRva, rsrcSize, rsrcRaw, 0x40000040);
  if (wrapperName) writeSec(3, wrapperName, 0x100, 0x5000, 0, rsrcRaw + rsrcSize, 0x40000040);
  // Default dummy handler at .text + 0x10: ret 0x10
  const defaultHandlerVA = imageBase + textRva + 0x10;
  bytes.set([0xc2, 0x10, 0x00], textRaw + 0x10);
  // Slot 360 handler at .text + 0x40: push b0; push b1; push b2; ret 0x10
  const handler360VA = imageBase + textRva + 0x40;
  let p = textRaw + 0x40;
  for (const sz of blockSizes) {
    if (sz <= 127) {
      bytes[p++] = 0x6a;
      bytes[p++] = sz;
    } else {
      bytes[p++] = 0x68;
      u32(p, sz);
      p += 4;
    }
  }
  bytes.set([0xc2, 0x10, 0x00], p);
  // Slot 570 handler at .text + 0x80: push notify; ret 0x10
  const handler570VA = imageBase + textRva + 0x80;
  p = textRaw + 0x80;
  bytes[p++] = 0x68;
  u32(p, scriptNotify570);
  p += 4;
  bytes.set([0xc2, 0x10, 0x00], p);
  // Write 4 NULL-terminated tables in .data: main (at +0), generic (45, at +0x1200), p1 (44, at +0x1400), p2 (51, at +0x1400 + 184)
  for (let i = 0; i < mainCount; i++) u32(dataRaw + i * 4, defaultHandlerVA);
  if (360 < mainCount) u32(dataRaw + 360 * 4, handler360VA);
  if (570 < mainCount) u32(dataRaw + 570 * 4, handler570VA);
  let stubCursor = 0xc0;
  const emitSlot = (slot, writer) => {
    if (slot >= mainCount) return;
    const va = imageBase + textRva + stubCursor;
    u32(dataRaw + slot * 4, va);
    const next = writer(textRaw + stubCursor);
    stubCursor = (next - textRaw + 15) & ~15;
  };
  for (const [slotText, imm] of Object.entries(slotImmediates)) {
    const slot = Number(slotText);
    emitSlot(slot, (at) => {
      bytes[at] = 0x68;
      u32(at + 1, imm);
      bytes.set([0xc2, 0x10, 0x00], at + 5);
      return at + 8;
    });
  }
  if (systemVoiceRows !== null) {
    emitSlot(583, (at) => {
      bytes.set([0x83, 0xf8, systemVoiceRows, 0xc2, 0x10, 0x00], at);
      return at + 6;
    });
  }
  if (sysplayDisp !== null) {
    emitSlot(582, (at) => {
      // mov eax, [ecx + eax*4 + disp32]; ret 0x10
      bytes.set([0x8b, 0x84, 0x81], at);
      i32(at + 3, sysplayDisp);
      bytes.set([0xc2, 0x10, 0x00], at + 7);
      return at + 10;
    });
  }
  if (queryDisp !== null) {
    emitSlot(589, (at) => {
      // mov eax, [ecx + disp32]; mov edx, [ecx + disp32 + 4]; ret 0x10
      bytes.set([0x8b, 0x81], at);
      i32(at + 2, queryDisp);
      bytes.set([0x8b, 0x91], at + 6);
      i32(at + 8, queryDisp + 4);
      bytes.set([0xc2, 0x10, 0x00], at + 12);
      return at + 15;
    });
  }
  if (utf8FromCP932At1063 && mainCount > 1063) {
    emitSlot(1063, (at) => {
      // mov ecx, [esp+4]; push 0x100; nop pad to 48 bytes; ret 0x10
      bytes.set([0x8b, 0x4c, 0x24, 0x04, 0x68], at);
      u32(at + 5, 0x100);
      bytes.set([0xc2, 0x10, 0x00], at + 9);
      return at + 52;
    });
  }
  const putHex = (at, text) =>
    bytes.set(
      Uint8Array.from(text.match(/../g), (word) => parseInt(word, 16)),
      at,
    );
  for (const [slotText, [message, words]] of Object.entries(nativeSendWrappers)) {
    emitSlot(Number(slotText), (at) => {
      const prefix =
        '8b4c24088d442408508b4424106a008b11' + (words === 2 ? 'ff70046a00' : '6a006a00') + '68';
      putHex(at, prefix);
      u32(at + prefix.length / 2, message);
      putHex(at + prefix.length / 2 + 4, 'ff30ff7104ff5210b802000000c21000');
      return at + prefix.length / 2 + 4 + 16;
    });
  }
  if (drawValueReceiver) {
    const type = dataRaw + 0x1d00,
      locator = dataRaw + 0x1d40,
      vtable = dataRaw + 0x1d60,
      receiver = textRaw + 0x400,
      branch = textRaw + 0x500,
      zero = textRaw + 0x550,
      table = textRaw + 0x600,
      dataVA = (raw) => imageBase + dataRva + raw - dataRaw,
      codeVA = (raw) => imageBase + textRva + raw - textRaw;
    ascii(type + 8, '.?AVkcTaskImageList@@\0');
    u32(locator + 12, dataVA(type));
    u32(vtable, dataVA(locator));
    for (let i = 0; i < 8; i++)
      u32(vtable + 4 + i * 4, i === 7 ? codeVA(receiver) : defaultHandlerVA);
    putHex(receiver, '8bd98b75148b450c05e2feffff83f8210f8700000000ff2485');
    u32(receiver + 25, codeVA(table));
    putHex(branch, '89b38000000089737c85f60f8400000000c783900000000100000033c0e900000000');
    i32(branch + 13, zero - branch - 17);
    if (drawValueReceiver === 'wrong-field') bytes[branch + 20] = 0x94;
    putHex(zero, '33c0e900000000');
    if (drawValueReceiver === 'wrong-zero-branch') bytes[zero] = 0x90;
    i32(zero + 3, 0x20 - 7);
    i32(branch + 30, zero + 0x20 - branch - 34);
    putHex(zero + 0x20, 'c21800');
    for (let i = 0; i < 34; i++) u32(table + i * 4, codeVA(i === 6 ? branch : zero));
  }
  u32(dataRaw + mainCount * 4, 0);
  for (let i = 0; i < 45; i++) u32(dataRaw + 0x1200 + i * 4, defaultHandlerVA);
  u32(dataRaw + 0x1200 + 45 * 4, 0);
  for (let i = 0; i < 44; i++) u32(dataRaw + 0x1400 + i * 4, defaultHandlerVA);
  u32(dataRaw + 0x1400 + 44 * 4, 0);
  for (let i = 0; i < 51; i++) u32(dataRaw + 0x1400 + 184 + i * 4, defaultHandlerVA);
  u32(dataRaw + 0x1400 + 184 + 51 * 4, 0);
  let markerAt = dataRaw + 0x1c00;
  for (const marker of [...(utf8Marker ? ['STRING8'] : []), ...markers]) {
    ascii(markerAt, `${marker}\0`);
    markerAt += marker.length + 1;
  }
  // Write VS_VERSION_INFO in .rsrc
  for (const [at, id, target] of [
    [0, 16, 0x80000018],
    [24, 1, 0x80000030],
    [48, 0, 72],
  ]) {
    u16(rsrcRaw + at + 14, 1);
    u32(rsrcRaw + at + 16, id);
    u32(rsrcRaw + at + 20, target);
  }
  u32(rsrcRaw + 72, rsrcRva + 88);
  u32(rsrcRaw + 76, 92);
  u16(rsrcRaw + 88, 92);
  u16(rsrcRaw + 90, 52);
  Array.from('VS_VERSION_INFO').forEach((ch, idx) => u16(rsrcRaw + 94 + idx * 2, ch.charCodeAt(0)));
  u32(rsrcRaw + 128, 0xfeef04bd);
  u32(rsrcRaw + 132, 0x10000);
  const [a, b, c, d] = version.split('.').map(Number);
  u32(rsrcRaw + 136, (a << 16) | b);
  u32(rsrcRaw + 140, (c << 16) | d);
  return bytes;
}
