# JavaScript M2 native family

[`emote.mjs`](../../src/native/emote.mjs) registers task 54, FES type 33 and the
reviewed game IDs 906–933, 965–966, 1025, 1027–1030 and 1047–1048.
[`emote-commands.mjs`](../../src/native/emote-commands.mjs) translates VM words,
float values, ordered CP932 dictionaries, strings, writebacks and return/control
codes into [`M2Task`](../../src/native/emote-task.mjs) messages.
[`M2Owner`](../../src/native/emote-owner.mjs) owns immutable documents and settings;
[`emote-fes.mjs`](../../src/native/emote-fes.mjs) drives JS M2PLANE motion and commands.
No wrapper calls an original EXE handler or DLL export.

Mid-era unregistered builds can reuse the existing native M2 implementation when
[`mid-emote-evidence.mjs`](../../src/native/abi/mid-emote-evidence.mjs) recognizes
the complete reviewed creation/receiver/owner group. The proof binds kind54's
allocation and constructor, its vtable and physical fields, load/release/busy and
body-variable packets, imported EmoteCreate device, view initialization, FES
driver and Main906/907/908/909/921/925. Address operands retain caller/callee identity;
record/packet IDs, member offsets, local branches and return controls stay
literal. A version label, table length or M2PLANE marker cannot supply this proof.
Bound callees also need their own contracts: model lookup returns the selected
map payload, busy reads the model's active/controller fields, and history append
assembles and commits a 28-byte record through its own queue. The common queue's
20-byte copy and every pop return path are checked separately; a callable address
or an entry prologue does not establish those operations.
The intentionally narrow compiler shapes may fail to recognize a compatible
build; that retains its previous fallback rather than inventing a new rejection.

Sound query lookups, scene-history aliases and common active records have separate
proofs. Only the reviewed slots are promoted; other M2 commands and tail aliases
retain their previous statuses. The active-record proof includes the producer,
owned 20-byte queue copy/pop, FES receiver switch and its lock/null-reference
branches. Each World resolves these two newly registered common bindings from
its executable bytes, so a same-version structural fallback without this proof
keeps the previous pending behavior. Observation data never decides dispatch.

Additional model subcontracts qualify Main910–920, 924, 926–931 and 962
individually through `mainSlots`. Each needs its complete wrapper, the actual
extended-switch destination, receiver return paths, controller-zero lookup and
the relevant attribute, variable, inertia, spline, color or fade operations.
The variable maps keep their string ownership, exact byte comparison and physical
record fields; a valid target address alone is insufficient. A conflicting slot
or subfeature leaves the other proved entries available.

Main962 aliases the existing dictionary wrapper for message531. Its receiver
ignores the key and resets **all parameter scales** to one, dirties the variable
owner and retains frame speeds. Null and empty dictionaries perform no reset;
every item in a nonempty dictionary invokes that reset. This behavior is also
confirmed by executing the corresponding original functions from another
registered native build against authored trees. The later model's mode/fade
fields have different offsets: reusable semantics and the common JavaScript
implementation do not establish compatibility with the mid-era recognizer.

The body group checks token parsing, owned 24-byte strings/vectors, model and
controller selection, DIF application and the bounds refresh. Main917 retains
its immediate/animated argument; Main926 serializes the resolved selection,
including the first available code and `$` for an empty descriptor, rather than
echoing an input containing keep markers. Both are checked against original
receiver code, with a second native build executing the selection query.
Blink/lip setters check their configuration, reset and automatic-variable paths.
Disabling lip also clears its cached envelope, allowing the same high-level
window to restart a flow after re-enabling it; an original later-build CPU reset
and an ordinary VM toggle regression cover this effect.
Without a model, mode, fade, blink and lip setters remain inert; the body query
writes an empty string. Sound association also forwards the level-capture
property to the existing sound task before installing or stopping lip data.

Main922/923 separately prove the settings constructor, XML reader/writer, every
referenced key and default, owned model/part records and their destruction paths.
Reading settings updates the shared configuration without reconfiguring live
models; Main932 explicitly applies it to every owned model, including restarting
automatic blink/lip state. It preserves immutable PSB documents. Missing model
settings use motion/effect defaults of one, fade zero and inertia level 100;
the writer retains the native signed integer format and omits that model-level
inertia value. Per-part level/enable values retain their previous defaults.

Main933 proves the model-name producers, ordered model and variable traversal,
owned variable records, float formatting, UTF-8/CP932 conversion and actual
clipboard carrier/imports. The original output is CF_TEXT, with bank ID, file,
character, motion and sorted variable/value rows. It uses the existing native
clipboard service. Empty reports and unavailable clipboard services leave it
untouched; browser permission failure retains the wrapper's control-two return.
Tests supply an isolated clipboard implementation and never write the user's
desktop clipboard. Reporting neither advances nor mutates the model.

The sound association's necessary per-frame dependency is independently proved:
M2 raw209 sends `{destination, count}` to the Sound receiver, which supplies an
80-item PLV/PCM level window. Its proof includes task creation, the device owner,
both message cases, packet offsets, critical-section and timer imports, ring/PLV
copy paths and the M2 lip consumer. Only a verified build or matching current
structural bytes supply `sound.m2LevelArrayMessage`; diagnostic observations do
not participate. This narrow route reuses the existing level backend and does
not enable the absent sound-frame or sidecar messages 219/220/221.

Together these independent groups cover the 23 additional mid-era entries
910–920, 922–924, 926–933 and 962. The corpus inventory records 17 of these in
static KCS calls and ten actually reached before the unrelated particle-plugin
boundary. Body set/query are the most frequent observed pair; settings and the
report are also tested through ordinary VM calls despite no dynamic hit in that
route. An independently loaded real role PSB provides a short render/ownership
check; that is separate from reaching a role through the original story. The
normal story currently stops at an unimplemented particle plugin, so it does not
establish natural role-scene completion.

The separate Main955/958/960 key queries also require the shared Sound owner,
formatted arguments and control-one results, complete recursive 184-byte key
records, temporary string ownership, CP932-aware lowercasing and exact key
comparison. Each getter independently validates its current volume, master
volume or mute field. All return 100 on a missing key; only mute maps its `-1`
sentinel to zero. `soundKeyQueries` lists only the individually proved slots.
A mismatch preserves that slot's previous unknown protection; other key queries
are not enabled by this proof.

Native save loading also reaches two separately qualified tail operations. The
Main961 selector alias requires the four-word/64-byte-name packet, raw509 switch
entry, controller-zero lookup, selector owner fields, empty/nonempty branches and
owned string lifetime. Main971's last-path index requires its null `-1` result,
the complete count-minus-one getter and the related path append/count layout.
Neither qualification grants the other tail operations or expands the M2 driver
proof; a conflict keeps that slot's existing unknown protection.

The authored VM/model tests exercise argument order, result/control words,
program ownership and model release. Optional original-PE regressions use
`CATSYSTEM2_MID_EMOTE_FIXTURES` pointing to an ignored directory containing
`2.6.1.{58,63,67,68}.exe`. They check the native positive group, marker-bearing
stubs, conflicting receivers/lookups/imports/layouts, partial proof and rebasing.
Original game bytes and browser receipts remain outside Git.

External DIF chains, persistent DEFVAL pins, action queues, automatic blink,
sound-clock lip, inertia and spline controllers feed the PSB animation and
geometry API. Common task messages preserve float32 position/scale/angle,
packed color/tone/depth, display and pause state. Settings XML has the captured
UTF-8/CRLF shape and original key order. Touch queries select the DIF color-table
key and table index; they do not approximate this lookup as geometric picking.

The effect/hit-variable command commits one PSB player update immediately after
the variable writes, including when no World frame passes. The resulting geometry
is available to bitmap capture in that same Script callback. A changed visible
pose releases the retained Skip pose through the existing model rule; unchanged
poses retain it. This does not tick the World, execute a Script VM, or advance
the external DIF frame clock. Checkpoints retain the committed player/geometry
state without replaying the effect command during restore.
This immediate update requires a selected face-expression descriptor: absent or
short `MOTNAME` declarations do not provide one. A valid descriptor with an empty
hit-variable list still receives the update. The distinction comes from the
profile declaration, not a nonempty DIF file or hit-variable array; it is derived
again on restore and does not add checkpoint fields.

Main113 composes the current native scene before reading its bitmap. It shares
StageRenderer's ordered compositor and callback phases, using the native capture
priority interval `[0, 65535)`. Capture does not present, retire presentation dirty
state, record a frame, tick the World or execute a Script. Recording continues to
read the completed presented framebuffer. The capture scope restores the caller's
render target, depth attachment, viewport, clip and shared GPU bindings, including
when composition rejects; readback preserves separate draw/read framebuffer bindings.
Normal rendering retains its default presentation and recording behavior.

Main1027 copies the formatted action name into the existing M2 action service
and returns its explicitly initialized zero VM word. Message551 starts the action
without writing the wrapper's result slot. The action retains its own string value
when the Script buffer changes, and cold restore preserves that state without
replaying the command. Missing models leave the initialized result unchanged.

The original FES command functions for m2eff/m2att/m2fspeed/m2prmscale/m2iner,
m2enable_blink/lip, m2splay and m2draw are no-ops in this ABI. The JS driver
preserves them. Active load/body/color and m2enable_eff paths use task messages.
Message545 is an unsigned fade-duration request; message535 affects only the
non-PSB image fallback, not PSB textures. Image-only M2 inputs are explicitly
unsupported by this PSB implementation. The SDK task is a SimplePlane placeholder; its reserved table entries remain
reserved. Existing oracle fixtures and [M2 evidence](../subsystems/emote-js.md) define the
observed behavior, including busy timing and retained output after Skip.

World restore retains each M2 graph's render order and the next allocation sequence
before advancing a frame. Dormant task shells restore their owner mapping and saved
graph without consuming new render orders; normal task creation still allocates one.

Main1055–1061 implement the separately declared `emodef` family. Main1055 loads
`config.int/emodef.xml` and its character/pose XML tables through ordinary resource
priority. Tables belong to the calling Script, survive its existing context
checkpoint, and are discarded with that Script. Reload replaces the vectors;
an absent or invalid document retains the previous scalar texture scale and stop
label, matching the native loader's clearing order.

Main1056 formats the emotion name, selects a size by ID, adds caller corrections
to the emotion position, and applies signed 32-bit percentage arithmetic. Small
textures are selected only below scale 50 when the definition enables them; their
output scale doubles. A missing size/name clears X/Y, preserves the caller's scale
word, and writes `dummy`. Main1057 counts entries, Main1058/1059 read their name
and label by zero-based vector index, Main1060 reads the stop label, and Main1061
looks up a character/pose/emotion ID tuple's correction. Name matching is exact;
XML sequence gaps terminate each table. Outputs use native CP932 strings.

This implementation uses existing semantic registrations and does not infer an
ABI from a slot number. Main1062 is a separate language-path substitution operation
and retains its earlier behavior; it is not an emotion-definition release call.
Portable ordinary-VM tests cover loading, resolution, missing results, Script
isolation, reload and cold runtime checkpoints. The optional
`CATSYSTEM2_EMODEF_EXE` test checks the original resolver and queries in the
identified private 2.6.1.90 executable; that binary is not shipped.
