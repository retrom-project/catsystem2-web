// SPDX-License-Identifier: MPL-2.0
// KCS main:1014..1017 forward Effekseer task load, unload, play, and stop messages.
import { nativeABI } from './abi/index.mjs';
import { nativeReply } from '../kcs/vm.mjs';
import { nativeDataArgument } from './data-text.mjs';

export const NATIVE_EFFEKSEER_IDS = Object.freeze([0x3f6, 0x3f7, 0x3f8, 0x3f9]);
const argumentCounts = new Map([
  [0x3f6, 2],
  [0x3f7, 1],
  [0x3f8, 2],
  [0x3f9, 1],
]);

export function installNativeEffekseerCommands(world) {
  const abi = nativeABI(world.profile);
  if (!abi.capabilities.effekseerTask) return;
  for (const id of NATIVE_EFFEKSEER_IDS) {
    if (abi.tables.main.entries[id]?.status === 'unknown') continue;
    const expected = argumentCounts.get(id);
    world.runtime.register('main', id, async (args, machine, task) => {
      if (args.length !== expected)
        throw new Error(`Effekseer native 0x${id.toString(16)} expects ${expected} arguments`);
      const targetWord = nativeDataArgument(args, machine, 0);
      if (targetWord) {
        const target = world.resolveTaskID(targetWord, task.id);
        if (target !== null && world.objects.objects.has(target)) {
          if (id === 0x3f6) {
            const filename = world.runtime.services.format(
              nativeDataArgument(args, machine, 1),
              machine,
            );
            await world.sendEngine(target, task.id, 569, 0, 0, {
              flags: 0,
              payload: { string: () => filename },
            });
          } else if (id === 0x3f7) {
            await world.sendEngine(target, task.id, 570, 0, 0, { flags: 0 });
          } else if (id === 0x3f8) {
            const param = nativeDataArgument(args, machine, 1);
            await world.withExecutor(world.effekseer.frameExecutor, (executorEntry) =>
              world.sendEngine(target, task.id, 571, 0, param, { flags: 0, executorEntry }),
            );
          } else if (id === 0x3f9) {
            await world.sendEngine(target, task.id, 572, 0, 0, { flags: 0 });
          }
        }
      }
      return nativeReply(2);
    });
  }
}
