// SPDX-License-Identifier: MPL-2.0
// Existing public DLL lifecycle oracle, authored parameters, read-only state.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { NativePPIRuntime } from '../oracle/ppi-native-original.mjs';
import { loadUnicorn } from '../oracle/ppi-backend.mjs';
import { capturePPIFrame } from '../oracle/plugin-frames.mjs';
import { happyPrivateState } from '../oracle/ppi-happy-state.mjs';
import { HAPPY_SCENARIOS } from '../tests/fixtures/ppi-happy-scenarios.mjs';
const sha = (value) => createHash('sha256').update(value).digest('hex');
export function captureHappy(instance, entry) {
  const { random, ...frame } = capturePPIFrame(instance, entry);
  return {
    ...frame,
    randomSHA256: sha(JSON.stringify(random)),
    privateState: happyPrivateState(instance),
  };
}
export async function recordHappy({ plugin, output }) {
  const bytes = new Uint8Array(await readFile(plugin));
  if (sha(bytes) !== '5d8481e8a9f58d631ac630f502f50a927e2e53e48e6bd8e342b88c811504543b')
    throw Error('The supplied plugin is not the reviewed happy 2.1 DLL');
  const cases = [];
  for (const scenario of HAPPY_SCENARIOS) {
    const runtime = await NativePPIRuntime.open({
      unicornFactory: loadUnicorn,
      now: () => 0,
      epoch: 0,
    });
    try {
      runtime.process.cpu.reg_write_i32(runtime.process.uc.X86_REG_FPCW, 0x7f);
      const instance = await runtime.create(bytes, {
        ...scenario.options,
        attachment: () => ({ base: [48, 96, 0], pos: [500, 290, 20], disp: 1 }),
      });
      const verifyControlWord = () => {
        if (runtime.process.cpu.reg_read_i32(runtime.process.uc.X86_REG_FPCW) !== 0x7f)
          throw Error('Original happy callback changed the selected engine precision');
      };
      verifyControlWord();
      const states = [captureHappy(instance, 'Init')];
      for (const action of scenario.actions) {
        if (action.registers) instance.setRegisters(action.registers);
        if (action.stop) instance.stop();
        else if (action.start) instance.start();
        else instance.update(action.frame);
        verifyControlWord();
        if (action.capture)
          states.push(
            captureHappy(instance, action.stop ? 'Stop' : action.start ? 'Init' : 'Exec'),
          );
      }
      cases.push({ name: scenario.name, states });
    } finally {
      runtime.close();
    }
  }
  const result = {
    source: 'Original happy 2.1 DLL through existing NativePPIRuntime; authored public inputs',
    controlWord: 0x7f,
    pluginSHA256: sha(bytes),
    recorderSHA256: sha(await readFile(new URL(import.meta.url))),
    inputsSHA256: sha(
      await readFile(new URL('../tests/fixtures/ppi-happy-scenarios.mjs', import.meta.url)),
    ),
    privateReaderSHA256: sha(
      await readFile(new URL('../oracle/ppi-happy-state.mjs', import.meta.url)),
    ),
    cases,
  };
  await writeFile(output, JSON.stringify(result, null, 2) + '\n');
  console.log({ cases: cases.length, states: cases.reduce((n, c) => n + c.states.length, 0) });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({
    options: { plugin: { type: 'string' }, output: { type: 'string' } },
  });
  if (!values.plugin || !values.output)
    throw Error('Usage: --plugin PRIVATE_HAPPY_PPI --output GOLDEN.json');
  await recordHappy(values);
}
