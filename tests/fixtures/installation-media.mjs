// SPDX-License-Identifier: MPL-2.0
// Public authored installed/installer inputs, including an executable KCS story reader.
import { ascii, kcsProgram, u32 } from '../helpers.mjs';
import { encodeCP932 } from '../../src/kcs/strings.mjs';

export const installationStartup = ascii(
  '<?xml version="1.0" encoding="utf-8"?><document><SCRIPT><start>main.kcs</start></SCRIPT><INT><int00><name>scene</name><int>scene.int</int><dir>scene</dir><ext>cst</ext></int00><int01><name>kcs</name><int>kcs.int</int><dir>kcs</dir><ext>kcs</ext></int01></INT></document>',
);
export function installedScene(text) {
  const first = [1, 0x20, ...encodeCP932(text), 0],
    next = [1, 0x20, ...encodeCP932(`continued ${text}`), 0],
    body = Uint8Array.from([
      ...[16 + first.length + next.length, 1, 8, 16, 2, 0, 0, first.length].flatMap(u32),
      ...first,
      ...next,
    ]);
  return Uint8Array.from([...ascii('CatScene'), ...u32(0), ...u32(body.length), ...body]);
}
export const installedStoryMain = kcsProgram(
  [
    [43, 323, 0],
    [38, 64],
    [37, [0x13, 64]],
    [37, 256],
    [43, 325, 8],
    [38, 68],
    [37, [0x13, 64]],
    [37, 512],
    [37, 0],
    [37, 0],
    [43, 327, 16],
    [38, 72],
    [43, 0x41, 0],
    [37, [0x13, 64]],
    [37, 1024],
    [37, 0],
    [37, 1],
    [43, 327, 16],
    [38, 76],
    [43, 0x41, 0],
    [59],
  ],
  [[256, 'start.cst']],
);
