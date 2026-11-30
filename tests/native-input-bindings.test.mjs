// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { NativeConfiguration } from '../src/native/config.mjs';
import { NativeInput } from '../src/native/input.mjs';
import { NativeInputBindings, browserVirtualKey } from '../src/native/input-bindings.mjs';
function fixture() {
  const messages = [],
    input = new NativeInput({
      dispatch: async (...args) => {
        messages.push(args);
        return 0;
      },
    }),
    config = new NativeConfiguration({ profile: 'nekopara-vol3-engine-2.6.1.76' }),
    bindings = new NativeInputBindings(input, config);
  input.register({ owner: 4, bounds: [0, 0, 100, 100] });
  input.pointer(10, 10);
  const row = config.keys.rows[0];
  row.name = 'Authored confirm';
  row.enabled = 1;
  row.keyboard.set([13, 90, 0, 0]);
  row.mouse[0] = 1;
  row.joypad[0] = 5;
  return { input, config, bindings, messages };
}
test('physical keyboard alternatives and a short pointer tap retain separate native press/release frames', async () => {
  const { input, bindings, messages } = fixture();
  bindings.key('keyboard', 90, true);
  bindings.sample();
  await input.tick(1);
  assert.deepEqual(messages.at(-1), [4, 4, 0, 1]);
  assert.equal(input.keys[1], 1);
  assert.equal(input.sources[1], 1);
  bindings.key('keyboard', 90, false);
  bindings.sample();
  await input.tick(2);
  assert.deepEqual(messages.at(-1), [4, 4, 0, 1]);
  bindings.sample();
  await input.tick(3);
  assert.deepEqual(messages.at(-1), [4, 4, 0, 0]);
  bindings.mouse(0, true);
  bindings.mouse(0, false);
  bindings.sample();
  await input.tick(4);
  assert.deepEqual(messages.at(-1), [4, 4, 0, 1]);
  assert.equal(input.sources[0], 2);
  bindings.sample();
  await input.tick(5);
  assert.deepEqual(messages.at(-1), [4, 4, 0, 0]);
});
test('native repeat flags and a held handled key preserve the original timer and routing order', async () => {
  const { input, config, bindings, messages } = fixture();
  bindings.key('keyboard', 13, true);
  bindings.sample();
  await input.tick(1);
  for (let frame = 2; frame <= 40; frame++) {
    bindings.sample();
    await input.tick(frame);
  }
  assert.equal(messages.filter((m) => m[1] === 4).length, 1);
  bindings.releaseAll();
  bindings.sample();
  await input.tick(41);
  config.keys.rows[0].rep_keyboard[0] = 1;
  bindings.key('keyboard', 13, true);
  for (let frame = 42; frame <= 76; frame++) {
    bindings.sample();
    await input.tick(frame);
  }
  assert.equal(messages.filter((m) => m[1] === 4 && m[3] === 1).length, 4);
});
test('wheel pulses use source16 and configured joystick enablement controls standard gamepad inputs', async () => {
  const { input, config, bindings } = fixture();
  config.keys.rows[0].mouse[1] = 7;
  bindings.wheel(false);
  bindings.sample();
  assert.equal(input.sources[1], 16);
  assert.equal(input.keys[1], 1);
  bindings.sample();
  assert.equal(input.keys[1], 0);
  const pad = { connected: true, axes: [0, 0], buttons: [{ pressed: true }] };
  bindings.gamepad([pad]);
  bindings.sample();
  assert.equal(input.keys[0], 0);
  config.keys.enableJoypad = 1;
  bindings.setJoypad(1);
  bindings.gamepad([pad]);
  bindings.sample();
  assert.equal(input.sources[0], 4);
});
test('browser virtual keys retain native numeric keypad and modifier values', () => {
  assert.equal(browserVirtualKey({ code: 'KeyZ' }), 90);
  assert.equal(browserVirtualKey({ code: 'Numpad8' }), 104);
  assert.equal(browserVirtualKey({ code: 'ControlRight' }), 17);
  assert.equal(browserVirtualKey({ code: 'KeyZ', keyCode: 229 }), 0);
});

test('a fresh host drops restored device samples and keeps author input', async () => {
  const prior = fixture();
  prior.config.keys.enableJoypad = 1;
  const direction = prior.config.keys.rows[4];
  direction.enabled = 1;
  direction.joypad[0] = 1;
  prior.bindings.keyboard({ code: 'Enter' }, true);
  prior.bindings.gamepad([{ connected: true, axes: [0, -1], buttons: [] }]);
  prior.bindings.sample();
  assert.equal(prior.bindings.query(0, 0), 1);
  assert.equal(prior.bindings.query(4, 0), 4);
  prior.bindings.keyboard({ code: 'KeyZ' }, true);
  prior.bindings.contact(3, 5, 6, 'down');
  prior.bindings.wheel(false);
  prior.bindings.pointerActivation = true;
  prior.bindings.tap(2);
  prior.bindings.logicalDown.add(6);
  prior.bindings.setPulse(7, 2);

  const { input, bindings, messages } = fixture();
  bindings.configuration.restore(prior.config.snapshot());
  bindings.restore(prior.bindings.snapshot());
  bindings.resetPhysicalDevices();
  assert.equal(bindings.browserKeys.size, 0);
  assert.equal(bindings.events.length, 0);
  assert.equal(bindings.contacts.size, 0);
  assert.equal(bindings.touchEvents.length, 0);
  assert.equal(bindings.pointerActivation, false);
  assert.equal(bindings.pulses.length, 0);
  assert.equal(bindings.query(0, 0), 0);
  assert.equal(bindings.query(4, 0), 0);
  assert.equal(bindings.query(6, 0), 1);
  assert.equal(bindings.injected[7], 2);

  bindings.sample();
  await input.tick(1);
  assert.equal(bindings.query(2, 0), 1);
  assert.equal(bindings.query(0, 1), 0);
  assert(
    !messages.some(([, message, index, down]) => message === 4 && down && [0, 4].includes(index)),
  );
  bindings.keyboard({ code: 'Enter' }, true);
  bindings.gamepad([{ connected: true, axes: [0, -1], buttons: [] }]);
  bindings.sample();
  assert.equal(bindings.query(0, 0), 1);
  assert.equal(bindings.query(4, 0), 4);
});

test('startup preferences can enable a pad after bindings exist while the script gate stays independent', () => {
  const { config, bindings } = fixture(),
    pad = { connected: true, axes: [0, 0], buttons: [{ pressed: true }] };
  assert.equal(config.keys.enableJoypad, 0);
  bindings.gamepad([pad]);
  bindings.sample();
  assert.equal(bindings.query(0, 0), 0);
  // WinMain reads setup.xml after the browser creates its bindings.
  config.keys.enableJoypad = 1;
  bindings.gamepad([pad]);
  bindings.sample();
  assert.equal(bindings.query(0, 0), 4);
  bindings.setJoypad(0);
  bindings.gamepad([pad]);
  bindings.sample();
  bindings.finishFrame();
  assert.equal(bindings.query(0, 0), 0);
  config.keys.enableJoypad = 0;
  config.keys.enableJoypad = 1;
  bindings.gamepad([pad]);
  bindings.sample();
  assert.equal(bindings.query(0, 0), 0);
  bindings.setJoypad(1);
  bindings.gamepad([pad]);
  bindings.sample();
  assert.equal(bindings.query(0, 0), 4);
});

for (const profile of ['grisaia-jp-engine-2.6.1.23', 'utatemeguri-engine-2.5.3.19']) {
  test(`${profile} mouseReleaseUpdatesSampled preserves wheel pulses and same-frame mouse clicks`, () => {
    const config = new NativeConfiguration({ profile }),
      input = new NativeInput({ configuration: config }),
      bindings = new NativeInputBindings(input, config);
    const confirm = config.keys.rows[0],
      wheelUp = config.keys.rows[1],
      wheelDown = config.keys.rows[2];
    confirm.enabled = wheelUp.enabled = wheelDown.enabled = 1;
    confirm.mouse.fill(0);
    confirm.mouse[0] = 1;
    wheelUp.mouse.fill(0);
    wheelUp.mouse[0] = 6;
    wheelDown.mouse.fill(0);
    wheelDown.mouse[0] = 7;

    // Wheel pulses survive sample() on the pulse frame and clear on the following frame.
    bindings.wheel(true);
    bindings.sample();
    assert.equal(bindings.query(1, 0), 16);
    assert.equal(input.keys[4], 1);
    assert.equal(input.sources[4], 16);
    bindings.sample();
    assert.equal(bindings.query(1, 0), 0);
    assert.equal(input.keys[4], 0);

    bindings.wheel(false);
    bindings.sample();
    assert.equal(bindings.query(2, 0), 16);
    assert.equal(input.keys[8], 1);
    bindings.finishFrame();
    assert.equal(bindings.query(2, 0), 0);

    // Same-frame fast mouse press+release delivers one sampled press frame then releases.
    bindings.mouse(0, true);
    bindings.mouse(0, false);
    bindings.sample();
    assert.equal(bindings.query(0, 0), 2);
    assert.equal(input.keys[0], 1);
    assert.equal(input.sources[0], 2);
    bindings.sample();
    assert.equal(bindings.query(0, 0), 0);
    assert.equal(input.keys[0], 0);

    // Multi-frame hold then release still clears sampled immediately on the release frame.
    bindings.mouse(0, true);
    bindings.sample();
    assert.equal(bindings.query(0, 0), 2);
    bindings.mouse(0, false);
    bindings.sample();
    assert.equal(bindings.query(0, 0), 0);

    // Same-frame release followed by re-press keeps the button pressed.
    bindings.mouse(0, true);
    bindings.sample();
    assert.equal(bindings.query(0, 0), 2);
    bindings.mouse(0, false);
    bindings.mouse(0, true);
    bindings.sample();
    assert.equal(bindings.query(0, 0), 2);
    bindings.sample();
    assert.equal(bindings.query(0, 0), 2);
    bindings.releaseAll();

    // cancelWheel still clears pending pulses.
    bindings.wheel(true);
    bindings.cancelWheel();
    bindings.sample();
    assert.equal(bindings.query(1, 0), 0);
  });
}
