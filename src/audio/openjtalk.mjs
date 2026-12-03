// SPDX-License-Identifier: MPL-2.0
/** Create the optional synthesis owner only after the caller resolves resources. */
export async function createOpenJTalk({ dictionary }) {
  if (typeof Worker === 'undefined') {
    const { createOpenJTalkBackend } = await import('./openjtalk-backend.mjs');
    return createOpenJTalkBackend({ dictionary });
  }
  const worker = new Worker(new URL('./openjtalk.mjs', import.meta.url), { type: 'module' }),
    pending = new Map();
  let next = 0,
    closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    worker.terminate();
    for (const request of pending.values())
      request.reject(new Error('Open JTalk session is closed'));
    pending.clear();
  };
  worker.onmessage = ({ data }) => {
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if (data.error) request.reject(new Error(data.error));
    else request.resolve(data.result);
  };
  worker.onerror = (event) => {
    for (const request of pending.values())
      request.reject(new Error(event.message || 'Open JTalk worker failed'));
    close();
  };
  const send = (type, data, transfer = []) => {
    if (closed) return Promise.reject(new Error('Open JTalk session is closed'));
    const id = ++next;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      try {
        worker.postMessage({ id, type, ...data }, transfer);
      } catch (error) {
        pending.delete(id);
        reject(error);
      }
    });
  };
  try {
    const entries = dictionary instanceof Map ? [...dictionary] : Object.entries(dictionary),
      copies = entries.map(([name, bytes]) => [name, Uint8Array.from(bytes)]);
    await send(
      'open',
      { dictionary: copies },
      copies.map(([, bytes]) => bytes.buffer),
    );
  } catch (error) {
    close();
    throw error;
  }
  return {
    synthesize({ voice, ...options }) {
      if (!(voice instanceof Uint8Array))
        return Promise.reject(new TypeError('Open JTalk requires model bytes'));
      const bytes = Uint8Array.from(voice);
      return send('synthesize', { options: { ...options, voice: bytes } }, [bytes.buffer]);
    },
    close,
  };
}
// The same finite module is the dedicated worker entry; the normal import does
// not load WASM, a dictionary or a model until createOpenJTalk is invoked.
if (
  typeof globalThis.WorkerGlobalScope !== 'undefined' &&
  globalThis instanceof globalThis.WorkerGlobalScope
) {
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
        globalThis.postMessage({ id: data.id, error: error.message });
      }
    });
  };
}
