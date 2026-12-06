// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveRuntimeNativeABI } from '../src/native/abi/index.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';
import { NATIVE_UNWRITTEN_WORD } from '../src/native/engine-message.mjs';
import { setFESControlPage, setFESControlValue } from '../src/native/fes-control-model.mjs';
import { driverWorld, setup, defineControl } from './fixtures/fes-control-driver-world.mjs';

for (const controlFirst of [348, 352]) {
  for (const type of [13, 14, 15]) {
    test(`derived raw control ${type} uses its own message interval at ${controlFirst}`, async (t) => {
      const abi = deriveRuntimeNativeABI({
        engineVersion: `2.6.7.${controlFirst}`,
        executableSha256: '07'.repeat(32),
        anchors: {
          mainCount: 879,
          blockSizes: [2856, 56, 28, 12],
          systemVoiceRows: 32,
          systemVoiceQueryWordIndex: -2555,
          features: { string8: false, freeType: false, m2Plane: false, redirectHeads: false },
          soundFirst: 170,
          drawEnable: 262,
          particleTaskMessageStart: 287,
          controlFirst,
          scriptNotifications: { 570: 406, 571: 409, 572: 408 },
          textCp932First: 413,
          screenMosaicFirst: 448,
          hasUtf8FromCP932At1063: false,
        },
      });
      assert.ok(abi);
      const world = await driverWorld(abi.profile);
      t.after(() => world.close());
      const h = await setup(world),
        object = await defineControl(h.api, type),
        messages = [],
        send = world.sendNativeEngine.bind(world);
      world.sendNativeEngine = (target, sender, message, ...rest) => {
        if (sender === h.id) messages.push(message);
        return send(target, sender, message, ...rest);
      };
      setFESControlPage(object, 0, 100, 20);
      setFESControlValue(object, 25, 0);
      await h.api.sync();
      const task = h.api.controls.validate(h.api.instance, object);
      assert.equal(task.model.state.loaded, true);
      assert.equal(task.model.state.value, 25);
      assert.equal(object.filePending, false);
      const canonicalLoad = type === 13 ? 353 : type === 14 ? 368 : 359,
        load = mapABIMessage(abi.profile, 'control', 'raw', canonicalLoad, type + 27);
      assert.equal(messages[0], load);
      if (type !== 13) assert.equal(object.direction, task.model.state.direction);
      const last = mapABIMessage(
          abi.profile,
          'control',
          'raw',
          type === 13 ? 358 : type === 14 ? 376 : 367,
          type + 27,
        ),
        context = {};
      assert.equal(
        await send(world.nativeTaskID(object.nativeTaskID), h.id, last + 1, 0, 0, context),
        NATIVE_UNWRITTEN_WORD,
      );
      assert.equal(context.nativeUnhandled, true);
    });
  }
}
