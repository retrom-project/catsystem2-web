// SPDX-License-Identifier: MPL-2.0
/** Create the optional synthesis owner only after the caller resolves resources. */
export async function createOpenJTalk({ dictionary }) {
  if (typeof Worker === 'undefined') {
    const { createOpenJTalkBackend } = await import('./openjtalk-backend.mjs');
    return createOpenJTalkBackend({ dictionary });
  }
  const worker = new Worker(new URL('./openjtalk-worker.mjs', import.meta.url), { type: 'module' }),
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
    if (data.error)
      request.reject(Object.assign(new Error(data.error), data.code ? { code: data.code } : {}));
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
