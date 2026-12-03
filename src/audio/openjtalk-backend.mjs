// SPDX-License-Identifier: MPL-2.0
import { encodeNativeCP932 } from '../native/cp932.mjs';

const resourceFailure = (message) =>
  Object.assign(new Error(message), { code: 'CATSYSTEM2_OPENJTALK_RESOURCE' });

async function loadModule() {
  let module;
  try {
    module = await import(new URL('../../vendor/native_openjtalk.mjs', import.meta.url));
  } catch (error) {
    if (typeof document !== 'undefined' || error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    module = await import(
      new URL('../../.local/vendor/openjtalk/native_openjtalk.mjs', import.meta.url)
    );
  }
  return module.default();
}
/** Owns only caller-provided dictionary/model bytes, never game or OS voices. */
export async function createOpenJTalkBackend({ dictionary }) {
  const entries = dictionary instanceof Map ? [...dictionary] : Object.entries(dictionary);
  const files = new Map(entries);
  for (const name of ['char.bin', 'matrix.bin', 'sys.dic', 'unk.dic'])
    if (!(files.get(name) instanceof Uint8Array))
      throw new Error('Missing Open JTalk dictionary file: ' + name);
  const header = files.get('sys.dic');
  const charset = new TextDecoder().decode(header.subarray(40, 72)).split('\0')[0];
  if (charset.replaceAll('_', '-').toUpperCase() !== 'SHIFT-JIS')
    throw resourceFailure('Unsupported Open JTalk dictionary charset: ' + charset);
  let module = await loadModule(),
    owner = 0,
    voiceIdentity;
  const string = (bytes) => {
    const pointer = module._malloc(bytes.length + 1);
    if (!pointer) throw new Error('Open JTalk string allocation failed');
    module.HEAPU8.set(bytes, pointer);
    module.HEAPU8[pointer + bytes.length] = 0;
    return pointer;
  };
  try {
    module.FS.mkdir('/dictionary');
    for (const [name, bytes] of entries) {
      if (!/^[\w.-]+$/.test(name) || !(bytes instanceof Uint8Array))
        throw new Error('Invalid Open JTalk dictionary entry');
      module.FS.writeFile('/dictionary/' + name, bytes, { canOwn: true });
    }
    const path = string(new TextEncoder().encode('/dictionary'));
    try {
      owner = module._cs2_jtalk_open(path);
    } finally {
      module._free(path);
    }
    if (!owner) throw resourceFailure('Open JTalk dictionary could not be opened');
  } catch (error) {
    module = null;
    throw error;
  }
  let queue = Promise.resolve();
  return {
    synthesize(options) {
      const result = queue.then(async () => {
        if (!module) throw new Error('Open JTalk session is closed');
        const { text, voice, speed = 1, pitch = 0, volume = 0 } = options;
        if (typeof text !== 'string' || !(voice instanceof Uint8Array))
          throw new TypeError('Open JTalk requires text and model bytes');
        if (![speed, pitch, volume].every(Number.isFinite))
          throw new TypeError('Open JTalk synthesis parameters must be finite');
        const digest = Array.from(
          new Uint8Array(await crypto.subtle.digest('SHA-256', voice)),
          (byte) => byte.toString(16).padStart(2, '0'),
        ).join('');
        if (!module) throw new Error('Open JTalk session is closed');
        if (digest !== voiceIdentity) {
          // A failed replacement clears the native engine. The next request
          // must reload even if it returns to the previous voice.
          voiceIdentity = undefined;
          module.FS.writeFile('/voice.htsvoice', voice);
          const path = string(new TextEncoder().encode('/voice.htsvoice'));
          try {
            if (!module._cs2_jtalk_voice(owner, path))
              throw resourceFailure('Open JTalk voice could not be opened');
            voiceIdentity = digest;
          } finally {
            module._free(path);
          }
        }
        const input = string(encodeNativeCP932(text));
        try {
          const status = module._cs2_jtalk_synthesize(owner, input, speed, pitch, volume);
          if (status === -2) throw new Error('Open JTalk PCM allocation failed');
          if (status < 0) throw resourceFailure('Open JTalk synthesis failed');
          const count = module._cs2_jtalk_samples(owner),
            pointer = module._cs2_jtalk_pcm(owner);
          if (
            (status === 0 && (count !== 0 || pointer !== 0)) ||
            (status !== 0 && (!count || !pointer))
          )
            throw new Error('Open JTalk returned an inconsistent PCM result');
          return {
            sampleRate: module._cs2_jtalk_rate(owner),
            channels: 1,
            pcm16: Int16Array.from(module.HEAP16.subarray(pointer >>> 1, (pointer >>> 1) + count)),
          };
        } finally {
          module._free(input);
          module._cs2_jtalk_refresh(owner);
        }
      });
      queue = result.catch(() => {});
      return result;
    },
    close() {
      if (!module) return;
      module._cs2_jtalk_close(owner);
      owner = 0;
      module = null;
    },
  };
}
