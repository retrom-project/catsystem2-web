// SPDX-License-Identifier: MPL-2.0
// @ts-check
/** @typedef {import('../../types/kcs.d.ts').KCSMachineCheckpoint} KCSMachineCheckpoint */
/** @typedef {import('../../types/kcs.d.ts').KCSSchedulerCheckpoint} KCSSchedulerCheckpoint */

/**
 * @param {KCSMachineCheckpoint} machine
 * @returns {KCSMachineCheckpoint}
 */
export function snapshotKCSMachine(machine) {
  return {
    memory: machine.memory.slice(),
    memoryID: machine.memoryID,
    blocks: machine.blocks.map((block) => block.slice()),
    blockIDs: machine.blockIDs,
    nextBlockID: machine.nextBlockID,
    pc: machine.pc,
    sp: machine.sp,
    floor: machine.floor,
    fp: machine.fp,
    depth: machine.depth,
    switchValue: machine.switchValue,
    halted: machine.halted,
    suspended: machine.suspended,
    waiting: structuredClone(machine.waiting),
    steps: machine.steps,
    debug: structuredClone(machine.debug),
    executionMode: machine.executionMode,
    debugBreakPC: machine.debugBreakPC,
    debugHook: machine.debugHook,
  };
}

/**
 * @param {{
 *   running: boolean;
 *   frame: number;
 *   nextID: number;
 *   nextEvent: number;
 *   shared: Uint8Array;
 *   events: import('../../types/kcs.d.ts').KCSEvent[];
 *   tasks: ReadonlyMap<number, import('../../types/kcs.d.ts').KCSTask>;
 * }} scheduler
 * @returns {KCSSchedulerCheckpoint}
 */
export function snapshotKCSScheduler(scheduler) {
  if (scheduler.running || [...scheduler.tasks.values()].some((task) => task.io && !task.io.ready))
    throw new Error('KCS checkpoint requires settled, serialized I/O');
  return {
    frame: scheduler.frame,
    nextID: scheduler.nextID,
    nextEvent: scheduler.nextEvent,
    shared: scheduler.shared.slice(),
    events: structuredClone(scheduler.events),
    tasks: [...scheduler.tasks.values()].map((task) => ({
      id: task.id,
      name: task.name,
      abi: task.abi,
      context: structuredClone(task.context),
      parent: task.parent,
      priority: task.priority,
      status: task.status,
      createdFrame: task.createdFrame,
      finishedFrame: task.finishedFrame,
      error: task.error,
      messages: structuredClone(task.messages),
      io: task.io
        ? {
            pc: task.io.pc,
            native: task.io.native,
            ready: true,
            reply: structuredClone(task.io.reply),
            error: task.io.error ? task.io.error.message : null,
          }
        : null,
      machine: task.machine.snapshot(),
    })),
  };
}
