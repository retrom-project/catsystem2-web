// SPDX-License-Identifier: MPL-2.0
export function textCodepageBytes(
  entries = [
    [0x925a, 0x6d77],
    [0x927c, 0x97ff],
    [0x8983, 0x5742],
  ],
) {
  const bytes = new Uint8Array(131072),
    view = new DataView(bytes.buffer);
  for (let code = 0; code < 128; code++) view.setUint16(code * 2, code, true);
  for (const [code, character] of entries) view.setUint16(code * 2, character, true);
  return bytes;
}
