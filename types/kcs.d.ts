// SPDX-License-Identifier: MPL-2.0
import type { NativeTableName } from './abi.d.ts';
import type { NativeReply, NativeVMTask } from './engine.d.ts';

export interface KCSDebugCheckpoint {
  file: string;
  line: number;
  sourceInitialized: boolean;
  functions: number[];
  locals: number[];
  scopes: number[];
}

export interface KCSMachineCheckpoint {
  memory: Uint8Array;
  memoryID: number;
  blocks: Uint8Array[];
  blockIDs: number[];
  nextBlockID: number;
  pc: number;
  sp: number;
  floor: number;
  fp: number;
  depth: number;
  switchValue: number;
  halted: boolean;
  suspended: boolean;
  // Native wait payloads retain their existing extension boundary. Graph
  // serialization and the scheduler validate them at runtime.
  waiting: unknown;
  steps: number;
  debug: KCSDebugCheckpoint;
  executionMode: number;
  debugBreakPC: number;
  debugHook: number;
}

export type KCSTaskStatus =
  | 'ready'
  | 'waiting'
  | 'yielded'
  | 'stopped'
  | 'finished'
  | 'cancelled'
  | 'failed';

export interface KCSEvent {
  sequence: number;
  type: string;
  value: unknown;
  target: number | null;
  frame: number;
}

export interface KCSNativeIO {
  pc: number;
  native: number;
  ready: boolean;
  reply: NativeReply | null;
  error: Error | null;
  promise?: Promise<void> | null;
}

export interface KCSTaskOptions {
  name?: string;
  abi: NativeTableName;
  context?: Record<string, unknown>;
  parent?: number | null;
  priority?: number;
  id?: number;
}

export interface KCSTask extends NativeVMTask {
  defaultSharedBinding: { bytes(): Uint8Array };
  priority: number;
  createdFrame: number;
  finishedFrame: number | null;
  status: KCSTaskStatus;
  io: KCSNativeIO | null;
  error: string | null;
  messages: number[][];
}

export interface KCSSettledIOCheckpoint {
  pc: number;
  native: number;
  ready: true;
  reply: NativeReply | null;
  error: string | null;
}

export interface KCSTaskCheckpoint {
  id: number;
  name: string;
  abi: NativeTableName;
  context: Record<string, unknown>;
  parent: number | null;
  priority: number;
  status: KCSTaskStatus;
  createdFrame: number;
  finishedFrame: number | null;
  error: string | null;
  messages: number[][];
  io: KCSSettledIOCheckpoint | null;
  machine: KCSMachineCheckpoint;
}

export interface KCSSchedulerCheckpoint {
  frame: number;
  nextID: number;
  nextEvent: number;
  shared: Uint8Array;
  events: KCSEvent[];
  tasks: KCSTaskCheckpoint[];
}
