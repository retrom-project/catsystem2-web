# Offline particle plugin inventory

Run `npm run corpus:ppi -- /path/to/game --output .local/ppi-usage.json` before
choosing plugin work or acceptance scenes. This complements the existing format
corpus survey. It opens the normal `GameFiles` mounts and patch order, reads
scripts and PPI identity data, and performs no script/native execution or image,
audio or movie decoding. Normal startup does not invoke it.

`surveyPPIUsage(game, options)` also accepts an already opened resource provider,
including a range-backed ZIP provider. Tests may provide a known ABI `profile`;
ordinary directory use selects the executable profile normally. The optional
`implementations` and `verified` inputs describe the registry being reviewed.

The report keeps separate evidence levels:

- `sites` includes literal CST loads, controls, constant-false guards and names
  still requiring runtime state. Each load retains its source row, argument
  tokens, partially resolved input and effective plugin digest.
- Contiguous numeric assignments, known conditions, `str`/`strn` and single-pass
  `$str` concatenation can resolve inputs. Unknown values remain `null`; unrelated
  commands and flow boundaries discard local knowledge rather than invent zero.
- `example-name-hint` records a sample filename convention. An explicit entry
  path can still promote such a source into `scene-command` usage. Entry paths
  follow literal FES scene assignments and CST calls/transitions conservatively;
  they do not prove that runtime conditions are feasible.
- FES includes and macros expand through the existing parser. A resulting
  `particle3` row is a forwarding candidate until its external receiver is proved.
  KCS native loader definitions and string-pool mentions are references, not
  game-use counts. A unique startup mount role can establish a custom KCS
  container's namespace. A global update member may inherit the unique logical
  namespace of an existing member in the configured startup mounts; the report
  retains those mounts in `tableContexts` and labels the basis
  `unique-overridden-startup-member`. This establishes a loader namespace, not
  feasible execution. Patch-only members and members shared across different
  mount roles still need caller evidence. Unknown namespaces and decode errors
  remain visible. A short `particle3` row is not automatically a load or clear:
  only its actual system-script receiver can establish a default or a warning.
  Duplicate bare KCS names across mounted tables also remain unresolved instead
  of silently claiming that every namespace was read. Use the existing qualified
  container corpus survey to inspect those alternatives.
- `plugins` distinguishes file-only, example-only and scene-command use. Name
  implementation availability and exact verified identity are separate fields;
  an implemented but unverified body appears in `unverifiedImplementations`.
  Verification requires the raw ordinal-3 version, name and digest together.
  A reviewed `variant` requires that variant's definition to be present; a
  same-name default alone does not satisfy it. `implementation` records the
  selected definition's name without executing any lifecycle callbacks.

`--check` exits unsuccessfully for missing libraries/implementations, unresolved
analysis or parse errors. This is an explicit offline check, not a new admission
rule for playing a game. Static source evidence still needs a suitable short
runtime/scene test before it becomes gameplay or rendering acceptance.

Reports can contain private script rows and source paths. Keep real-game inputs,
reports and raw oracle evidence in ignored local storage. Public regression
fixtures use only authored scenes, archives, macros and PPI identity data.

For repeated or cross-game inventories, opt into a shared decode cache and compare
the new report against a prior survey:

```sh
node scripts/survey-ppi-usage.mjs /path/to/first-game \
  --cache-dir .local/script-cache --output .local/first.json
node scripts/survey-ppi-usage.mjs /path/to/next-game \
  --cache-dir .local/script-cache --compare .local/first.json --output .local/next.json
node scripts/survey-native-corpus.mjs .local/containers.json .local/corpus.json \
  --cache-dir .local/script-cache --compare .local/previous-corpus.json
```

`ScriptParseCache.open(directory)` creates the same optional cache for programmatic
`surveyPPIUsage(game, { cache, previous })` and
`surveyContainer(input, { cache, previous })` calls. Reuse it across games in one
process or open the same directory in separate processes. Omit `cache` or
`--cache-dir` to perform the complete analysis without cache storage. Cache use
does not alter `--check` or normal game startup.

Keys use the SHA-256 of the actual effective member bytes returned after archive
decryption and mount/patch selection, the format decoder, and a fingerprint of
the parser implementation, all its transitive local imports, dependency lock
and Node/runtime library versions. Neither the game name, filename, physical
archive digest nor executable identity supplies a content key. `.h` and `.fes` share one decoder;
the prepared-FES flag and narrow source bytes remain intact. The key identifies
the effective member representation, so a different compressed representation
can miss even if it decodes to the same facts.

Only origin-independent decode facts are stored: KCS instruction call operands
and strings, CST records, and decoded FES source bytes. KCS table binding, current
ABI semantics, plugin identities/registry, filename sample hints, includes,
macros and conservative entry paths are classified again in each survey.
Includes retain their current source digest and prepared flag, including a
missing include's `null` dependency. Decode failures are not cached. This cache
does not store or inherit a functional acceptance receipt, ABI registration or
admission decision.

`analysisCache` reports this survey's hits, misses, corrupt entries, I/O failures
and writes, with per-decoder hit/miss counts. Duplicate content can produce hits
within the first game. A warm hit still reads and hashes the effective resource;
it saves parsing rather than archive I/O. Records have checksums and structural
validation. Invalid, obsolete or unreadable records trigger fresh decoding;
unwritable storage is reported and leaves analysis available. Concurrent writers
publish private temporary files by atomic rename. They may duplicate decoding,
but do not share mutable results or depend on a persistent lock.

Each script's `analysis` distinguishes decoded-fact, current static-call-shape
and context digests from optional cache provenance. `nativeCalls` records KCS
operand shape, current table and semantic name. The PPI context digest also binds
the selected executable digest/profile, relevant current ABI declarations, include
dependencies, current library status and entry-path classification. `delta` compares scripts by kind and
case-insensitive effective name, counts added/removed/changed literal content,
identical decoded facts, changed contexts/call shapes and changed origins, and
lists shared facts under other names. Missing evidence remains `unknown`.
`executableChanged` compares actual PE SHA-256 digests, independently of display
names, and is `null` if either digest is unavailable. `profileChanged` is also
`null` when either profile is missing. Explicitly supplied profiles compare the
chosen ABI labels; they do not establish executable identity, which remains
unavailable when executable selection was bypassed.
Fact digests cover the reported inventory, not every instruction's behavior;
equal digests do not establish program equivalence.
Byte-identical KCS scripts in different executables can reuse parsing while all
their build contexts still require review. Equal static call shapes are reusable
analysis evidence; gameplay, native behavior and rendering still need their own
acceptance. Container comparisons match logical path (or filename) and role,
independent of manifest order; ambiguous matches are rejected.
Prior facts are indexed by digest, and fresh evidence rows are grouped by source
once. Lookup work scales with the inventories, evidence rows and the actual
multi-name output, rather than scanning whole reports for each script. Disabled
caching uses each reader's newly owned facts directly; cache consumers receive
independent objects and byte arrays.

The cache contains private decoded script data too. Keep it with ignored local
evidence; share it only with the same access scope as its inputs. Removing the
cache is safe and only causes the next survey to decode again.
