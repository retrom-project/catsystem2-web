// SPDX-License-Identifier: MPL-2.0
// Refresh authored schedules against privately held, exact original PPI files.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { NativePPIRuntime } from '../oracle/ppi-native-original.mjs';
import { loadUnicorn } from '../oracle/ppi-backend.mjs';
const args = process.argv.slice(2),
  option = (name) => args[args.indexOf(name) + 1],
  root = args.includes('--root') && option('--root'),
  input = args.includes('--input') && option('--input'),
  output = args.includes('--output') && option('--output'),
  hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
if (!root || !input || !output)
  throw new Error(
    'Usage: --root /private/ptclpi --input authored-schedules.json --output golden.json',
  );
const fixture = JSON.parse(await readFile(input, 'utf8'));
fixture.recorderSHA256 = hash(await readFile(new URL(import.meta.url)));
for (const plugin of fixture.plugins) {
  const bytes = new Uint8Array(await readFile(resolve(root, plugin.name + '.ppi')));
  if (hash(bytes) !== plugin.originalSHA256)
    throw new Error('Original PPI identity differs: ' + plugin.name);
  for (const schedule of plugin.schedules) {
    const options = {
        ...schedule.options,
        name: plugin.name + '.ppi',
        attachment: () => schedule.attachment,
        unicornFactory: loadUnicorn,
        now: () => 0,
        epoch: 0,
      },
      runtime = await NativePPIRuntime.open(options);
    runtime.process.cpu.reg_write_i32(runtime.process.uc.X86_REG_FPCW, plugin.floatingPointControl);
    let instance;
    try {
      instance = await runtime.create(bytes, options);
      plugin.version = instance.version;
      const sample = () => ({
        recordsSHA256: hash(instance.records()),
        randomSHA256: hash(JSON.stringify(instance.random.snapshot())),
        active: instance.active,
        blendMode: instance.blendMode,
        ...(plugin.captureZShifts && { zShifts: [...instance.zShifts] }),
        ...(plugin.captureDrawStates && {
          renderStates: [...instance.renderStates],
          samplerStates: [...instance.samplerStates],
        }),
      });
      schedule.initial = sample();
      schedule.expected = [];
      for (const [index, frame] of schedule.frames.entries()) {
        if (index === schedule.editAt) {
          const data = instance.records(),
            view = new DataView(data.buffer, data.byteOffset);
          for (let n = 0; n < instance.count; n++) {
            view.setUint32(n * 148 + 12, 0x12345678, true);
            view.setFloat32(n * 148 + 120, 0.25, true);
            view.setFloat32(n * 148 + 16, 0.125, true);
          }
          instance.process.write(instance.particleAddress, data);
        }
        if (schedule.registerEdits?.[index]) instance.setRegisters(schedule.registerEdits[index]);
        instance.update(frame);
        schedule.expected.push(sample());
      }
    } finally {
      instance?.close();
      runtime.close();
    }
  }
}
await writeFile(output, JSON.stringify(fixture, null, 2) + '\n');
console.log(JSON.stringify({ plugins: fixture.plugins.length, output }));
