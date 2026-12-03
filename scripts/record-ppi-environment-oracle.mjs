// SPDX-License-Identifier: MPL-2.0
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { format } from 'prettier';
import {
  openPPIProbe,
  ppiDigest,
  ppiProbeAction,
  ppiProbeFingerprint,
} from '../oracle/ppi-probe.mjs';
import {
  rainLineOwnedState,
  rubbleOwnedState,
  starOwnedState,
  paperOwnedState,
  sakuraOwnedState,
  fallSparkOwnedState,
  dustOwnedState,
  matrixRainOwnedState,
  matrixSnowOwnedState,
} from '../oracle/ppi-environment-state.mjs';
import {
  PPI_ENVIRONMENT_SCENARIOS,
  environmentPPIOptions,
} from '../tests/fixtures/ppi-environment-scenarios.mjs';

export const environmentPrivateState = {
  rain: rainLineOwnedState,
  rubble: rubbleOwnedState,
  star: starOwnedState,
  paper: paperOwnedState,
  sakura: sakuraOwnedState,
  fall_spark: fallSparkOwnedState,
  dust: dustOwnedState,
  matrix_rain: matrixRainOwnedState,
  matrix_snow: matrixSnowOwnedState,
};
export async function recordEnvironmentPPI({ root, output, raw }) {
  const result = { controlWord: 0x7f, seeds: [1, 2], cases: [] },
    originals = [];
  for (const scenario of PPI_ENVIRONMENT_SCENARIOS) {
    const bytes = new Uint8Array(await readFile(resolve(root, scenario.pluginSHA256 + '.ppi')));
    if (ppiDigest(bytes) !== scenario.pluginSHA256)
      throw Error('Original PPI identity differs: ' + scenario.name);
    const oracle = await openPPIProbe(bytes, environmentPPIOptions(scenario), result.seeds),
      states = [],
      readPrivate = environmentPrivateState[scenario.name];
    try {
      states.push(oracle.capture('Init', readPrivate));
      for (const action of scenario.actions)
        states.push(oracle.capture(ppiProbeAction(oracle.instance, action), readPrivate));
      result.cases.push({
        name: scenario.name,
        label: scenario.label,
        pluginSHA256: scenario.pluginSHA256,
        version: oracle.instance.version,
        frames: states.map(ppiProbeFingerprint),
      });
      originals.push({ name: scenario.name, label: scenario.label, states });
    } finally {
      oracle.close();
    }
  }
  await writeFile(
    output,
    await format(JSON.stringify(result), { parser: 'json', printWidth: 100 }),
  );
  if (raw) await writeFile(raw, JSON.stringify(originals));
  return {
    cases: result.cases.length,
    states: result.cases.reduce((count, row) => count + row.frames.length, 0),
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({
    options: { root: { type: 'string' }, output: { type: 'string' }, raw: { type: 'string' } },
  });
  if (!values.root || !values.output)
    throw Error('Usage: --root PRIVATE_BLOBS --output GOLDEN.json [--raw IGNORED.json]');
  console.log(await recordEnvironmentPPI(values));
}
