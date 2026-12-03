// SPDX-License-Identifier: MPL-2.0
// Shared public-lifecycle probe for shipped PPI identities. Original code runs
// only in the existing quarantined oracle; production definitions are pure JS.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { NativePPIRuntime } from './ppi-native-original.mjs';
import { loadUnicorn } from './ppi-backend.mjs';
import { PE32Process } from './ppi-pe32.mjs';
import { capturePPIFrame } from './plugin-frames.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';

export const ppiDigest = (value) => createHash('sha256').update(value).digest('hex');
export function ppiProbeState(instance, entry, readPrivate) {
  return {
    ...capturePPIFrame(instance, entry),
    calls: [...instance.calls].sort(([a], [b]) => a - b),
    privateState: readPrivate(instance),
  };
}
export function ppiProbeFingerprint(state) {
  return {
    entry: state.entry,
    frame: state.frame,
    stateSHA256: ppiDigest(JSON.stringify(state)),
  };
}
export function ppiProbeAction(instance, action) {
  if (action.registers) instance.setRegisters(action.registers);
  if (action.attachment) {
    const provider = () => action.attachment;
    instance.options.attachment = provider;
    // The original oracle caches its external provider at construction.
    if (typeof instance.attachment === 'function') instance.attachment = provider;
  }
  if (action.stop) instance.stop();
  else if (action.start) instance.start();
  else instance.update(action.frame);
  return action.stop ? 'Stop' : action.start ? 'Init' : 'Exec';
}
export async function openPPIProbe(bytes, options, seeds = [1, 2]) {
  const owner = new PE32Process(await loadUnicorn());
  owner.cpu.reg_write_i32(owner.uc.X86_REG_FPCW, 0x7f);
  let runtime;
  try {
    runtime = await NativePPIRuntime.open({
      ...options,
      unicornFactory: loadUnicorn,
      nativeThread: () => owner,
      random: new ParticleRandom(...seeds),
      now: () => 0,
      epoch: 0,
    });
    const instance = await runtime.create(bytes, options);
    const precision = () =>
      assert.equal(owner.cpu.reg_read_i32(owner.uc.X86_REG_FPCW) & 0xffff, 0x7f);
    precision();
    return {
      instance,
      assertPrecision: precision,
      capture(entry, readPrivate) {
        precision();
        return ppiProbeState(instance, entry, readPrivate);
      },
      close() {
        try {
          instance.runtime.close();
          assert.equal(instance.runtime.instances.size, 0);
          assert.equal(instance.runtime.modules.size, 0);
        } finally {
          owner.close();
        }
      },
    };
  } catch (error) {
    runtime?.close();
    owner.close();
    throw error;
  }
}
