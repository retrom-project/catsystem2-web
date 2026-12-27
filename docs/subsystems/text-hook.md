# External TextHook (`RTXTTHK1`) Subsystem

`catsystem2-web` supports zero-latency external translation overlays through the
in-memory `RTXTTHK1` binary dictionary format (`src/native/text-hook.mjs`),
paired with CST display-record provenance (`src/native/text-provenance.mjs`)
and static regression enforcement (`scripts/check-text-hook-boundary.mjs`).

The subsystem translates text solely at the presentation boundary without
mutating guest KCS VM memory, CST archives, or native save files.

## 1. `RTXTTHK1` Binary Format

`CatSystem2` and `NativeWorld` accept an optional `textHook` option (`Uint8Array`
or `ArrayBuffer`, normalized across JS realms via `normalizeTextHookBytes` into
an owned `Uint8Array` copy; `null`/`undefined` disables TextHook).

All multi-byte integers are little-endian unsigned 32-bit (`u32`):

| Offset | Size | Field              | Contract                                                                                               |
| ------ | ---: | ------------------ | ------------------------------------------------------------------------------------------------------ |
| `0`    |    8 | `magic`            | ASCII `'RTXTTHK1'` (`52 54 58 54 54 48 4B 31`)                                                         |
| `8`    |    4 | `version`          | Must be `1` (`TEXT_HOOK_VERSION`)                                                                      |
| `12`   |    4 | `flags`            | Bit `0` (`TEXT_HOOK_FLAG_FONT_PRIORITY = 1`): prefer CJK fallback families over embedded/game JP faces |
| `16`   |  var | `speakers` section | `u32 count`, followed by `count` pairs of `(u32 keyLen, UTF-8 key, u32 valLen, UTF-8 value)`           |
| var    |  var | `byId` section     | Same section layout; maps script-qualified CST coordinates (or direct IDs) to translations             |
| var    |  var | `byText` section   | Same section layout; maps source text to translations                                                  |

Validation bounds and strict fail-fast rules:

- Minimum payload size is `28` bytes (16-byte header + three 4-byte section
  counts); maximum payload size is `64 MiB` (`MAX_TEXT_HOOK_BYTES`).
- Maximum entries per section is `2,000,000` (`MAX_SECTION_ENTRIES`); maximum
  individual key/value length is `1 MiB` (`MAX_STRING_BYTES`).
- Trailing bytes past the end of the `byText` section are rejected immediately.
- Invalid non-null JS types throw a `TypeError` prefixed with `RTXTTHK1`;
  malformed binary buffers throw an `Error` prefixed with `RTXTTHK1` across
  `decodeTextHookBinary`, `NativeTextHook.parse`, `new CatSystem2(...)`, and
  `new NativeWorld(...)`.

### Fail-fast UTF-8 Error Prefix Contract

Every key and value byte slice in `speakers`, `byId`, and `byText` is decoded
with `new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })` inside
`decodeUtf8Field()`. Invalid UTF-8 throws a standardized error preserving the
original `TypeError` as `cause`:

```text
RTXTTHK1 <section>[<i>] <key|value> is invalid UTF-8
```

where `<section>` is `speakers`, `byId`, or `byText`, `<i>` is the zero-based
entry index, and `<key|value>` identifies the failing field.

## 2. CST `byId` Provenance & Priority Chain

Games frequently reuse identical Japanese dialogue or speaker strings across
different scenes and blocks (e.g., `"はい"`, `"アリス"`). Text-only lookup
cannot disambiguate context-dependent translations.

### Provenance Flow (`src/native/text-provenance.mjs`)

When `world.textHook?.byId?.size > 0`:

1. **CST Extraction (`src/native/scene-data.mjs`)**: `0x147`, `0xde`, `0x409`,
   `0x40b`, `0x40d`, and `0x40e` attach `NativeSceneReader.recordSource(block, line)`
   — carrying `{ script, fileMarker, block, line, entry, kind, singleDialogueInBlock }`
   — to the destination VM address via `recordMachineTextSource()` without
   altering guest memory.
2. **Propagation**:
   - `lookupMachineTextSource()` checks exact `(address, bytes)` first, then a
     bounded recent-read ring (`MAX_RECENT_MACHINE_SOURCES = 32`) so KCS stack
     copies, `strcpy`, and `%s` forwarding retain provenance.
   - `NativeStringBank` (`0x114`/`0x115`/`0x116`, `src/native/string-bank.mjs`),
     `SCRIPT` replacements (`src/native/script-replacement.mjs`), and FES macro
     expansion (`src/fes/source.mjs`, `src/fes/instance.mjs`) propagate
     `TextSource` / `TextSourceSpan[]` metadata across `$str` expansion and
     wrapper literals (such as `【$str1001】`).
   - `FESStringDriver` (`src/native/fes-string-driver.mjs`) forwards spans into
     `NativeTextTask` / `NativeNVTextTask` (`src/native/text-task.mjs`).
3. **Production Text Sinks**:
   - **Sink 1 (`src/native/text-core.mjs`)**: `JSTextWriter` and `JSNVTextWriter`
     (CP932, UTF-8, NV, NV8) resolve full-record or multi-span `byId` matches
     and render CP932 translations as Unicode rows (`row[21] = 1`) with Chinese
     kinsoku and opening-quote indent.
   - **Sink 2 (`src/native/text-legacy.mjs`)**: `NativeLegacyTextTask` (kind 8,
     `0x7c` and message `103`) resolves via `byId` and appends Unicode rows while
     preserving the 40-byte wire row layout.
   - **Sink 3 (`src/native/text-log.mjs`)**: `NativeDisplayLogs` hooks before
     `cleanDisplayLog` / `wrapDisplayLog` across `append`, `0x2ba`/`0x3d1`/`0x43a`,
     `rebuild` (`0x2bb`/`0x40a`), and `remake`, wrapping Unicode backlog lines by
     display columns (CJK = 2, ASCII = 1) and tagging rows with `{ utf8: true, translated: true }`
     so `FESLogModel` renders them without double translation.

### Collision-Safe `byId` Lookup Priority

`NativeTextHook.#lookupById()` prevents cross-format collisions with bare
integer MTool keys and `.json` GalTransl keys:

1. Explicit direct `options.id` (or bare `options.line` only when `script`,
   `fileMarker`, `block`, and `entry` are all absent).
2. When `script` or `fileMarker` is present, only script-qualified
   `<candidate>\0<coord>` keys are queried across ordered normalized script
   candidates (exact, forward-slash normalized, lowercase, with/without `.cst`,
   and basename — never bare integers and never synthesized `.json` keys):
   1. `<cand>\0<block>:<line>` (when both `block` and `line` are present)
   2. `<cand>\0<entry>` (non-speaker only, when `entry` is present)
   3. `<cand>\0<line>` (when `block == null` and `line` is present)
   4. `<cand>\0<block>` (non-speaker only, when `singleDialogueInBlock` is true
      or `line == null`)
   - Speaker lookups (`preferSpeaker` or `kind === 0x21`) never match bare
     `<cand>\0<entry>` or `<cand>\0<block>` keys, preventing a speaker at
     `entry === 0` or `entry < blockCount` from colliding with a dialogue block.
3. If `byId` misses, resolution falls through to `byText`/`speakers` with exact
   match, `\r\n` normalization, `【speaker】` bracket stripping, outer whitespace
   and CatSystem2 tag peeling (`\c`, `\f`, `\p`, `\w`, `\x`, `\y`, `\id`, `\@`,
   `\n`, `\r`), inline ruby stripping (`[base/reading]`), and delimiter segment
   splitting. Emitted translations are recorded in the bounded
   `translatedOutputs` set (`MAX_TRANSLATED_OUTPUTS = 16384`) to prevent double
   translation.

### Portable Checkpoint Hydration

`NativeTextHook` itself is never serialized into checkpoints (`'textHook' in snap === false`),
and component wire snapshots (`NativeStringBank.snapshot()`,
`NativeTextTask.snapshot()`, `FESCoordinator.snapshot()`) stay free of
provenance fields.

Instead, `NativeWorld.snapshot()` attaches an optional, compact `textProvenance`
sidecar **only when active `byId` provenance exists**, capturing:

- KCS VM memory provenance per task (`snapshotMachineTextSources` /
  `restoreMachineTextSources`),
- `NativeStringBank.textSources` per handle,
- `NativeTextTask` `sourceEvents` provenance indices (so post-restore `op=2`
  reconfigure replays exact `byId` translations for `STRING` / `STRING8`), and
- pending `FESStringDriver` `objectTextSources` spans (so pre-drive `str` /
  `apend` / `name` flushes retain provenance after cold restore).

Backward compatibility and backlog resilience:

- Existing checkpoints without `textProvenance` restore cleanly without error.
- When `NativeDisplayLogs.append()` runs post-restore without explicit
  `speakerSource`/`textSource` (e.g., from a legacy checkpoint), it
  deterministically inspects loaded `'scene-data'` handles in `world.runtime.handles`
  matching `(sceneName, cstBlock)` to recover exact `block:line` / multi-line
  record sources when the text matches.
- `NativeDisplayLogs.hydrateRestoredTextHook()` re-seeds `translatedOutputs` for
  already-translated backlog rows (`row.translated` / `row.secondTranslated`),
  while `FESLogModel` passes `{ utf8, translated }` to generated `LOGSTRING`
  children so reopening the backlog never double-translates.

## 3. CJK `fontPriority` Policy

When `flags & TEXT_HOOK_FLAG_FONT_PRIORITY` is set:

- **Canvas2D glyph ordering (`src/engine.mjs`, `src/render/native-text.mjs`)**:
  `CatSystem2.textGlyphPriorityFamilies()` supplies simplified/traditional CJK
  fallback families (`CJK_TEXT_FALLBACKS.gbk` + `CJK_TEXT_FALLBACKS.big5`,
  excluding `FIXED_TEXT_FAMILY` and generic families) to `CanvasTextGlyphs`
  ahead of the game's primary font and `CatSystem2 Noto Sans JP`, while
  automatically yielding (`[]`) whenever the user/host configures an explicit
  `game.overlayFontName`.
- **FreeType backend (`src/native/text-parser.mjs`, `src/native/text-raster.mjs`)**:
  - With `fontPriority === true`, `font()` and `rasterFont()` select Canvas2D
    (`backend = 0`) without mutating the binary parser config buffer.
  - With `textHook.active === true` and `fontPriority === false`, FreeType
    remains active for glyphs present in the game's font and falls back
    per-glyph to Canvas2D whenever `advance() === 0` or `glyphNative() === null`
    for non-space characters.

## 4. Narrow-Keyed Userfont Lookup & Legacy Glyph Compatibility

### 4.1 Unicode Reverse Lookup for `userfont` Image Maps (`lookupNarrowCharacterMap`)

CatSystem2 games register custom bitmap glyphs (`userfont` / image-font atlases)
by their native 16-bit narrow code (for example, CP932 `0x8740` for `①`). When
`RTXTTHK1` translates CP932 dialogue into Unicode rows (`record[21] === 1`),
glyph lookups arrive as UTF-16 code units (for example, `0x2460`) rather than
narrow byte pairs.

`lookupNarrowCharacterMap(map, code, isUnicode, encoding, characterMap)` in
`src/native/data-text.mjs` bridges these lookups without mutating the source
`Map` (preserving `nativeTextPublicationWriter` structural invariants):

- Uses a `WeakMap`-cached narrow-code → UTF-16 reverse index keyed by
  `(encoding, characterMap)` and validated against `map.size` / key membership.
- Preserves explicit `null` entries distinctly from missing (`undefined`) entries.
- Wired into both production image-font paths:
  - **Kind 8 legacy text (`src/native/text-legacy.mjs`)**:
    `NativeLegacyTextTask.raster()` resolves `this.glyphMap` via
    `lookupNarrowCharacterMap()`.
  - **Kind 45/48/49 text (`src/native/text-core.mjs`)**:
    `JSTextWriter.shape()` resolves `this.fontImages` via
    `lookupNarrowCharacterMap()` for non-UTF-8 modes (`record[21] === 1 && mode !== 'utf8' && mode !== 'nv8'`).
- **Missing-image space fallback**: when a registered `userfont` entry lacks a
  valid 32-bit image bitmap (`!image || image.bpp !== 4`), both sinks emit
  ideographic space `0x3000` whenever `isUnicode` / `record[21] === 1`,
  preventing Unicode rows from substituting narrow CP932 `0x8140` (`U+8140`).

### 4.2 Legacy `2.3.x` / `2.5.1.x` Atlas Resampling (`legacyGlyphPixelOrigin`)

Dynamic ABIs for legacy `2.3.x` and `2.5.1.x` executables set
`abi.text.legacyGlyphPixelOrigin: true`. `NativeLegacyTextTask` threads
`legacyPixelOrigin` → `sourceRect.pixelOrigin` through `src/native/text-raster.mjs`
into `resampleBitmap()` (`src/native/image.mjs`), using integer-pixel crop
origins (`<< 15` bilinear origin, `> 2 * dst` box-average threshold, and
right/bottom cell clamping to prevent cross-cell bleed) while leaving
`2.6.1.63`/`2.6.1.67` fixed-point atlas behavior byte-identical.

### 4.3 Compact `2.5.2.x` Text Packet Guard (`textPacketHasBackendWord`)

Legacy `2.5.2.x` executables (`cp932RetainsImageFontBuffer: true`) use compact
188-byte CP932 text configuration packets whose tail ends before the newer
FreeType `backend` word. `textPacketHasBackendWord(bindings)` in
`src/native/text-task.mjs` verifies that the active `nativeConfig` layout covers
the trailing 4-byte backend slot before reading or writing it, avoiding
misinterpreting adjacent `fix` fields as FreeType backend selectors.

## 5. Static Boundary Enforcement (`scripts/check-text-hook-boundary.mjs`)

`npm run check` runs `node scripts/check-text-hook-boundary.mjs`, which parses
ASTs with ESLint's `Linter` to enforce three permanent invariants:

1. Every `ThrowStatement` in `src/native/text-hook.mjs` must construct an
   `Error`, `TypeError`, or `RangeError` whose message begins with `RTXTTHK1`.
2. Every `TextDecoder.decode()` call in `src/native/text-hook.mjs` must be
   wrapped inside a `try/catch` block whose handler throws an `RTXTTHK1`-prefixed
   error.
3. Every `resolveText()` and `resolveSpeaker()` call in the three production
   text sinks (`src/native/text-core.mjs`, `src/native/text-legacy.mjs`,
   `src/native/text-log.mjs`) must forward provenance options as its second
   argument.
