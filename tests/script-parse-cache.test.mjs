// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ScriptParseCache, scriptParserIdentity } from '../scripts/script-parse-cache.mjs';
import { surveyPPIUsage } from '../scripts/survey-ppi-usage.mjs';
import { surveyContainer } from '../scripts/survey-native-corpus.mjs';
import { compareSurveys } from '../scripts/survey-delta.mjs';
import { catScene, kif, kcsProgram, memoryGame } from './helpers.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';

const profile = 'sdk-4.01-engine-2.6.1.74',
  bytes = (text) => new TextEncoder().encode(text),
  cacheModule = fileURLToPath(new URL('../scripts/script-parse-cache.mjs', import.meta.url));

async function temporary(run) {
  const directory = await mkdtemp(join(tmpdir(), 'cs2-script-cache-'));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function child(source) {
  return new Promise((resolve, reject) => {
    const spawned = spawn(process.execPath, ['--input-type=module', '-e', source]),
      output = [],
      errors = [];
    spawned.stdout.on('data', (chunk) => output.push(chunk));
    spawned.stderr.on('data', (chunk) => errors.push(chunk));
    spawned.on('error', reject);
    spawned.on('close', (code) =>
      code === 0
        ? resolve(JSON.parse(Buffer.concat(output).toString()))
        : reject(new Error(Buffer.concat(errors).toString())),
    );
  });
}

test('cache identity follows transitive parser sources and dependency lock without a version bump', async () => {
  await temporary(async (directory) => {
    await mkdir(join(directory, 'scripts'));
    await mkdir(join(directory, 'src'));
    await writeFile(
      join(directory, 'scripts/script-parse-cache.mjs'),
      "import '../src/direct.mjs';\n",
    );
    await writeFile(join(directory, 'src/direct.mjs'), "export * from './transitive.mjs';\n");
    await writeFile(join(directory, 'src/transitive.mjs'), 'export const fact = 1;\n');
    await writeFile(join(directory, 'package-lock.json'), '{}');
    const first = await scriptParserIdentity(directory);
    assert(first.sources.some((row) => row.file === 'src/transitive.mjs'));
    assert.deepEqual(await scriptParserIdentity(directory), first);
    await writeFile(join(directory, 'src/transitive.mjs'), 'export const fact = 2;\n');
    const changed = await scriptParserIdentity(directory);
    assert.notEqual(changed.sha256, first.sha256);
    await writeFile(join(directory, 'package-lock.json'), '{"dependency":"new"}');
    assert.notEqual((await scriptParserIdentity(directory)).sha256, changed.sha256);
  });
});

test('cross-process atomic cache publication survives concurrent readers and corrupt facts', async () => {
  await temporary(async (directory) => {
    const input = join(directory, 'script.kcs');
    await writeFile(input, kcsProgram([[43, [3, 17], [3, 8]], [59]], ['private-independent-fact']));
    const source = `
      import { readFile } from 'node:fs/promises';
      import { ScriptParseCache } from ${JSON.stringify(cacheModule)};
      const cache = await ScriptParseCache.open(${JSON.stringify(join(directory, 'cache'))});
      const parsed = await cache.parse('kcs', await readFile(${JSON.stringify(input)}));
      console.log(JSON.stringify({facts: parsed.facts, stats: cache.summary()}));
    `;
    const concurrent = await Promise.all([child(source), child(source), child(source)]);
    for (const result of concurrent) {
      assert.deepEqual(result.facts.calls[0], {
        pc: 0,
        id: 17,
        idMode: 3,
        countMode: 3,
        argumentWords: 2,
      });
      assert.equal(result.stats.readErrors, 0);
      assert.equal(result.stats.invalid, 0);
      assert.equal(result.stats.writeErrors, 0);
    }
    const repeat = await child(source);
    assert.equal(repeat.stats.hits, 1);
    assert.equal(repeat.stats.misses, 0);
    const parserDirectory = join(directory, 'cache', repeat.stats.parserSha256),
      files = await readdir(parserDirectory),
      path = join(parserDirectory, files[0]);
    assert.equal(files.length, 1);
    const record = JSON.parse(await readFile(path, 'utf8'));
    record.facts.calls[0].id = 999;
    await writeFile(path, JSON.stringify(record));
    const repaired = await child(source);
    assert.equal(repaired.stats.invalid, 1);
    assert.equal(repaired.stats.misses, 1);
    assert.equal(repaired.facts.calls[0].id, 17);
    await writeFile(path, '{broken');
    assert.equal((await child(source)).stats.invalid, 1);
    await writeFile(path, 'null');
    assert.equal((await child(source)).stats.invalid, 1);
    const cache = await ScriptParseCache.open(join(directory, 'cache'));
    cache.parser.sha256 = 'different-parser-implementation';
    await cache.parse('kcs', await readFile(input));
    assert.equal(cache.summary().misses, 1);
    assert.equal(cache.summary().hits, 0);
  });
});

test('same-process concurrent results are independent and failed decodes never become hits', async () => {
  await temporary(async (directory) => {
    const cache = await ScriptParseCache.open(directory),
      script = kcsProgram([[59]]);
    const [first, second] = await Promise.all([
      cache.parse('kcs', script),
      cache.parse('kcs', script),
    ]);
    first.facts.calls.push({ id: 'caller mutation' });
    assert.deepEqual(second.facts.calls, []);
    assert.deepEqual((await cache.parse('kcs', script)).facts.calls, []);
    assert.equal(cache.summary().misses, 1);
    assert.equal(cache.summary().hits, 2);
    for (let at = 0; at < 2; at++) await assert.rejects(cache.parse('kcs', new Uint8Array()));
    assert.equal(cache.summary().misses, 3);
    assert.equal(cache.summary().writes, 1);
    const unavailable = join(directory, 'not-a-directory');
    await writeFile(unavailable, 'file');
    const fallback = new ScriptParseCache(unavailable, cache.parser);
    assert.deepEqual((await fallback.parse('kcs', script)).facts.calls, []);
    assert.equal(fallback.summary().writeErrors, 1);
  });
});

test('cache hits bind KCS roles and native profiles again, independent of physical origin', async () => {
  await temporary(async (directory) => {
    const cache = await ScriptParseCache.open(directory),
      script = kcsProgram([[43, [3, 17], [3, 8]], [59]]);
    const game = (role) => {
      const game = memoryGame({ 'same.kcs': script });
      game.lookup = () => ({ path: 'custom.int', offset: 0, size: script.length });
      game.nativeResources = { entries: [{ name: role, archive: 'custom.int', directory: role }] };
      return game;
    };
    const first = await surveyPPIUsage(game('kcs'), { profile, cache });
    const second = await surveyPPIUsage(game('mot'), { profile, cache, previous: first });
    assert.equal(first.scripts[0].table, 'main');
    assert.equal(second.scripts[0].table, 'generic');
    assert.equal(second.analysisCache.hits, 1);
    assert.equal(second.analysisCache.misses, 0);
    assert.equal(second.delta.counts.contentIdentical, 1);
    assert.equal(second.delta.counts.factsIdentical, 1);
    assert.equal(second.delta.counts.contextChanged, 1);
    assert.equal(second.delta.counts.callShapesChanged, 1);
    assert.deepEqual(second.scripts[0].analysis.factsSha256, first.scripts[0].analysis.factsSha256);
    const third = await surveyPPIUsage(game('mot'), {
      profile: 'rebellions-jp-engine-2.6.1.63',
      cache,
      previous: second,
    });
    assert.equal(third.delta.profileChanged, true);
    assert.equal(third.delta.counts.contextChanged, 1);
  });
});

test('FES includes, scene entry paths and plugin registry are reclassified on shared decode hits', async () => {
  await temporary(async (directory) => {
    const cache = await ScriptParseCache.open(directory),
      menu = bytes('#INCLUDE\nshared.h\n#START\nROOT 200 sample_fx\n'),
      scene = catScene([[0x30, 'particle3 0 fx tex 1 2 0']]),
      plugin = nativeParticleFixture(),
      game = (command) =>
        memoryGame({
          'menu.fes': menu,
          'shared.h': bytes(`#MACRO\nROOT ${command}\n`),
          'sample_fx.cst': scene,
          'fx.ppi': plugin,
        });
    const first = await surveyPPIUsage(game('wait'), { profile, cache, implementations: {} });
    const second = await surveyPPIUsage(game('strvar'), {
      profile,
      cache,
      implementations: { fx: {} },
      previous: first,
    });
    assert.equal(second.analysisCache.hits, 2);
    assert.equal(second.analysisCache.misses, 1);
    assert.equal(first.sites[0].entryPath, 'not-established');
    assert.equal(second.sites[0].entryPath, 'potential-from-entry');
    assert.equal(first.plugins[0].usage, 'example-source-only');
    assert.equal(second.plugins[0].usage, 'scene-command');
    assert.equal(first.sites[0].identity.implemented, false);
    assert.equal(second.sites[0].identity.implemented, true);
    assert.equal(second.sites[0].identity.verified, false);
    const menuDelta = second.delta.scripts.find((row) => row.name === 'menu.fes');
    assert.equal(menuDelta.content, 'identical');
    assert.equal(menuDelta.context, 'changed');
    assert.equal(menuDelta.callShapes, 'changed');
    assert.notDeepEqual(
      first.scripts.find((s) => s.name === 'menu.fes').includes,
      second.scripts.find((s) => s.name === 'menu.fes').includes,
    );
    const missing = memoryGame({ 'menu.fes': menu });
    const third = await surveyPPIUsage(missing, { profile, cache, previous: second });
    assert.equal(third.analysisCache.hits, 1);
    assert(third.errors.some((row) => /Unresolved FES include/.test(row.reason)));
    assert.equal(third.roots.length, 0);
    assert.deepEqual(third.scripts[0].includes, { 'shared.h': null });
  });
});

test('container cache shares decode facts but expands includes and assigns tables in current context', async () => {
  await temporary(async (directory) => {
    const cache = await ScriptParseCache.open(join(directory, 'cache')),
      menu = bytes('#INCLUDE\nshared.h\n#START\nACTION 1\n'),
      reports = [];
    for (const [at, command] of ['wait', 'next'].entries()) {
      const path = join(directory, `${at}.int`);
      await writeFile(
        path,
        kif([
          ['same.fes', menu],
          ['shared.h', bytes(`#MACRO\nACTION ${command}\n`)],
        ]),
      );
      reports.push(
        await surveyContainer(
          { path, logicalPath: 'fes.int', role: 'authored' },
          { cache, previous: reports[0] },
        ),
      );
    }
    assert.equal(reports[1].entries[0].callShapes[0].command, 'next');
    assert.equal(reports[1].analysisCache.hits, 1);
    assert.equal(reports[1].analysisCache.misses, 1);
    assert.equal(reports[1].delta.counts.contentIdentical, 1);
    assert.equal(reports[1].delta.counts.contextChanged, 1);
    const same = bytes('#START\nwait 1\n');
    const decoded = await Promise.all([cache.parse('h', same), cache.parse('fes', same)]);
    assert.equal(decoded[0].cache.key, decoded[1].cache.key);
  });
});

test('delta separates changed bytes, removed names, shared facts and changed executable contexts', () => {
  const script = (name, sha256, facts, context, source = null) => ({
    name,
    kind: 'kcs',
    sha256,
    source,
    analysis: { factsSha256: facts, contextSha256: context, callShapesSha256: 'same-call' },
  });
  const before = {
      executable: { sha256: 'first' },
      scripts: [
        script('old.kcs', 'a', 'fact-a', 'ctx-a'),
        script('gone.kcs', 'g', 'fact-g', 'ctx-a'),
      ],
    },
    after = {
      executable: { sha256: 'second' },
      scripts: [
        script('old.kcs', 'b', 'fact-b', 'ctx-b', { path: 'update.int' }),
        script('new.kcs', 'a', 'fact-a', 'ctx-a'),
      ],
    },
    delta = compareSurveys(after, before);
  assert.equal(delta.executableChanged, true);
  assert.equal(delta.counts.contentChanged, 1);
  assert.equal(delta.counts.added, 1);
  assert.equal(delta.counts.removed, 1);
  assert.equal(delta.counts.sharedFactsOtherName, 1);
  assert.equal(delta.counts.originChanged, 1);
  assert.equal(delta.scripts.find((row) => row.name === 'new.kcs').facts, 'unknown');
  assert.deepEqual(delta.scripts.find((row) => row.name === 'new.kcs').sharedFactsOtherNames, [
    'old.kcs',
  ]);
  assert.throws(() => compareSurveys(after, {}), /two script inventories/);
  const failed = { scripts: [{ name: 'bad.kcs', kind: 'kcs', status: 'needs-review' }] };
  assert.equal(compareSurveys(failed, failed).counts.contentIdentical, 0);
  assert.equal(compareSurveys(failed, failed).counts.contentUnknown, 1);
});
