// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GameFiles, BlobFile } from '../src/files.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { surveyPPIUsage } from '../scripts/survey-ppi-usage.mjs';
import { catScene, kif, kcsProgram, memoryGame } from './helpers.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';

const profile = 'sdk-4.01-engine-2.6.1.74';
const bytes = (text) => new TextEncoder().encode(text);
const commands = (rows) => catScene(rows.map((text) => [0x30, text]));

test('offline capability status requires the raw version and reviewed variant definition', async () => {
  const original = nativeParticleFixture({ version: 0x20001 }),
    sha256 = createHash('sha256').update(original).digest('hex'),
    game = () =>
      memoryGame({ 'start.cst': commands(['particle3 0 fx tex 2 3 0']), 'fx.ppi': original });
  const missingVariant = await surveyPPIUsage(game(), {
    profile,
    implementations: { fx: { name: 'default-body' } },
    verified: [{ name: 'fx', version: 0x20001, sha256, variant: 'other-body' }],
  });
  assert.equal(missingVariant.plugins[0].verified, true);
  assert.equal(missingVariant.plugins[0].implemented, false);
  assert.equal(missingVariant.plugins[0].variant, 'other-body');
  assert.deepEqual(missingVariant.summary.missingImplementations, [{ name: 'fx', sha256 }]);
  const availableVariant = await surveyPPIUsage(game(), {
    profile,
    implementations: {
      fx: { name: 'default-body', variants: { 'other-body': { name: 'other-js' } } },
    },
    verified: [{ name: 'fx', version: 0x20001, sha256, variant: 'other-body' }],
  });
  assert.equal(availableVariant.plugins[0].implemented, true);
  assert.equal(availableVariant.plugins[0].implementation, 'other-js');
  const wrongVersion = await surveyPPIUsage(game(), {
    profile,
    implementations: { fx: { name: 'default-body' } },
    verified: [{ name: 'fx', version: 0x20002, sha256, variant: 'other-body' }],
  });
  assert.equal(wrongVersion.plugins[0].version, 0x20001);
  assert.equal(wrongVersion.plugins[0].verified, false);
  assert.equal(wrongVersion.plugins[0].implemented, true);
  assert.equal(wrongVersion.plugins[0].implementation, 'default-body');
  assert.deepEqual(wrongVersion.summary.unverifiedImplementations, [{ name: 'fx', sha256 }]);
});

test('offline PPI usage separates commands, examples, strings, controls and unknown names without reading media', async () => {
  const original = nativeParticleFixture({ version: 0x20001 }),
    digest = createHash('sha256').update(original).digest('hex');
  const id = Number(
    Object.entries(nativeABI(profile).tables.main.entries).find(
      ([, entry]) => entry.name === 'particle.loadPlugin',
    )[0],
  );
  const provider = memoryGame({
    'start.cst': commands([
      'str 1 f',
      'str 2 $str1x',
      '#10=2',
      '#11=5+3',
      'if(#99) particle3 #10 $str2 tex 3 #11 1 7',
      'particle3 #10 fade 3 255 0',
      'particle3 fade 3 255 0',
      'pcm unused',
      'bg unused',
      'particle3 0 $str99 tex 1 2 0',
      'if(0) particle3 0 never tex 1 2 0',
      'next route',
    ]),
    'route.cst': commands(['particle3 0 absent tex 1 2 0']),
    'sample_fx.cst': commands(['particle3 0 toy tex 1 2 0']),
    'main.fes': bytes('#INCLUDE\nshared.h\n#START\nLOAD 0 fx tex 1 2 0\nstrvar 200 start\n'),
    'shared.h': bytes('#MACRO\nLOAD particle3\nUNUSED unused.ppi\n'),
    'sscript.kcs': kcsProgram([[43, [3, id], [3, 8]], [59]], ['unused.ppi']),
    'fx.ppi': original,
    'toy.ppi': original,
    'unused.ppi': original,
    'unused.png': new Uint8Array([1, 2, 3]),
  });
  provider.lookup = (name) => ({
    path: name.endsWith('.kcs') ? 'kcs.int' : name,
    offset: 0,
    size: 0,
  });
  const read = provider.read;
  provider.read = async (name) => {
    assert(!name.endsWith('.png'));
    return read(name);
  };
  const report = await surveyPPIUsage(provider, {
    profile,
    implementations: { fx: {} },
    verified: [{ name: 'fx', sha256: digest, version: 0x20001 }],
  });
  const load = report.sites.find((site) => site.plugin === 'fx');
  assert.equal(load.guard, null);
  assert.equal(load.entryPath, 'potential-from-entry');
  assert.deepEqual(load.input, { bank: 2, count: 3, priority: 8, attachment: 1, registers: [7] });
  assert.deepEqual(load.identity, {
    sha256: digest,
    version: 0x20001,
    implemented: true,
    verified: true,
  });
  assert.equal(report.summary.controls, 2);
  assert(report.unresolved.some((row) => row.program === '$str99'));
  assert(
    report.unresolved.some(
      (row) => row.kind === 'fes-forwarding-candidate' && row.body.startsWith('particle3'),
    ),
  );
  assert(report.references.some((row) => row.kind === 'native-loader-definition' && row.pc === 0));
  assert.equal(report.plugins.find((p) => p.name === 'toy').usage, 'example-source-only');
  assert.equal(report.plugins.find((p) => p.name === 'unused').usage, 'file-only');
  assert.equal(
    report.sites.find((row) => row.plugin === 'never').entryPath,
    'constant-false-guard',
  );
  assert.deepEqual(report.summary.missingImplementations, []);
  assert.deepEqual(
    report.summary.missingLibraries.map((row) => row.plugin),
    ['absent'],
  );
});

test('offline mounted survey uses patch priority and the native loose-library path', async () => {
  const startup =
    '<?xml version="1.0" encoding="Shift_JIS"?><document><INT><int00><name>scene</name><int>scene.int</int><ext>cst</ext><dir>scene</dir></int00><int01><name>ptclpi</name><int></int><ext>ppi</ext><dir>ptclpi</dir></int01></INT></document>';
  const original = nativeParticleFixture({ version: 0x20001 });
  const game = new GameFiles(
    new Map([
      ['startup.xml', new BlobFile(new Blob([bytes(startup)]))],
      [
        'scene.int',
        new BlobFile(new Blob([kif([['start.cst', commands(['particle3 0 stale tex 1 2 0'])]])])),
      ],
      [
        'update01.int',
        new BlobFile(new Blob([kif([['start.cst', commands(['particle3 0 fx tex 2 3 0'])]])])),
      ],
      ['ptclpi/fx.ppi', new BlobFile(new Blob([original]))],
    ]),
  );
  await game.open();
  const report = await surveyPPIUsage(game, { profile, implementations: {} });
  assert.deepEqual(
    report.sites.filter((site) => site.kind === 'load').map((site) => site.plugin),
    ['fx'],
  );
  assert.equal(report.scripts[0].source.path, 'update01.int');
  assert.equal(report.plugins[0].source.librarySearch, 'native-loose-library');
  assert.deepEqual(
    report.summary.missingImplementations.map((p) => p.name),
    ['fx'],
  );
});

test('offline survey retains malformed script errors instead of reporting complete coverage', async () => {
  const report = await surveyPPIUsage(memoryGame({ 'bad.cst': new Uint8Array([1, 2, 3]) }), {
    profile,
    implementations: {},
  });
  assert.equal(report.errors.length, 1);
  assert.equal(report.errors[0].source, 'bad.cst');
  assert.match(report.errors[0].reason, /CatScene|bounds|Range/);
});

test('an explicit entry path keeps a sample-named scene in scope and reports an unverified implemented body', async () => {
  const provider = memoryGame({
    'start.cst': commands(['next sample_fx']),
    'sample_fx.cst': commands(['particle3 0 fx tex 2 3 0']),
    'fx.ppi': nativeParticleFixture({ version: 0x20001 }),
  });
  const report = await surveyPPIUsage(provider, {
    profile,
    implementations: { fx: {} },
    verified: [],
  });
  assert.equal(report.sites[0].sourceRole, 'example-name-hint');
  assert.equal(report.sites[0].entryPath, 'potential-from-entry');
  assert.equal(report.plugins[0].usage, 'scene-command');
  assert.deepEqual(report.summary.missingImplementations, []);
  assert.deepEqual(
    report.summary.unverifiedImplementations.map((row) => row.name),
    ['fx'],
  );
});

test('unrelated scene argument grammar cannot create a PPI error or preserve stale variable knowledge', async () => {
  const report = await surveyPPIUsage(
    memoryGame({
      'start.cst': commands(['#12=99', 'cg unrelated[', 'particle3 0 fx tex 1 #12 0']),
      'fx.ppi': nativeParticleFixture({ version: 0x20001 }),
    }),
    { profile, implementations: { fx: {} } },
  );
  assert.deepEqual(report.errors, []);
  assert.equal(report.sites[0].input.priority, null);
});

test('FES string tails retain raw brackets and do not become scene edges or PPI parse errors', async () => {
  const report = await surveyPPIUsage(
    memoryGame({
      'start.cst': commands(['wait 1']),
      'title.fes': bytes(
        '#START\nstrvar 200 dangling[\nstrvar 201 start extra text\nstrvar 200 start\n',
      ),
    }),
    { profile, implementations: {} },
  );
  assert.deepEqual(report.errors, []);
  assert.deepEqual(
    report.roots.map((row) => row.target),
    ['start.cst'],
  );
});

test('a decoder failure with an empty message remains an explicit inventory error', async () => {
  const provider = memoryGame({ 'bad.cst': new Uint8Array() });
  provider.read = async () => {
    throw new Error('');
  };
  const report = await surveyPPIUsage(provider, { profile, implementations: {} });
  assert.equal(report.errors.length, 1);
  assert.match(report.errors[0].reason, /Decoder failed without a message \(Error\)/);
});

test('a custom physical KCS container uses its unique startup mount role', async () => {
  const provider = memoryGame({ 'loader.kcs': kcsProgram([[59]]) });
  provider.lookup = () => ({ path: 'SCRIPT.INT', offset: 0, size: 0 });
  provider.nativeResources = {
    entries: [{ name: 'kcs', archive: 'script.int', directory: 'script' }],
  };
  const report = await surveyPPIUsage(provider, { profile, implementations: {} });
  assert.equal(report.scripts[0].table, 'main');
  assert.equal(report.scripts[0].tableBasis, 'unique-startup-mount-role');
  assert.deepEqual(report.unresolved, []);
});

test('ambiguous mounts and global update archives cannot establish a KCS namespace', async () => {
  for (const path of ['script.int', 'UPDATE04.INT']) {
    const provider = memoryGame({ 'loader.kcs': kcsProgram([[59]]) });
    provider.lookup = () => ({ path, offset: 0, size: 0 });
    provider.nativeResources = {
      entries: [
        { name: 'kcs', archive: 'script.int', directory: 'script' },
        { name: 'mot', archive: 'script.int', directory: 'mot' },
      ],
    };
    const report = await surveyPPIUsage(provider, { profile, implementations: {} });
    assert.equal(report.scripts[0].table, 'needs-review');
    assert.equal(report.unresolved[0].reason, 'KCS table namespace needs review');
  }
});

test('duplicate KCS names in distinct mounted tables require a qualified corpus pass', async () => {
  const startup =
      '<?xml version="1.0" encoding="Shift_JIS"?><document><INT><int00><name>kcs</name><int>kcs.int</int><ext>kcs</ext><dir>kcs</dir></int00><int01><name>mot</name><int>mot.int</int><ext>kcs</ext><dir>mot</dir></int01></INT></document>',
    game = new GameFiles(
      new Map([
        ['startup.xml', new BlobFile(new Blob([bytes(startup)]))],
        [
          'kcs.int',
          new BlobFile(new Blob([kif([['shared.kcs', kcsProgram([[59]], ['main-only'])]])])),
        ],
        [
          'mot.int',
          new BlobFile(new Blob([kif([['shared.kcs', kcsProgram([[59]], ['motion-only'])]])])),
        ],
      ]),
    );
  await game.open();
  const report = await surveyPPIUsage(game, { profile, implementations: {} }),
    unresolved = report.unresolved.find((row) => row.kind === 'kcs-shadowed-namespaces');
  assert.equal(unresolved.source, 'shared.kcs');
  assert.deepEqual(unresolved.contexts, [
    { role: 'kcs', archive: 'kcs.int' },
    { role: 'mot', archive: 'mot.int' },
  ]);
  assert.match(unresolved.reason, /qualified containers/);
});

test('global updates inherit only a unique existing logical KCS member namespace', async () => {
  const startup = bytes(
    '<?xml version="1.0" encoding="Shift_JIS"?><document><INT><int00><name>kcs</name><int>script.int</int><ext>kcs</ext><dir>script</dir></int00><int01><name>mot</name><int>motion.int</int><ext>kcs</ext><dir>motion</dir></int01></INT></document>',
  );
  const game = new GameFiles(
    new Map([
      ['startup.xml', new BlobFile(new Blob([startup]))],
      [
        'script.int',
        new BlobFile(
          new Blob([
            kif([
              ['Main.KCS', kcsProgram([[59]])],
              ['shared.kcs', kcsProgram([[59]])],
            ]),
          ]),
        ),
      ],
      [
        'motion.int',
        new BlobFile(
          new Blob([
            kif([
              ['Move.KCS', kcsProgram([[59]])],
              ['shared.kcs', kcsProgram([[59]])],
            ]),
          ]),
        ),
      ],
      [
        'UPDATE04.INT',
        new BlobFile(
          new Blob([
            kif(
              ['main.kcs', 'move.kcs', 'shared.kcs', 'new.kcs'].map((name) => [
                name,
                kcsProgram([[59]]),
              ]),
            ),
          ]),
        ),
      ],
    ]),
  );
  await game.open();
  const report = await surveyPPIUsage(game, { profile, implementations: {} }),
    script = (name) => report.scripts.find((s) => s.name.toLowerCase() === name);
  assert.equal(script('main.kcs').source.path, 'UPDATE04.INT');
  assert.equal(script('main.kcs').table, 'main');
  assert.equal(script('move.kcs').table, 'generic');
  assert.equal(script('main.kcs').tableBasis, 'unique-overridden-startup-member');
  assert.equal(script('shared.kcs').table, 'needs-review');
  assert.equal(script('new.kcs').table, 'needs-review');
});

test('short particle bank commands remain unresolved while explicit stops are controls', async () => {
  const report = await surveyPPIUsage(
    memoryGame({
      'start.cst': commands([
        'particle3 3',
        'particle3 [0-5]',
        'particle3 3 stop',
        'particle3 stop',
      ]),
    }),
    { profile, implementations: {} },
  );
  assert.deepEqual(
    report.sites.map((site) => site.kind),
    ['unresolved', 'unresolved', 'control', 'control'],
  );
  assert.deepEqual(
    report.sites.slice(0, 2).map((site) => site.raw),
    ['particle3 3', 'particle3 [0-5]'],
  );
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.plugins, []);
});
