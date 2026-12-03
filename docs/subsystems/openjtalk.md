# Optional Japanese synthesis backend

`createOpenJTalk({dictionary})` in `src/audio/openjtalk.mjs` creates an optional
synthesis owner. The caller resolves dictionary and model bytes from its own
GameFiles source. Importing the API loads neither WASM nor those resources.
The public API never changes a caller's Worker message handler; its explicit
module Worker entry is included in the ordinary dependency closure.

The session provides asynchronous `synthesize({text, voice, speed, pitch,
volume})` and synchronous `close()`. Text is a JavaScript string; the backend
encodes Windows CP932 for the reviewed Shift-JIS dictionaries. Speed is a ratio
(default 1), pitch is semitones (default 0), and volume is dB (default 0).
The result is `{sampleRate, channels: 1, pcm16: Int16Array}`. Sampling frequency
comes from the model. Empty, unpronounceable text returns an empty PCM array;
invalid resources and actual synthesis/allocation failures reject. Resource
rejections carry the internal `CATSYSTEM2_OPENJTALK_RESOURCE` code across the
Worker boundary; allocation, artifact and protocol errors retain their errors.

A dedicated Worker owns the runtime and serializes synthesis requests.
`close()` rejects outstanding requests and terminates that owner. Buffers sent
to it are copies, so dictionary/model inputs remain available to the caller.
Returned PCM is an independent transferable buffer. No WASM pointer, worker
handle or private resource is part of a persistent checkpoint. Environments
without Worker support use the same synthesis implementation directly.

The backend retains one loaded model identity. That identity is invalidated
before attempting a replacement, including a failed replacement. Restoring A
after a malformed or incompatible B therefore reloads A. HTS's half-tone
setter assigns the current condition; consecutive +2, +2 and 0 requests do
not accumulate pitch. Output counts become visible only after allocation,
and the JS boundary checks the return status and count/pointer invariant.

## Implementation and reproducibility

The backend compiles upstream Open JTalk **1.11**, its bundled MeCab, and HTS
Engine API **1.10**, under their modified BSD licenses. It does not execute a
game DLL or use operating-system speech voices. The authored C boundary keeps
the reviewed text analysis order and converts generated speech to signed
PCM16 with saturation and truncation. The production dictionary interface
currently accepts Shift-JIS; other encodings are rejected before synthesis.

```sh
python3 scripts/prepare-native-openjtalk.py --emsdk /path/to/emsdk-3.1.74
```

The prepare script pins official source archive SHA256s, Emscripten 3.1.74,
compiler options and exports. Its only upstream portability change replaces
HTS's glibc-specific `fpos_t` field access with standard `ftell`. ASCII-escaped
Shift-JIS headers avoid compiler-dependent source encoding. The generated
manifest includes source, wrapper and prepare-script identities, artifact
sizes and hashes. The build validates the fixed glue/WASM identities and all
manifest artifacts. Code, notices and corresponding source are distributed;
dictionary sources, compiled dictionaries, voice models, original DLLs and
game installation files are excluded. CI retains only those explicit public
Open JTalk artifacts for release assembly.

## Verification boundary

Public tests cover artifact provenance, source-bundle exclusions, dictionary
encoding admission, Worker dependency closure, optional import and message
handler preservation. Optional real-resource tests compare all five reviewed
Mei models and parameter combinations against original stream PCM hashes:

```sh
CATSYSTEM2_OPENJTALK_RESOURCES=/private/resource-root \
  node --test tests/openjtalk-synthesis.test.mjs
```

`native-openjtalk-oracle.py` executes the hash-checked original DLL in the
pinned private Wine host. It follows the real engine's separate WAVE-format
and stream-PCM methods, including sample offsets/counts. The native default
thread control word is measured independently of graphics/PPI threads.
Original binaries, dictionaries, models and raw waveform evidence remain in
ignored local storage. Exact PCM comparison and browser backend tests do not
by themselves establish naturally reached settings, gameplay or Retrom
Product Launch behavior; those belong to the caller's integration tests.

## Game text streams

The reviewed late-engine sound contract uses Main 1070–1073 to format UTF-8
text and dispatch sound records 225–227. These records carry the bank/group,
optional decoder-prefix milliseconds and a pointer to text at byte 288. The
original stream converts UTF-8 to CP932 before synthesis, queries the WAVE
format separately, and reads signed-16 mono PCM through the stream method.

`NativeTextToSpeech` reads `APP/ttstable` from the immutable startup document.
The table supplies the physical dictionary directory, default model ID, model
paths and dB gain. `TTS/id`, `TTS/speed` and `TTS/tone` preferences select the
model, float32 speed ratio and pitch in semitones. Missing models or dictionaries
fail the load with the native zero/minus-one result, including rejected model
or dictionary resources; another model is never substituted. Table paths retain native
backslash semantics, while dictionary and model files use physical mounted-file
reads, matching the original DLL's file input.

FES `getconf`/`setconf use_jtalk` and `GAME/use_jtalk` preferences default to zero.
Disabled calls perform no dictionary/model reads or backend initialization.
Switching off prevents subsequent synthesis; ordinary sound controls continue
to govern an already loaded voice. Generated PCM has a sound-bank owner outside
the file-preload LRU. Release, stop during synthesis and World teardown invalidate
pending attachment. Checkpoints retain text, model path and synthesis parameters,
then regenerate the same source PCM before restoring audio position and queues;
no DLL/WASM pointer, worker or waveform is serialized.

The newly recovered behavior uses a verified executable contract or a bounded
connected compiler shape. The latter ties all four text producers to the actual
225–227 dispatch branches, the constructed JTalk stream and its PCM reader,
including the UTF-8/CP932 imports and option-frame division. A same-version
structural fallback, table length, marker or table file does not grant it.
Other settings/compiled layouts retain the prior dispatch until independently
proved. Relocation, withheld identity/version and changed receiver, constructor,
conversion or PCM targets are checked directly against an original image.
The original group wrappers store their selector at +4 while the type receiver
reads +8; their zero-initialized type field is preserved and tested with nonzero
types and group IDs. The original Windows voice-selection dialog is not replaced
by a new browser menu. Existing native preferences still select reviewed table
rows, including their ordinary missing-model result.
