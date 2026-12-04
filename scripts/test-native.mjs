// SPDX-License-Identifier: MPL-2.0
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { nativeEntryGraph } from './check-native-entry.mjs';
import { oracleFixtureSet } from '../tests/fixtures/oracle-fixtures.mjs';

async function testFiles(root, directory = 'tests') {
  const files = [];
  for (const entry of await readdir(resolve(root, directory), { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const file = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...(await testFiles(root, file)));
    else if (entry.isFile() && entry.name.endsWith('.test.mjs')) files.push(file);
  }
  return files.sort();
}

export async function nativeTestGroups(root) {
  const groups = { js: [], oracle: [], differential: [] },
    cache = new Map();
  const needsOracle = (graph) =>
    graph.some(
      (file) =>
        file.startsWith('oracle/') ||
        file.endsWith('/engine-process.mjs') ||
        cache.get(file)?.privateFixtureReads,
    );
  for (const file of await testFiles(root)) {
    const graph = await nativeEntryGraph(root, file, cache);
    const group = file.startsWith('tests/differential/')
      ? 'differential'
      : needsOracle(graph)
        ? 'oracle'
        : 'js';
    groups[group].push(file);
  }
  return {
    counts: Object.fromEntries(Object.entries(groups).map(([name, files]) => [name, files.length])),
    groups,
  };
}

export async function runNativeTests(root, args) {
  const groupAt = args.indexOf('--group'),
    group = groupAt < 0 ? 'all' : args[groupAt + 1],
    shardAt = args.indexOf('--shard'),
    shard = shardAt < 0 ? undefined : args[shardAt + 1];
  const flags = args.filter(
    (_, index) =>
      (groupAt < 0 || (index !== groupAt && index !== groupAt + 1)) &&
      (shardAt < 0 || (index !== shardAt && index !== shardAt + 1)),
  );
  if (
    !['all', 'js', 'oracle', 'differential'].includes(group) ||
    flags.some((flag) => !['--list', '--check-groups', '--require-fixtures'].includes(flag))
  )
    throw new Error(
      'Usage: node scripts/test-native.mjs [--group all|js|oracle|differential] [--shard index/total] [--list|--check-groups] [--require-fixtures]',
    );
  if (shardAt >= 0 && !shard) throw new Error('Expected --shard index/total');
  const inventory = await nativeTestGroups(root);
  const files = selectNativeTests(inventory.groups, group, shard);
  if (flags.includes('--check-groups')) {
    console.log(`Executable test groups ${JSON.stringify(inventory.counts)}`);
    return 0;
  }
  if (flags.includes('--list')) {
    console.log(JSON.stringify(shard ? { ...inventory, selected: files } : inventory, null, 2));
    return 0;
  }
  if (!files.length) throw new Error(`No executable ${group} tests are implemented yet`);
  const env = { ...process.env };
  if (group === 'js') {
    for (const name of [
      'CATSYSTEM2_ENGINE_EXE',
      'CATSYSTEM2_SDK_EXE',
      'CATSYSTEM2_EMOTE_DLL',
      'CATSYSTEM2_PPI_FIXTURES',
    ])
      delete env[name];
  } else {
    for (const fixture of await oracleFixtureSet({
      required: flags.includes('--require-fixtures'),
    }))
      if (!fixture.available) console.log(`SKIP fixture ${fixture.reason}`);
  }
  console.log(
    `Node group ${group}${shard ? `, shard ${shard}` : ''}, ${files.length} files. Actual groups ${JSON.stringify(inventory.counts)}.`,
  );
  const child = spawn(process.execPath, ['--test', '--test-concurrency=4', ...files], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  return await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

export function selectNativeTests(groups, group = 'all', shard) {
  const files = (group === 'all' ? Object.values(groups).flat() : groups[group]).toSorted();
  if (shard === undefined) return files;
  if (!/^[1-9]\d*\/[1-9]\d*$/.test(shard)) throw new Error('Expected --shard index/total');
  const [index, total] = shard.split('/').map(Number);
  if (!Number.isSafeInteger(total) || index > total)
    throw new Error('Shard index must be between 1 and total');
  return files.filter((_, position) => position % total === index - 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await runNativeTests(
      fileURLToPath(new URL('..', import.meta.url)),
      process.argv.slice(2),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
