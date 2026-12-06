// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { NativeGlobalFile } from '../src/native/persistence.mjs';
import { NativeHandles } from '../src/native/handles.mjs';
import { NativeSceneData, nativeSceneData } from '../src/native/scene-data.mjs';
import { FESPanelImages } from '../src/native/fes-panel-driver.mjs';
import { dataWorld } from './fixtures/data-world.mjs';

const profile = 'grisaia-jp-engine-2.6.1.23';
function largeFile() {
  const file = new NativeGlobalFile(77, 0x80000);
  file.write(1, new Uint8Array(600000).fill(0x51));
  return file;
}
function appendAcrossBucket(file) {
  assert.equal(file.growthBytes, 0x80000);
  file.write(2, new Uint8Array(600000).fill(0x27));
  assert.equal(file.used, 1200016);
  assert.equal(file.capacity, 0x180000);
  assert.equal(file.read(1)[599999], 0x51);
  assert.equal(file.read(2)[599999], 0x27);
}

test('scene history extra restores the owning ABI allocator before later writes', () => {
  const handles = new NativeHandles(),
    data = new NativeSceneData(),
    scene = handles.add('scene-data', data),
    file = handles.add('global-file', largeFile()),
    services = { handles, profile };
  data.history.appendPath('chapter', 1);
  nativeSceneData(0x3d2, [scene, file], null, services);
  const restored = nativeSceneData(0x3d3, [scene, 0], null, services).value;
  appendAcrossBucket(handles.get(restored, 'global-file'));
  assert.equal(handles.get(file, 'global-file').used, 600008);
});

test('save-panel restored files retain the current World allocator', async (t) => {
  const world = await dataWorld(profile),
    panels = new FESPanelImages(world, { cacheFor() {}, lookup() {} }),
    object = { nativeType: 12, panel: { save: { file: largeFile().snapshot() } } };
  t.after(() => world.close({ flushFiles: false }));
  appendAcrossBucket(panels.saveFile(object));
});

test('native slot loads bind the owner allocator before appending another large record', async (t) => {
  const bytes = await largeFile().file(),
    world = await dataWorld(
      profile,
      {},
      {
        storage: {
          read: async (name) => (name === 'save0000.dat' ? bytes : null),
          write: async () => true,
        },
      },
    );
  t.after(() => world.close({ flushFiles: false }));
  appendAcrossBucket(await world.saveSlots.load('save0000.dat'));
});

test('gallery persistence uses the owner allocator when extending an existing file', async (t) => {
  const storage = new Map([['gallery.css', await largeFile().file()]]),
    world = await dataWorld(
      profile,
      {},
      {
        storage: {
          read: async (name) => storage.get(name) ?? null,
          write: async (name, bytes) => {
            storage.set(name, bytes);
            return true;
          },
        },
      },
    );
  t.after(() => world.close({ flushFiles: false }));
  await world.galleries.writeEntry('gallery.css', 2, new Uint8Array(600000).fill(0x27));
  const result = await NativeGlobalFile.fromFile(storage.get('gallery.css'), 0x80000);
  assert.equal(result.used, 1200016);
  assert.equal(result.read(1)[599999], 0x51);
  assert.equal(result.read(2)[599999], 0x27);
});
