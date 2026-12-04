// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { NativeResourceSearch, nativeUpdatePriority } from '../src/native/resource-search.mjs';
import { readNativeResource } from '../src/native/resource-file.mjs';
import { NativeFileStorage } from '../src/native/storage.mjs';
import { GameFiles, BlobFile } from '../src/files.mjs';
import { kif } from './helpers.mjs';
const text = (value) => new TextEncoder().encode(value);

test('a native mounted-read callback sees the chosen file after cached and saved data', async () => {
  const game = new GameFiles(new Map()),
    storage = new NativeFileStorage(game, 'mounted-read-test'),
    saved = Uint8Array.of(1),
    cached = Uint8Array.of(2),
    original = Uint8Array.of(3),
    hit = { file: { read: () => original }, offset: 0, size: original.length },
    readHits = [],
    observe = (entry) => {
      readHits.push(entry);
      return entry.file.read(entry.offset, entry.size);
    };
  game.index.set('picture.hg3', hit);
  game.nativeCandidates = () => [
    { kind: 'loose', path: 'picture.hg3' },
    { kind: 'archive', hit },
  ];
  storage.store.records.set('picture.hg3', { data: { bytes: saved } });
  assert.equal(storage.mountedHit('picture.hg3'), undefined);
  const world = { game, storage, resourceCache: { peek: () => cached } };
  assert.deepEqual(await readNativeResource(world, 'picture.hg3', 3, undefined, observe), cached);
  world.resourceCache.peek = () => null;
  assert.deepEqual(await readNativeResource(world, 'picture.hg3', 3, undefined, observe), saved);
  assert.deepEqual(readHits, []);
  storage.store.records.clear();
  assert.equal(storage.mountedHit('picture.hg3'), hit);
  assert.deepEqual(await readNativeResource(world, 'picture.hg3', 3, undefined, observe), original);
  assert.deepEqual(readHits, [hit]);
});

test('all 108 original search dispatches and 105 update priorities preserve their candidates and results', async () => {
  const golden = JSON.parse(
      await readFile(
        new URL('./fixtures/native-resource-search-golden.json', import.meta.url),
        'utf8',
      ),
    ),
    a = {
      name: 'a.int',
      entries: new Map([
        ['same.bin', 11],
        ['only-a.bin', 12],
      ]),
    },
    b = {
      name: 'b.int',
      entries: new Map([
        ['same.bin', 21],
        ['only-b.bin', 22],
      ]),
    },
    update = { name: 'update01.int', entries: new Map([['same.bin', 31]]) },
    search = new NativeResourceSearch({
      archives: new Map([
        ['a.int', a],
        ['b.int', b],
      ]),
      loose: new Map([
        ['same.bin', 100],
        ['loose-a/same.bin', 101],
        ['loose-b/same.bin', 102],
        ['list-a/same.bin', 111],
        ['list-b/same.bin', 112],
        ['list-b/only-b.bin', 113],
      ]),
      directories: new Set(['loose-a', 'loose-b', 'list-a', 'list-b']),
      lists: new Map(),
      mounts: [
        { archive: 'a.int', directory: 'loose-a' },
        { archive: 'b.int', directory: 'loose-b' },
      ],
    });
  // These are the typed counterparts of the original probe's linked group
  // and row records; slot registration is separately exercised below.
  search.groups.set('images.lst', [
    { slot: 0, directory: 'list-a', directoryExists: true },
    { slot: 1, directory: 'list-b', directoryExists: true },
  ]);
  for (const row of golden.results) {
    search.overrides = row.override ? [update] : [];
    let value = null;
    const attempts = [];
    for (const candidate of search.candidates(row.path, row.mode)) {
      const archive =
        candidate.kind === 'loose'
          ? -1
          : ['a.int', 'b.int', 'update01.int'].indexOf(candidate.archive);
      attempts.push([archive, candidate.path]);
      if (candidate.hit !== null) {
        value = candidate.hit;
        break;
      }
    }
    assert.deepEqual(
      { value, attempts },
      { value: row.value, attempts: row.attempts },
      JSON.stringify(row),
    );
  }
  for (const { name, value } of golden.priorities)
    assert.equal(nativeUpdatePriority(name), value, name);
});

async function mounted(files = {}) {
  const startup =
      '<?xml version="1.0" encoding="UTF-8"?><document><INT><int00><name>image</name><int>images.lst</int><ext>bin</ext><dir>images</dir></int00></INT></document>',
    input = {
      'startup.xml': text(startup),
      'images.lst': text('list-a/a.int\r\nlist-b/b.int\r\nnone/a.int\r\n'),
      'a.int': kif([
        ['same.bin', Uint8Array.of(11)],
        ['only-a.bin', Uint8Array.of(12)],
      ]),
      'b.int': kif([
        ['same.bin', Uint8Array.of(21)],
        ['only-b.bin', Uint8Array.of(22)],
      ]),
      'list-a/same.bin': Uint8Array.of(111),
      'list-b/same.bin': Uint8Array.of(112),
      'list-b/only-b.bin': Uint8Array.of(113),
      'same.bin': Uint8Array.of(100),
      ...files,
    },
    game = new GameFiles(
      new Map(
        Object.entries(input).map(([name, bytes]) => [name, new BlobFile(new Blob([bytes]))]),
      ),
    );
  await game.open();
  return game;
}
test('registered list rows keep independent loose/archive ordering and replacement slots', async () => {
  const game = await mounted();
  assert.deepEqual(await game.readNative('same.bin', 1), Uint8Array.of(100));
  assert.deepEqual(await game.readNative('images.lst/same.bin', 2), Uint8Array.of(11));
  assert.deepEqual(await game.readNative('images.lst/same.bin', 3), Uint8Array.of(111));
  assert.deepEqual(await game.readNative('images.lst/same.bin', 4), Uint8Array.of(11));
  assert.deepEqual(await game.readNative('images.lst/only-b.bin', 3), Uint8Array.of(113));
  assert.deepEqual(await game.readNative('images.lst/only-b.bin', 4), Uint8Array.of(22));
  assert.deepEqual(
    await game.readNative('a.int/same.bin', 3),
    Uint8Array.of(11),
    'the last registration moved the a.int slot to the missing none directory',
  );
  assert.equal(await game.readNative('missing.int/same.bin', 3), null);
  assert.equal(await game.readNative('same.bin', 4), null);
  assert.equal(await game.readNative('list-a/same.bin', 3), null);
  assert.deepEqual(await game.readNative('list-a/same.bin', 1), Uint8Array.of(111));
  assert.throws(() => game.nativeCandidates('../same.bin'), /escapes/);
});
test('global updates precede every search mode while prepared patch files keep their logical source', async () => {
  const patched = await mounted({
    'patch/a.int': kif([['same.bin', Uint8Array.of(41)]]),
    'patch/list-a/same.bin': Uint8Array.of(141),
  });
  assert.deepEqual(await patched.readNative('images.lst/same.bin', 3), Uint8Array.of(141));
  assert.deepEqual(await patched.readNative('images.lst/same.bin', 4), Uint8Array.of(41));
  const updated = await mounted({
    'update02.INT': kif([['same.bin', Uint8Array.of(52)]]),
    'update10.INT': kif([['same.bin', Uint8Array.of(60)]]),
  });
  for (const mode of [0, 1, 2, 3, 4, 5])
    assert.deepEqual(await updated.readNative('missing.int/same.bin', mode), Uint8Array.of(60));
  assert.equal(await updated.readNative('missing.int/only-a.bin', 3), null);
});

test('list aliases preserve membership order, patch sources and repeated nested prefixes', async () => {
  const input = {
      'parts/deep.int': kif([
        ['z/one.bin', Uint8Array.of(1)],
        ['a.bin', Uint8Array.of(2)],
        ['z/two.bin', Uint8Array.of(3)],
      ]),
      'patch/parts/deep.int': kif([
        ['z/one.bin', Uint8Array.of(9)],
        ['z/patch.bin', Uint8Array.of(8)],
      ]),
      'loose/sub/value.bin': Uint8Array.of(4),
      'loose/sub/next.bin': Uint8Array.of(6),
      'patch/loose/sub/value.bin': Uint8Array.of(7),
      'a.lst': text('"loose\\sub"/parts/deep.int\nloose\\sub/parts/deep.int\na.lst/a.lst/z'),
      'b.lst': text('a.lst/a.lst'),
    },
    game = new GameFiles(
      new Map(
        Object.entries(input).map(([name, bytes]) => [name, new BlobFile(new Blob([bytes]))]),
      ),
    );
  await game.open();
  const expected = [
    ['next.bin', 6],
    ['value.bin', 7],
    ['z/one.bin', 9],
    ['a.bin', 2],
    ['z/two.bin', 3],
    ['z/patch.bin', 8],
    ['one.bin', 9],
    ['two.bin', 3],
    ['patch.bin', 8],
  ];
  for (const list of ['a.lst', 'b.lst']) {
    assert.deepEqual(
      [...game.qualifiedIndex.keys()].filter((name) => name.startsWith(`${list}/`)),
      expected.map(([name]) => `${list}/${name}`),
    );
    for (const [name, value] of expected)
      assert.deepEqual(await game.read(`${list}/${name}`), Uint8Array.of(value));
    assert.equal(game.lookup(`${list}/value.bin`).path, 'patch/loose/sub/value.bin');
    assert.equal(game.lookup(`${list}/one.bin`).path, 'patch/parts/deep.int');
  }
});

test('list archive matches include loose aliases added by the same row without revisiting them', async () => {
  const game = await mounted({
    'multi/a.lst': text('list-a/multi\n'),
    'list-a/z.bin': Uint8Array.of(201),
  });
  assert.deepEqual(
    [...game.qualifiedIndex.keys()].filter((name) => name.startsWith('multi/a.lst/')),
    [
      'multi/a.lst/same.bin',
      'multi/a.lst/z.bin',
      'multi/a.lst/a.lst',
      'multi/a.lst/a.lst/same.bin',
      'multi/a.lst/a.lst/z.bin',
    ],
  );
  assert.deepEqual(await game.read('multi/a.lst/a.lst/z.bin'), Uint8Array.of(201));
  assert.equal(game.has('multi/a.lst/a.lst/a.lst/z.bin'), false);
});

test('empty list directories snapshot all loose members again for each row', async () => {
  const input = {
      'a.int': kif([['payload.bin', Uint8Array.of(1)]]),
      'main.kcs': Uint8Array.of(2),
      'root.lst': text('/a.int\n/a.int\nroot.lst\n'),
      'z.bin': Uint8Array.of(3),
    },
    game = new GameFiles(
      new Map(
        Object.entries(input).map(([name, bytes]) => [name, new BlobFile(new Blob([bytes]))]),
      ),
    );
  await game.open();
  assert.deepEqual(
    [...game.qualifiedIndex.keys()].filter((name) => name.startsWith('root.lst/')),
    [
      'root.lst/main.kcs',
      'root.lst/root.lst',
      'root.lst/z.bin',
      'root.lst/payload.bin',
      'root.lst/root.lst/main.kcs',
      'root.lst/root.lst/root.lst',
      'root.lst/root.lst/z.bin',
    ],
  );
  assert.deepEqual(await game.read('root.lst/root.lst/z.bin'), Uint8Array.of(3));
  assert.equal(game.has('root.lst/root.lst/payload.bin'), false);
});

test('dot list directories keep their literal slash prefix and empty entry aliases keep existing keys', async () => {
  const input = {
      'a.int': kif([
        ['.', Uint8Array.of(9)],
        ['payload.bin', Uint8Array.of(1)],
      ]),
      'main.kcs': Uint8Array.of(2),
      'dot.lst': text('.'),
      'dot-archive.lst': text('./a.int'),
      'root.lst': text('/a.int'),
    },
    game = new GameFiles(
      new Map(
        Object.entries(input).map(([name, bytes]) => [name, new BlobFile(new Blob([bytes]))]),
      ),
    );
  await game.open();
  assert.deepEqual(
    [...game.qualifiedIndex.keys()].filter((name) => name.startsWith('dot.lst/')),
    [],
  );
  assert.deepEqual(
    [...game.qualifiedIndex.keys()].filter((name) => name.startsWith('dot-archive.lst/')),
    ['dot-archive.lst/payload.bin'],
  );
  assert.deepEqual(
    [...game.qualifiedIndex.keys()].filter((name) => name.startsWith('root.lst/')),
    [
      'root.lst/dot-archive.lst',
      'root.lst/dot.lst',
      'root.lst/main.kcs',
      'root.lst/root.lst',
      'root.lst/payload.bin',
    ],
  );
  assert.deepEqual(await game.read('dot-archive.lst'), text('./a.int'));
  assert.deepEqual(await game.read('root.lst'), text('/a.int'));
  assert.equal(game.qualifiedIndex.has('dot-archive.lst/'), false);
  assert.equal(game.qualifiedIndex.has('root.lst/'), false);
});
