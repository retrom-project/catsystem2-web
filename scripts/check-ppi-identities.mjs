// SPDX-License-Identifier: MPL-2.0
// Original export versions are inspected independently of registry metadata.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { NativePPIRuntime } from '../oracle/ppi-native-original.mjs';
import { loadUnicorn } from '../oracle/ppi-backend.mjs';
import { ppiVersion, PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { PPI_IMPLEMENTATIONS } from '../src/ppi/plugins/index.mjs';
import { VERIFIED_PPI_VERSIONS } from '../src/ppi/verified-versions.mjs';

export async function checkPPIIdentities(root) {
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS }),
    originals = new Map(),
    rows = [];
  for (const entry of VERIFIED_PPI_VERSIONS) {
    let original = originals.get(entry.sha256);
    if (!original) {
      const bytes = new Uint8Array(await readFile(resolve(root, entry.sha256 + '.ppi')));
      assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256);
      const runtime = await NativePPIRuntime.open({ unicornFactory: loadUnicorn });
      try {
        const instance = await runtime.create(bytes, {
          name: entry.name + '.ppi',
          count: 0,
          width: 1,
          height: 1,
          screenWidth: 1280,
          screenHeight: 720,
          autoStart: false,
        });
        original = { bytes, rawVersion: ppiVersion(bytes), nativeVersion: instance.module.version };
        assert.equal(instance.version, original.nativeVersion);
        instance.close();
        assert.equal(runtime.instances.size, 0);
        assert.equal(runtime.modules.size, 0);
      } finally {
        runtime.close();
      }
      originals.set(entry.sha256, original);
    }
    const { bytes, rawVersion, nativeVersion } = original,
      warnings = [],
      selected = await registry.resolve(bytes, entry.name + '.ppi', (message) =>
        warnings.push(message),
      );
    if (rawVersion != null)
      assert.equal(rawVersion, nativeVersion, entry.name + ' raw ordinal3 vs original getter');
    assert.equal(entry.version, nativeVersion, entry.name + ' reviewed version vs original getter');
    assert.equal(
      selected.identity.version,
      nativeVersion,
      entry.name + ' ordinary resolution vs original getter',
    );
    assert.equal(warnings.length, 0, entry.name + ' reviewed identity warns');
    rows.push({
      name: entry.name,
      sha256: entry.sha256,
      rawVersion,
      nativeVersion,
      registryVersion: entry.version,
      identityVersion: selected.identity.version,
      implementationAPI: selected.implementation.apiVersion,
      moduleKey: selected.moduleKey,
    });
  }
  return { entries: rows.length, binaries: originals.size, rows };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({
    options: { root: { type: 'string' }, output: { type: 'string' } },
  });
  if (!values.root) throw Error('Usage: --root PRIVATE_SHA_PPI_DIRECTORY [--output IGNORED.json]');
  const result = await checkPPIIdentities(values.root);
  if (values.output) await writeFile(values.output, JSON.stringify(result, null, 2) + '\n');
  console.log(
    JSON.stringify({ entries: result.entries, binaries: result.binaries, versionDisagreements: 0 }),
  );
}
