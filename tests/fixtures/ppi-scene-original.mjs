// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { NativePPI } from '../../oracle/ppi-native-original.mjs';
import { loadUnicorn } from '../../oracle/ppi-backend.mjs';
import { PE32Process } from '../../oracle/ppi-pe32.mjs';
import { ParticleRandom } from '../../src/ppi/random.mjs';

export async function sceneOracle(bytes, options) {
  const owner = new PE32Process(await loadUnicorn());
  owner.cpu.reg_write_i32(owner.uc.X86_REG_FPCW, 0x7f);
  try {
    const native = await NativePPI.open(bytes, {
      ...options,
      unicornFactory: loadUnicorn,
      nativeThread: () => owner,
      random: new ParticleRandom(1, 2),
    });
    assert.equal(owner.cpu.reg_read_i32(owner.uc.X86_REG_FPCW) & 0xffff, 0x7f);
    return {
      native,
      close() {
        native.runtime.close();
        owner.close();
      },
    };
  } catch (error) {
    owner.close();
    throw error;
  }
}
