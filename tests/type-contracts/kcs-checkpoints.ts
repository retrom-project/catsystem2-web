// SPDX-License-Identifier: MPL-2.0
// The same APIs create/consume these states in ordinary runtime checkpoints.
import { KCSScheduler } from '../../src/kcs/scheduler.mjs';
import { KCSMachine } from '../../src/kcs/vm.mjs';
import type { KCSNativeIO, KCSSettledIOCheckpoint, KCSTask } from '../../types/kcs.d.ts';

declare const scheduler: KCSScheduler;
declare const machine: KCSMachine;
declare const liveIO: KCSNativeIO;
declare const program: Parameters<KCSScheduler['add']>[0];
const added = scheduler.add(program, {
  name: 'sample.kcs',
  abi: 'main',
  context: { bank: 7 },
  parent: null,
  priority: -1,
  id: 0,
});
added.defaultSharedBinding.bytes().subarray(0);
const child = scheduler.add(program, { abi: 'generic', parent: added.id });
child.defaultSharedBinding = { bytes: () => new Uint8Array() };
const spawned: Promise<KCSTask> = scheduler.spawn('child.kcs', {
  abi: 'main',
  context: { parent: added.id },
  parent: added.id,
  priority: 1,
  id: 2,
});
spawned.then((task) => task.defaultSharedBinding.bytes().byteLength);
// @ts-expect-error The ABI is required when creating a named task.
scheduler.add(program, { name: 'no-abi.kcs' });
// @ts-expect-error Parent identities are numeric or null.
scheduler.spawn('child.kcs', { abi: 'main', parent: 'parent' });
const saved = scheduler.snapshot();
scheduler.restore(saved);
// @ts-expect-error Live shared providers are not checkpoint task fields.
saved.tasks[0].defaultSharedBinding;
machine.restore(saved.tasks[0].machine);
saved.tasks[0].context.extended = new Map([[1, new Set([2n])]]);
saved.tasks[0].machine.waiting = { kind: 'message', address: 4, native: 71 };
saved.tasks[0].io = {
  pc: 4,
  native: 71,
  ready: true,
  reply: { control: 2 },
  error: null,
};
// Restored settled I/O has no pending host promise.
const restoredIO: KCSNativeIO = {
  pc: 4,
  native: 71,
  ready: true,
  reply: { control: 2 },
  error: null,
};
const failedIO: KCSSettledIOCheckpoint = {
  pc: 4,
  native: 71,
  ready: true,
  reply: null,
  error: 'read failed',
};
saved.tasks[0].io = failedIO;
void restoredIO;
// @ts-expect-error Scheduler checkpoints retain the ABI table vocabulary.
saved.tasks[0].abi = 'unregistered-table';
// @ts-expect-error A VM memory image is bytes, not text.
saved.tasks[0].machine.memory = 'not bytes';
// @ts-expect-error A suspended result needs an actual reply, not pending I/O.
saved.tasks[0].io.reply = Promise.resolve({ control: 1, value: 7 });
// @ts-expect-error Live I/O readiness and Error objects are not persisted state.
saved.tasks[0].io = liveIO;
// @ts-expect-error A checkpoint cannot smuggle an I/O promise into its envelope.
saved.tasks[0].io = { ...failedIO, promise: Promise.resolve() };
// @ts-expect-error Restore consumes a complete scheduler state, with numeric frame.
scheduler.restore({ frame: 'not a frame' });
// @ts-expect-error Machine restore consumes the actual typed memory/allocation state.
machine.restore({ memory: 'not bytes' });
const task = scheduler.tasks.get(1);
if (task) {
  // @ts-expect-error Actual scheduler tasks retain readonly identity at call sites.
  task.id = 2;
  // @ts-expect-error Task lifecycle is the scheduler's finite status vocabulary.
  task.status = 'alive';
}
