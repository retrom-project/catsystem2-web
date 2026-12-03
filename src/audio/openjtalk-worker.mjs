// SPDX-License-Identifier: MPL-2.0
// Explicit dedicated worker entry; importing the API preserves caller handlers.
let session,
  queue = Promise.resolve();
globalThis.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try {
      if (data.type === 'open') {
        const { createOpenJTalkBackend } = await import('./openjtalk-backend.mjs');
        session = await createOpenJTalkBackend({ dictionary: new Map(data.dictionary) });
        globalThis.postMessage({ id: data.id, result: null });
      } else if (data.type === 'synthesize') {
        const result = await session.synthesize(data.options);
        globalThis.postMessage({ id: data.id, result }, [result.pcm16.buffer]);
      } else throw new Error('Unknown Open JTalk worker operation');
    } catch (error) {
      globalThis.postMessage({ id: data.id, error: error.message, code: error.code });
    }
  });
};
