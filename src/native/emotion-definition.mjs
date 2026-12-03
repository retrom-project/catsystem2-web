// SPDX-License-Identifier: MPL-2.0
// Script-owned emotion configuration. This is independent of the M2 model driver.
import { nativeReply } from '../kcs/vm.mjs';
import { nativeABI } from './abi/index.mjs';
import { nativeDataFormat, nativeDataMapped } from './data-text.mjs';
import { decodeNativeCP932, encodeNativeCP932 } from './cp932.mjs';
import { parseNativeXML, findNativeXML } from './xml.mjs';
import { parseNativeInteger } from './standard.mjs';

const empty = () => ({ textureScale: 100, sizes: [], characters: [], emotions: [], stop: '' });
const child = (root, ...path) => findNativeXML(root, path.join('/'));
const text = (root, ...path) => child(root, ...path)?.text ?? '';
const integer = (root, fallback, ...path) => {
  const node = child(root, ...path);
  return node ? parseNativeInteger(node.text) | 0 : fallback;
};
// The original performs each multiplication in a signed 32-bit register before
// truncating its signed division, including the intermediate texture scale.
const percent = (left, right) => Math.trunc(Math.imul(left, right) / 100) | 0;
const numbered = (prefix, n) => prefix + String(n).padStart(2, '0');

export async function loadEmotionDefinition(read, previous = empty(), encoding) {
  const state = { ...empty(), textureScale: previous.textureScale, stop: previous.stop };
  const parse = async (name) => {
    const bytes = await read(name);
    if (!bytes) return null;
    try {
      return parseNativeXML(bytes, encoding);
    } catch {
      return null;
    }
  };
  const root = await parse('config.int/emodef.xml');
  if (!root) return state;
  for (let n = 1; ; n++) {
    const path = ['size', numbered('s', n)];
    if (!child(root, ...path, 'prefix')) break;
    state.sizes.push({
      id: integer(root, 100, ...path, 'id'),
      prefix: text(root, ...path, 'prefix'),
      scale: integer(root, 100, ...path, 'scale'),
    });
  }
  state.textureScale = integer(root, 100, 'size', 'texscale');
  for (let n = 1; ; n++) {
    const path = ['ch', numbered('c', n)],
      id = integer(root, -1, ...path, 'id');
    if (id === -1) break;
    const character = { id, poses: [] };
    for (let p = 1; ; p++) {
      const posePath = [...path, numbered('p', p)],
        poseID = integer(root, -1, ...posePath, 'id');
      if (poseID === -1) break;
      const pose = { id: poseID, emotions: [] },
        table = text(root, ...posePath, 'table');
      const document = table ? await parse('config.int/' + table) : null;
      if (document)
        for (let e = 1; ; e++) {
          const emotion = numbered('em', e),
            emotionID = integer(document, -1, emotion, 'id');
          if (emotionID === -1) break;
          pose.emotions.push({
            id: emotionID,
            name: text(document, emotion, 'name'),
            x: integer(document, 0, emotion, 'offset', 'x'),
            y: integer(document, 0, emotion, 'offset', 'y'),
            scale: integer(document, 100, emotion, 'scale'),
          });
        }
      character.poses.push(pose);
    }
    state.characters.push(character);
  }
  state.stop = text(root, 'emocon', 'stop', 'label');
  for (let n = 1; ; n++) {
    const path = ['emocon', numbered('em', n)],
      id = integer(root, -1, ...path, 'id');
    if (id === -1) break;
    state.emotions.push({
      id,
      name: text(root, ...path, 'name'),
      label: text(root, ...path, 'label'),
      x: integer(root, 100, ...path, 'pos', 'x'),
      y: integer(root, 100, ...path, 'pos', 'y'),
      scale: integer(root, -1, ...path, 'scale'),
      half: integer(root, 0, ...path, 'tex', 'half'),
      large: text(root, ...path, 'tex', 'l'),
      small: text(root, ...path, 'tex', 's'),
    });
  }
  return state;
}

export function resolveEmotionDefinition(state, name, sizeID, x, y) {
  const size = state.sizes.find((row) => row.id === (sizeID | 0)),
    emotion = state.emotions.find((row) => row.name === name);
  if (!size || !emotion) return null;
  const scale = percent(emotion.scale, percent(size.scale, state.textureScale)),
    half = scale < 50 && emotion.half !== 0;
  return {
    x: percent(size.scale, (x + emotion.x) | 0),
    y: percent(size.scale, (y + emotion.y) | 0),
    scale: half ? (scale * 2) | 0 : scale,
    texture: half ? emotion.small : emotion.large,
  };
}

export function installNativeEmotionDefinitions(world) {
  for (let id = 1055; id <= 1061; id++) {
    // Unknown builds retain the ABI's existing guard; a table position alone
    // does not enable these implementations.
    if (!nativeABI(world.profile).tables.main.entries[id]?.name?.startsWith('emodef.')) continue;
    world.runtime.register('main', id, async (args, machine, task) => {
      const state = task.context.emotionDefinition ?? empty(),
        write = (at, value, required = false) => {
          if (!nativeDataMapped(machine, at)) {
            if (required)
              throw new RangeError('Emotion definition requires a mapped output string');
            return;
          }
          machine.writeStringBytes(encodeNativeCP932(value), at);
        };
      if (id === 1055) {
        // The parsed tables belong to this Script, and their plain owned data
        // is retained by its existing context checkpoint and dropped on close.
        task.context.emotionDefinition = await loadEmotionDefinition(
          (name) => world.game.read(name),
          state,
          nativeABI(world.profile).xmlEncoding,
        );
      } else if (id === 1056) {
        const formatted = nativeDataFormat(args, machine, world.runtime.services, 0);
        if (formatted === null) throw new RangeError('Emotion definition requires a mapped name');
        const result = resolveEmotionDefinition(
          state,
          decodeNativeCP932(formatted),
          args[1],
          args[2],
          args[3],
        );
        machine.store(args[4], result?.x ?? 0);
        machine.store(args[5], result?.y ?? 0);
        // A failed lookup leaves the caller's scale word untouched.
        if (result) machine.store(args[6], result.scale);
        write(args[7], result?.texture ?? 'dummy', true);
      } else if (id === 1057) return nativeReply(1, state.emotions.length);
      else if (id === 1058 || id === 1059)
        write(args[1], state.emotions[args[0] >>> 0]?.[id === 1058 ? 'name' : 'label'] ?? '');
      else if (id === 1060) write(args[0], state.stop);
      else {
        const emotion = state.characters
          .find((row) => row.id === (args[0] | 0))
          ?.poses.find((row) => row.id === (args[1] | 0))
          ?.emotions.find((row) => row.id === (args[2] | 0));
        machine.store(args[3], emotion?.x ?? 0);
        machine.store(args[4], emotion?.y ?? 0);
      }
      return nativeReply(2);
    });
  }
}
