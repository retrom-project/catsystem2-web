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
