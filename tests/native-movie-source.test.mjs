// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { GameFiles, RangeFile } from '../src/files.mjs';

test('movie sidecars resolve exact archive resources with matching source identity and size', async () => {
  const game = new GameFiles(new Map()),
    identity = 'a'.repeat(64),
    first = { file: {}, offset: 10, size: 70 },
    second = { file: {}, offset: 20, size: 90 },
    record = (sourceSize, url) => ({
      sourceIdentity: identity,
      sourceSize,
      sourceSha256: 'b'.repeat(64),
      outputSha256: 'c'.repeat(64),
      mime: 'video/mp4',
      url,
    });
  game.identity = identity;
  game.qualifiedIndex.set('a.int/opening.wmv', first);
  game.qualifiedIndex.set('b.int/opening.wmv', second);
  game.media = {
    'a.int/opening.wmv': record(70, '/first.mp4'),
    'b.int/opening.wmv': record(90, '/second.mp4'),
  };
  const accepts = (type) => (type === 'video/mp4' ? 'probably' : '');
  assert.deepEqual(await game.movieSource('A.INT\\Opening.wmv', accepts), { url: '/first.mp4' });
  assert.deepEqual(await game.movieSource('b.int/opening.wmv', accepts), { url: '/second.mp4' });
  assert.equal(await game.movieSource('opening.wmv', accepts), null);
  assert.equal(await game.movieSource('a.int/opening.wmv', () => ''), null);
  first.size = 71;
  await assert.rejects(game.movieSource('a.int/opening.wmv', accepts), /source differs/);
  first.size = 70;
  game.media['a.int/opening.wmv'].sourceIdentity = 'd'.repeat(64);
  await assert.rejects(game.movieSource('a.int/opening.wmv', accepts), /source differs/);
});

test('movie sources stream complete loose HTTP files and isolate archive slices in revocable URLs', async () => {
  const game = new GameFiles(new Map()),
    payload = Uint8Array.of(1, 2, 3, 4),
    reads = [],
    file = {
      url: 'https://authored.example/movie.mp4',
      size: 4,
      read: async (at, size) => {
        reads.push([at, size]);
        return payload.slice(at, at + size);
      },
    };
  game.index.set('opening.mp4', { file, size: 4, offset: 0 });
  game.index.set('slice.mp4', { file, size: 2, offset: 1 });
  assert.deepEqual(await game.movieSource('opening.mp4', () => 'probably'), { url: file.url });
  assert.equal(reads.length, 0);
  const source = await game.movieSource('slice.mp4', () => 'probably');
  assert.ok(source.url.startsWith('blob:'));
  assert.deepEqual(
    new Uint8Array(await (await fetch(source.url)).arrayBuffer()),
    Uint8Array.of(2, 3),
  );
  source.release();
  await assert.rejects(fetch(source.url));
  assert.deepEqual(reads, [[1, 2]]);
});

test('host movie preparation uses the active source and returns a revocable MP4', async () => {
  let releases = 0;
  const calls = [],
    bytes = Uint8Array.of(1, 2, 3, 4),
    file = new RangeFile(bytes.length, (offset, count) => bytes.slice(offset, offset + count)),
    stream = { bytes: Uint8Array.of(9), mime: 'video/ogg', sha256: 'a'.repeat(64) },
    game = new GameFiles(
      new Map([
        ['main.kcs', file],
        ['opening.wmv', file],
        ['ending.webm', file],
      ]),
      {
        convertedMovie(path, hit, nativeStream) {
          calls.push({ path, hit, nativeStream });
          return path === 'ending.webm'
            ? null
            : {
                blob: new Blob([bytes], { type: 'video/mp4' }),
                release() {
                  releases++;
                },
              };
        },
      },
    );
  await game.open();
  const active = game.withStartup(null),
    permitsMP4 = (mime) => mime === 'video/mp4';
  const opening = await active.movieSource('Opening.WMV', permitsMP4);
  assert.strictEqual(calls[0].hit, active.lookup('opening.wmv'));
  assert.equal(calls[0].path, 'opening.wmv');
  assert.equal(calls[0].nativeStream, null);
  const response = await fetch(opening.url);
  assert.equal(response.headers.get('content-type'), 'video/mp4');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  opening.release();
  opening.release();
  await assert.rejects(fetch(opening.url));
  assert.equal(releases, 1);
  assert.equal(await active.movieSource('opening.wmv', () => false), null);
  assert.equal(releases, 2);
  const native = await active.movieSource('movie.int/alias.ogv', permitsMP4, stream);
  assert.equal(calls.at(-1).hit, null);
  assert.strictEqual(calls.at(-1).nativeStream, stream);
  native.release();
  assert.equal(releases, 3);
  assert.equal(await active.movieSource('missing.wmv', permitsMP4), null);
  const fallback = await active.movieSource('ending.webm', (mime) => mime === 'video/webm');
  fallback.release();
  active.convertedMovie = () => ({ url: 'https://example.invalid/movie.mp4' });
  await assert.rejects(active.movieSource('Opening.WMV', permitsMP4), /releasable Blob/);
  active.convertedMovie = () => ({
    blob: new Blob([bytes]),
    release() {
      releases++;
    },
  });
  await assert.rejects(active.movieSource('Opening.WMV', permitsMP4), /verified MP4/);
  assert.equal(releases, 4);
});

function plainKif(entries) {
  const headerSize = 8 + entries.length * 72;
  let offset = headerSize;
  const total = entries.reduce((sum, [, data]) => sum + data.length, headerSize);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set([0x4b, 0x49, 0x46, 0x00], 0);
  view.setUint32(4, entries.length, true);
  entries.forEach(([name, data], index) => {
    const base = 8 + index * 72;
    const encoded = new TextEncoder().encode(name);
    out.set(encoded.subarray(0, 64), base);
    view.setUint32(base + 64, offset, true);
    view.setUint32(base + 68, data.length, true);
    out.set(data, offset);
    offset += data.length;
  });
  return out;
}

function rangeOf(bytes) {
  return new RangeFile(bytes.length, (offset, count) => bytes.slice(offset, offset + count));
}

test('movieSource follows native resource search precedence for update*.int, loose mounts, and overlay archives', async () => {
  const startup = new TextEncoder().encode(
    '<?xml version="1.0" encoding="utf-8"?><document><INT><int00><name>movie</name><int>movie.int</int><dir>movie</dir><ext>mpg</ext></int00></INT></document>',
  );
  const baseOp = Uint8Array.of(1, 2, 3, 4);
  const looseOp = Uint8Array.of(5, 6, 7, 8, 9);
  const updateOp = Uint8Array.of(10, 11, 12, 13, 14, 15);
  const updateBonus = Uint8Array.of(20, 21, 22);
  const overlayOp = Uint8Array.of(30, 31, 32, 33, 34, 35, 36);
  const permitsMP4 = (mime) => (mime === 'video/mp4' ? 'probably' : '');

  // 1. UPDATE07.int overrides movie.int and supplies update-only videos (both convertedMovie and sidecars)
  const updateCalls = [];
  const updateGame = new GameFiles(
    new Map([
      ['startup.xml', rangeOf(startup)],
      ['movie.int', rangeOf(plainKif([['op.mpg', baseOp]]))],
      [
        'UPDATE07.int',
        rangeOf(
          plainKif([
            ['op.mpg', updateOp],
            ['bonus.mpg', updateBonus],
          ]),
        ),
      ],
    ]),
    {
      convertedMovie(path, hit) {
        updateCalls.push({ path, size: hit?.size ?? null });
        return {
          blob: new Blob([Uint8Array.of(1)], { type: 'video/mp4' }),
          release() {},
        };
      },
    },
  );
  await updateGame.open();
  const opSource = await updateGame.movieSource('movie.int/op.mpg', permitsMP4);
  opSource?.release?.();
  const bonusSource = await updateGame.movieSource('movie.int/bonus.mpg', permitsMP4);
  bonusSource?.release?.();
  assert.deepEqual(updateCalls, [
    { path: 'movie.int/op.mpg', size: updateOp.length },
    { path: 'movie.int/bonus.mpg', size: updateBonus.length },
  ]);

  // Verify standalone game.media resolves UPDATE07.int sidecar without size mismatch
  updateGame.convertedMovie = undefined;
  const identity = await updateGame.fingerprint();
  updateGame.media = {
    'movie.int/op.mpg': {
      sourceIdentity: identity,
      sourceSize: baseOp.length,
      sourceSha256: 'a'.repeat(64),
      outputSha256: 'b'.repeat(64),
      mime: 'video/mp4',
      url: '/base.mp4',
    },
    'update07.int/op.mpg': {
      sourceIdentity: identity,
      sourceSize: updateOp.length,
      sourceSha256: 'c'.repeat(64),
      outputSha256: 'd'.repeat(64),
      mime: 'video/mp4',
      url: '/update07.mp4',
    },
  };
  assert.deepEqual(await updateGame.movieSource('movie.int/op.mpg', permitsMP4), {
    url: '/update07.mp4',
  });

  // 2. Loose movie/op.mpg overrides movie.int/op.mpg under mode 3 when no update*.int matches
  const looseCalls = [];
  const looseGame = new GameFiles(
    new Map([
      ['startup.xml', rangeOf(startup)],
      ['movie.int', rangeOf(plainKif([['op.mpg', baseOp]]))],
      ['movie/op.mpg', rangeOf(looseOp)],
    ]),
    {
      convertedMovie(path, hit) {
        looseCalls.push({ path, size: hit?.size ?? null });
        return {
          blob: new Blob([Uint8Array.of(2)], { type: 'video/mp4' }),
          release() {},
        };
      },
    },
  );
  await looseGame.open();
  const looseSource = await looseGame.movieSource('movie.int/op.mpg', permitsMP4);
  looseSource?.release?.();
  assert.deepEqual(looseCalls, [{ path: 'movie.int/op.mpg', size: looseOp.length }]);

  // 3. Overlay archive overrides both UPDATE07.int and movie.int
  const overlayCalls = [];
  const overlayGame = new GameFiles(
    new Map([
      ['startup.xml', rangeOf(startup)],
      ['movie.int', rangeOf(plainKif([['op.mpg', baseOp]]))],
      ['UPDATE07.int', rangeOf(plainKif([['op.mpg', updateOp]]))],
      ['.retrom/patches/alt-op/patch_movie.int', rangeOf(plainKif([['op.mpg', overlayOp]]))],
    ]),
    {
      overlayRoots: ['.retrom/patches/alt-op'],
      convertedMovie(path, hit) {
        overlayCalls.push({ path, size: hit?.size ?? null });
        return {
          blob: new Blob([Uint8Array.of(3)], { type: 'video/mp4' }),
          release() {},
        };
      },
    },
  );
  await overlayGame.open();
  const overlaySource = await overlayGame.movieSource('movie.int/op.mpg', permitsMP4);
  overlaySource?.release?.();
  assert.deepEqual(overlayCalls, [{ path: 'movie.int/op.mpg', size: overlayOp.length }]);
});
