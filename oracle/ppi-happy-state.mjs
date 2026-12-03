// SPDX-License-Identifier: MPL-2.0
// Read-only owned state from the reviewed happy 2.1 DLL or its JS counterpart.
import { floatBits } from '../src/kcs.mjs';
export function happyPrivateState(instance) {
  if (!instance.process)
    return {
      active: instance.state.active,
      particles: instance.state.particles.map((record) => ({
        age: record.age,
        mark: record.mark,
        mode: record.mode,
        velocity: Array.from(record.velocity, floatBits),
        spin: floatBits(record.spin),
      })),
    };
  const process = instance.process,
    table = process.load(instance.instance + 52);
  return {
    active: process.load(instance.instance + 60),
    particles: Array.from({ length: instance.count }, (_, index) => {
      const at = process.load(table + index * 16);
      return {
        age: process.load(at) | 0,
        mark: process.load(at + 4) | 0,
        mode: process.load(at + 8) | 0,
        velocity: [12, 16, 20].map((offset) => process.load(at + offset)),
        spin: process.load(at + 24),
      };
    }),
  };
}
