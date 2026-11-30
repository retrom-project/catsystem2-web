// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { PSB } from '../src/formats/psb.mjs';
import { EmoteDocument } from '../src/emote/document.mjs';
import { NativeEmoteDevice } from '../oracle/m2-device-original.mjs';
import { emotePSBFixture, encodeAuthoredPSB } from './fixtures/emote-psb-fixture.mjs';

const root = () => structuredClone(new PSB(emotePSBFixture()).root);
const pixels = Uint8Array.from([
  0, 0, 255, 255, 0, 255, 0, 255, 255, 0, 0, 255, 255, 255, 255, 255,
]);
const rgba = Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);

test('PSB3/PSB4 and PSZ preserve motion/controller data and cache canonical textures', async () => {
  for (const version of [3, 4]) {
    const r = root();
    r.metadata.format = 'emote';
    r.metadata.version = 1;
    r.object.body.motion.base.layer[0].frameList[0].easing = [0, 0.2, 1, 0.8];
    const bytes = encodeAuthoredPSB(r, [pixels], { version }),
      compressed = deflateSync(bytes),
      psz = new Uint8Array(16 + compressed.length),
      b = new DataView(psz.buffer);
    psz.set([80, 83, 90, 0]);
    b.setUint32(4, compressed.length, true);
    b.setUint32(8, bytes.length, true);
    psz.set(compressed, 16);
    for (const input of [bytes, psz]) {
      const document = await EmoteDocument.open(input, { name: 'authored' });
      assert.equal(document.containerVersion, version);
      assert.equal(document.motionVersion, Math.fround(3.03));
      assert.equal(document.metadata.version, 1);
      assert.equal(document.variables.get('pose').frameList[1].label, 'target');
      assert.deepEqual(document.motion('body', 'base').layer[0].frameList[0].easing, [
        0,
        Math.fround(0.2),
        1,
        Math.fround(0.8),
      ]);
      assert.deepEqual(document.texture('tex').rgba, rgba);
      assert.equal(document.texture('tex'), document.texture('tex'));
      assert.equal(document.icon('tex', 'dot').texture, document.texture('tex'));
      assert.deepEqual(new PSB(bytes).resource(0), pixels);
    }
  }
});

test('per-icon run-length textures retain origin and decode both literal and repeated runs', () => {
  const r = root();
  delete r.source.tex.texture;
  r.source.tex.icon.dot = {
    width: 4,
    height: 1,
    originX: 2,
    originY: 3,
    type: 'RGBA8',
    compress: 'RL',
    pixel: { resource: 0 },
  };
  const bytes = Uint8Array.from([0, 0, 0, 255, 255, 128, 255, 0, 0, 128]),
    document = new EmoteDocument(new PSB(encodeAuthoredPSB(r, [bytes]))),
    icon = document.icon('tex', 'dot');
  assert.deepEqual(
    icon.texture.rgba,
    Uint8Array.from([255, 0, 0, 255, 0, 0, 255, 128, 0, 0, 255, 128, 0, 0, 255, 128]),
  );
  assert.equal(icon.originX, 2);
  assert.equal(icon.originY, 3);
  assert.equal(icon.left, 0);
});

test('prepared atlases preserve the first texture read when the source or bounds can change', async () => {
  const bytes = encodeAuthoredPSB(root(), [pixels]),
    texture = { width: 2, height: 2, rgba: rgba.slice() },
    preparedAtlas = { name: 'tex', resource: 0, storedWidth: 2, storedHeight: 2, texture },
    open = () => EmoteDocument.open(bytes.slice(), { preparedAtlas });
  const unchanged = await open();
  assert.equal(unchanged.texture('tex'), texture);
  assert.equal(unchanged.texture('tex'), texture);

  const borrowed = await open();
  borrowed.psb.resource(0)[0] = 11;
  assert.equal(borrowed.texture('tex').rgba[2], 11);
  assert.notEqual(borrowed.texture('tex'), texture);

  const cropped = await open();
  cropped.sources.get('tex').texture.truncated_width = 1;
  assert.equal(cropped.texture('tex').width, 1);
  assert.notEqual(cropped.texture('tex'), texture);

  const released = await open();
  released.discardPreparedAtlas();
  assert.notEqual(released.texture('tex'), texture);
  assert.deepEqual(released.texture('tex').rgba, rgba);

  const sealed = Object.seal(await open()),
    replacement = new PSB(bytes.slice());
  replacement.resource(0)[0] = 29;
  sealed.psb = replacement;
  assert.equal(sealed.psb, replacement);
  assert.equal(sealed.texture('tex').rgba[2], 29);

  const frozen = Object.freeze(await open());
  assert.deepEqual(frozen.psb.resource(0), pixels);
  assert.throws(() => (frozen.psb = replacement), TypeError);
  assert.notEqual(frozen.texture('tex'), texture);
  assert.deepEqual(frozen.texture('tex').rgba, rgba);
});

test('cropped RGBA8 textures keep stored row stride and alpha at an unaligned resource offset', () => {
  const r = root();
  Object.assign(r.source.tex.texture, {
    width: 3,
    height: 3,
    truncated_width: 2,
    truncated_height: 2,
  });
  const atlas = Uint8Array.from({ length: 3 * 3 * 4 }, (_, index) => index * 7);
  const encoded = encodeAuthoredPSB(r, [atlas]),
    resourceOffset = new PSB(encoded).resource(0).byteOffset,
    offset = (1 - resourceOffset) & 3,
    backing = new Uint8Array(encoded.length + offset);
  backing.set(encoded, offset);
  const psb = new PSB(backing.subarray(offset)),
    document = new EmoteDocument(psb),
    decoded = document.texture('tex');
  assert.equal(psb.resource(0).byteOffset % 4, 1);
  assert.deepEqual([decoded.width, decoded.height], [2, 2]);
  assert.deepEqual(
    decoded.rgba,
    Uint8Array.of(14, 7, 0, 21, 42, 35, 28, 49, 98, 91, 84, 105, 126, 119, 112, 133),
  );
  assert.deepEqual(psb.resource(0), atlas);
});

test('incompatible documents, texture formats and truncated resources fail at their data boundary', () => {
  for (const change of [
    (r) => (r.id = 'unrelated'),
    (r) => (r.version = NaN),
    (r) => (r.metadata.format = 'unrelated'),
  ]) {
    const r = root();
    change(r);
    assert.throws(
      () => new EmoteDocument(new PSB(encodeAuthoredPSB(r, [pixels]))),
      /Unsupported E-mote/,
    );
  }
  const r = root();
  r.source.tex.texture.type = 'unknown';
  const unsupported = new EmoteDocument(new PSB(encodeAuthoredPSB(r, [pixels])));
  assert.throws(() => unsupported.texture('tex'), /texture type unknown/);
  r.source.tex.texture.type = 'RGBA8';
  const truncated = new EmoteDocument(new PSB(encodeAuthoredPSB(r, [pixels.subarray(0, 12)])));
  assert.throws(() => truncated.texture('tex'), /size mismatch/);
  r.source.tex.texture.truncated_width = 3;
  const crop = new EmoteDocument(new PSB(encodeAuthoredPSB(r, [pixels])));
  assert.throws(() => crop.texture('tex'), /truncated texture exceeds resource dimensions/);
  delete r.source.tex.texture.truncated_width;
  const bounds = new EmoteDocument(new PSB(encodeAuthoredPSB(r, [pixels])));
  bounds.sources.get('tex').icon.dot.left = 2;
  assert.throws(() => bounds.icon('tex', 'dot'), /outside its texture/);
  assert.throws(() => bounds.motion('body', 'absent'), /Unknown E-mote motion/);
});

test(
  'authored PSB3 and PSB4 JS texture decoding matches the original DLL upload',
  {
    skip: !process.env.CATSYSTEM2_EMOTE_DLL && 'requires private CATSYSTEM2_EMOTE_DLL',
  },
  async () => {
    const driver = new Uint8Array(await readFile(process.env.CATSYSTEM2_EMOTE_DLL));
    assert.equal(
      createHash('sha256').update(driver).digest('hex'),
      '85eb459e94e74ab608f649eb7fb440f2526e90aaa1af7276ed01dc10018903ce',
    );
    const device = await NativeEmoteDevice.open(driver);
    try {
      for (const version of [3, 4]) {
        const bytes = encodeAuthoredPSB(root(), [pixels], { version }),
          document = await EmoteDocument.open(bytes),
          player = await device.createPlayer(bytes);
        const texture = [...device.d3d.objects.values()].find(
          (o) => o.kind === 'Texture9' && o.width === 2 && o.height === 2,
        );
        assert.ok(texture);
        assert.deepEqual(document.texture('tex').rgba, device.d3d.frame(texture.pointer).rgba);
        player.close();
      }
    } finally {
      device.close();
    }
  },
);

test('unverified E-mote versions warn once with identity and use the same JS document implementation', async () => {
  const r = root(),
    messages = [];
  r.version = 3.04;
  r.metadata.version = 2;
  const bytes = encodeAuthoredPSB(r, [pixels]),
    options = { name: 'authored-unverified', warn: (message) => messages.push(message) };
  new DataView(bytes.buffer, bytes.byteOffset).setUint16(4, 5, true);
  const first = await EmoteDocument.open(bytes, options),
    second = await EmoteDocument.open(bytes, options);
  assert.equal(messages.length, 1);
  assert.match(
    messages[0],
    /authored-unverified.*5\/.*\/2, sha256=[0-9a-f]{64}; continuing with emote-js/,
  );
  assert.deepEqual(first.texture('tex').rgba, second.texture('tex').rgba);
});

test('multi-source E-mote documents retain psb bytes until all expected textures load and then release them', async () => {
  const r = root();
  r.source.other = {
    texture: { width: 2, height: 2, type: 'RGBA8', pixel: { resource: 1 } },
  };
  const bytes = encodeAuthoredPSB(r, [pixels, pixels]),
    texture = { width: 2, height: 2, rgba: rgba.slice() },
    doc = await EmoteDocument.open(bytes, {
      preparedAtlas: { name: 'tex', resource: 0, storedWidth: 2, storedHeight: 2, texture },
    });
  assert.equal(doc.texture('tex'), texture);
  assert.ok(doc.psb.b?.bytes instanceof Uint8Array);
  assert.deepEqual(doc.texture('other').rgba, rgba);
  assert.equal(doc.psb.b, null);
});
