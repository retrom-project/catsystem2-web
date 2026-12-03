// SPDX-License-Identifier: MPL-2.0
// Checked by the normal typecheck command; this module is never executed.
import { nativeReply, KCSMachine } from '../../src/kcs/vm.mjs';
import { NativeRuntime } from '../../src/native/runtime.mjs';
import type { NativeReply, NativeHandler } from '../../types/engine.d.ts';

declare const runtime: NativeRuntime;
declare const machine: KCSMachine;
declare const script: ConstructorParameters<typeof KCSMachine>[0];

nativeReply(1, 7);
nativeReply(3, -1);
nativeReply(2);
nativeReply(4, undefined, { kind: 'message', address: 64 });
const result: NativeReply = { control: 1, value: 7 };
const noResult: NativeReply = { control: 2 };
if (result.control === 1) result.value.toFixed();
runtime.register('main', 1, () => result);
runtime.register('generic', 1, async () => noResult);
new KCSMachine(script, { native: () => result });

// @ts-expect-error Result controls require a value.
const missingResult: NativeReply = { control: 1 };
// @ts-expect-error Void controls cannot carry a result.
const voidResult: NativeReply = { control: 2, value: 7 };
// @ts-expect-error Native control codes are the ABI's finite set.
const invalidControl: NativeReply = { control: 9, value: 7 };
// @ts-expect-error Result native factory calls require a value.
nativeReply(1);
// @ts-expect-error Void native factory calls reject a value.
nativeReply(2, 7);
// @ts-expect-error Unknown controls cannot enter the factory.
nativeReply(9, 7);
// @ts-expect-error Registered result handlers must initialize their value.
runtime.register('main', 1, () => ({ control: 1 }));
// @ts-expect-error Registration uses the existing ABI table vocabulary.
runtime.register('unregistered-table', 1, () => ({ control: 2 }));
// @ts-expect-error The VM consumes immediate replies; the scheduler owns async I/O.
new KCSMachine(script, { native: async () => result });
// @ts-expect-error The actual VM completion consumer rejects an incomplete reply.
machine.completeNative({ control: 1 }, 0, 0, 0, { id: 1 });
const invalidHandler: NativeHandler = (_args, _machine, task) => {
  // @ts-expect-error A native task identity is not mutable from a handler.
  task.id = 2;
  return noResult;
};
void [missingResult, voidResult, invalidControl, invalidHandler];
