// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTION_ABI, motionVector } from '../src/motion/abi.mjs';
import { profiles, defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';

const bytes = (text) => new TextEncoder().encode(text),
  source = bytes(
    '#START\nnext IDLE\n#IDLE\nif ($7) call LOAD_DATA3\n#LOAD_DATA3\nbaseimg_pri (++$5-20)\n$6=$5\n$7=0\nbreak\n',
  ),
  priority = (world, draw) =>
    motionVector(world.graphics.get(draw.state.basePlane).graph.kx2, MOTION_ABI.base)[2];

// The shipped LOAD_DATA3 frontend queues one signed numeric priority and yields
// native -3. It neither captures another bitmap nor advances a complete frame.
for (const profile of ['grisaia-jp-engine-2.6.1.23', ...profiles]) {
  test(`${profile} baseimg_pri resumes the load script after updating its own base plane`, async () => {
    const world = await defaultFESWorld(profile, { 'screen.fes': source });
    try {
      const h = await loadDefaultFES(world);
      await h.task.tick();
      assert.equal(priority(world, h.draw), 1000);
      const frame = h.task.player.frameCount;
      h.instance.setGlobal(7, 1);
      await h.task.player.step(world.objects.objects.get(h.id).effectiveFrame);
      assert.equal(h.task.player.globals[5], 1, 'operand side effects execute once');
      assert.equal(h.task.player.globals[6], 1, 'the load continuation is reached');
      assert.equal(priority(world, h.draw), -19);
      assert.equal(h.task.player.frameCount, frame + 1, 'the FIFO drains in one normal FES frame');
      assert.equal(h.draw.state.baseImage, null, 'changing priority never captures a bitmap');
      assert.equal(h.instance.runtime.pendingRecords.length, 0);
      assert.equal(world.nativeEngine, undefined);
    } finally {
      await world.close();
    }
  });

  test(`${profile} queued baseimg_pri keeps its operand and default across a fresh World`, async () => {
    const world = await defaultFESWorld(profile, { 'screen.fes': source });
    let fresh;
    try {
      const h = await loadDefaultFES(world);
      await h.task.tick();
      assert.equal(h.instance.execute('baseimg_pri (++$5-20)').action, 'flush');
      assert.equal(priority(world, h.draw), 1000, 'priority changes at FIFO consumption');
      assert.equal(h.task.player.globals[5], 1);
      h.instance.setGlobal(5, 50);
      const saved = structuredClone(world.snapshot());
      fresh = await defaultFESWorld(profile, {}, { initialize: false });
      await fresh.restore(saved);
      const task = fresh.objects.objects.get(h.id).implementation,
        draw = fresh.graphics.drawTasks.get(h.surface);
      await task.player.step(fresh.objects.objects.get(h.id).effectiveFrame);
      assert.equal(priority(fresh, draw), -19, 'restore consumes the captured numeric word');
      assert.equal(task.player.globals[5], 50, 'restore does not reevaluate the expression');
      assert.equal(task.player.root.execute('baseimg_pri -7 (++$5)').action, 'flush');
      await task.player.step(fresh.objects.objects.get(h.id).effectiveFrame);
      assert.equal(priority(fresh, draw), -7);
      assert.equal(task.player.globals[5], 50, 'only the first operand is consumed');
      assert.equal(task.player.root.execute('baseimg_pri').action, 'flush');
      await task.player.step(fresh.objects.objects.get(h.id).effectiveFrame);
      assert.equal(priority(fresh, draw), 1000, 'an omitted operand restores the native default');
      assert.throws(
        () => task.player.root.execute('baseimg_pri ' + '1'.repeat(260)),
        /baseimg_pri token exceeds its 260-byte temporary/,
      );
      assert.equal(task.player.root.runtime.pendingRecords.length, 0);
      assert.equal(fresh.nativeEngine, undefined);
    } finally {
      await fresh?.close();
      await world.close();
    }
  });
}
