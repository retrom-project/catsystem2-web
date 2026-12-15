# JavaScript particle plugins

`JSPluginRuntime` executes JS callbacks, never DLL code. A definition has a
name, implemented host API (2.1 or 2.2), and optional construct/init/exec/stop/
destruct callbacks. Each receives an instance with public particle records,
parameters, attachment state, named host services and private `state`.
`module.shared` contains module-wide numeric/data state shared by all instances.
Neither private nor shared checkpoint data may contain callbacks or borrowed host
objects; immutable implementation functions remain in the registry.

`start()` calls Init with frame0 and before `0xffffffff`. The first Exec retains
that before sentinel; later calls receive the preceding executed frame. Stop
executes even if already stopped when explicitly requested; ordinary close
invents no second Stop after one has completed. Restart retains public particle
memory and calls Init again, matching the original object lifetime. Releasing
the last instance releases its module statics. Callbacks are synchronous and
cannot reenter the host or create another instance.

The parameter object/buffer is reused and refreshed from the caller's 32
registers before each callback; plugin writes to it do not alter those registers.
The 148-byte particle buffers and vector/vertex accessors also survive every
frame. Their stores round to float32; host math retains the recovered operation
order. The original recursive PPF.abs anomaly is an explicit non-returning
operation error. Version2.1 adds Z shift, and2.2 adds resource bytes and render/
sampler state. The **implemented API** gates these services, independent of an
unverified file's reported version, so the warning policy does not become a
version rejection elsewhere in the host.

Attachment getters update base/position/display when the graph resolves. A lost
graph retains its preceding fields; the -1 sentinel clears them. Texture bytes
and GPU uploads remain owned by StageRenderer; plugins receive their texture
width/height, record UVs, blend mode and state overrides. They do not own another
renderer or WebGL context. The runtime clock is an injected engine clock; no
plugin host timer is created.

Snapshots store module statics, instance private data, particle bytes,
registers, attachment fields, frame/active flags, state overrides and both RNG
streams. Fresh restore runs neither construct nor Init. It needs the JS
implementation and external resource/attachment services, not a DLL or native
heap. A restore in a fresh registry warns about an unverified identity once.
The current checkpoint contract is edited in place; there are no old readers
or development snapshot migrations.

The basename selects the default implementation. The small verified list records
name, PPI version and SHA-256, with an optional stable `variant` key for a proved
behavioral difference. That complete identity selects the definition's matching
`variants` entry; a version number alone cannot select a variant. When a shipped
filename has no direct implementation by basename, an exact verified `(version,
SHA-256)` match against an implemented entry resolves to that canonical
implementation (and its declared variant if any), allowing byte-identical
binaries shipped under alternate filenames (such as `mirror.ppi` matching
`wc_mirror.ppi` or `wc_*.ppi` aliases) to run without mis-aliasing unverified
same-name binaries. Algorithms do not inspect file hashes. Other versions or
hashes under an implemented basename produce one console warning and use the
default implementation. A bounded,
best-effort file read recognizes the export3 constant for diagnostics; unfamiliar
or truncated data without a known original identity reports `unknown` and still
continues a supported name.
The recorded version is the original DLL's ordinal3 declaration. It is separate
from a JS definition's implemented host API: rising3/spiral declare2.0 and use the
JS2.1 services; several spell DLLs declare2.2 while consuming those same services.
A recognized raw declaration takes precedence over frozen metadata. The frozen
declaration supplies a fallback only for a known complete identity whose raw
getter shape is not recognized. The identity checker compares every registered
image with the existing native module's actual getter, then ordinary registry
resolution; implementation API values never serve as the original-version oracle.
Verified variants have separate module statics and the same Exec-before-Init
guard. Default module keys remain the basename. Fresh restore selects the current
proved definition from the saved identity, reads shared data through the saved
module key and runs neither construct nor Init. Variant keys are implementation
metadata, not extra supported file basenames or a new checkpoint format.
This never maps an executable, resolves imports, runs initialization or validates
a complete component/format contract. At the registry and `JSPluginRuntime` layer,
missing implementations fail explicitly with `CATSYSTEM2_PPI_UNSUPPORTED`,
including their name, observed version and digest. At the scene/native particle
task layer (`Particles.command` and `NativeParticleTask`), unimplemented plugins
and missing KCS `.ppi` files degrade to an empty inactive bank and record
structured diagnostics (`particles.unsupported`, `particles.events`,
`nativeDiagnostic`, and `CatSystem2.status().unsupported`) so story scripts do
not terminate fatally on long-tail effects. Unregistered engine/native
IDs keep their existing explicit errors. [Open JTalk text streams](openjtalk.md)
are implemented through the sound consumer with original dictionaries/models;
passing their names to this PPI host remains unsupported. This particle host
contract does not by itself certify another E-mote build or plugin identity.

The SDK's compiled `sample_rain.ppi` reports1.0, while its adjacent C++/header
source describes2.1. The original inspected2.x loader rejects the1.0 binary;
its filename is not evidence of equivalence with `rain.ppi`2.1. The1.0 support
choice is isolated in9.7. No alias or speculative layout conversion is introduced.

Run the independent version check with
`node scripts/check-ppi-identities.mjs --root /private/sha-ppi-directory`.
It loads each original through the quarantined oracle without Init or Exec,
and requires raw/read, native/getter, metadata and resolved identity to agree.
The corresponding regression accepts `CATSYSTEM2_PPI_IDENTITY_FIXTURES` or the
existing scene/environment fixture directory variables. No original bytes or
private inspection receipt is added to the distribution.

The host and algorithms are now the product default. The old DLL loader is
quarantined under oracle/ and is never included in the distribution. Node tests cover warnings,
unsupported identities, shared lifetimes, attachments, buffered writes,
close/load races, fresh checkpoints and the existing authored DLL oracle's raw
records/RNG at irregular frames. No private game EXE or new patch/injection
probe is used by the public host differential.

## Reviewed implementations

The JS registry contains the twelve reviewed NEKOPARA plugin names, happy 2.1,
the [scene effects](ppi-scene-effects.md), the
[expression and spell families](ppi-expression-effects.md) and the
[environment effects](ppi-environment-effects.md). They share the same host and
proved algorithm primitives. Selection follows the default/verified-variant
identity policy above, with no game allowlist. Unknown versions continue under
the warning policy.

| Implementation              | State owned by JS                                                                                  |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| blur                        | Slice vertices, transform, jitter, colors and counters                                             |
| cmnptcl                     | Plist configuration, emission, private position/velocity, lifetime and compacting active array     |
| dash                        | Head/tail records, travel, fading and module-wide activation count                                 |
| em_angry                    | Scale/rotation stages and growing trails                                                           |
| em_double                   | Timed four-direction displacement                                                                  |
| em_note                     | Random Hermite paths and activation                                                                |
| em_question / em_question_a | Distinct state machines, including the A build's permanent state3                                  |
| em_sweat                    | Hermite motion and fading trails                                                                   |
| happy                       | Random activation, directed velocity, angular drift and absolute-frame fade phases                 |
| modify / hanabi             | Leader/tail or radial emission, cached velocity and opacity phases                                 |
| rising3 / spiral            | Hermite trails, leader grouping, module counter and finite record reuse                            |
| paper                       | Coloured falling paths, grouped fading trails and a separate module CRT random stream              |
| sakura                      | Random-length atlas petal paths, rotating leaders and shrinking depth-ordered trails               |
| star                        | Seven fan paths, reusable atlas tails, randomized opacity and finite private retirement            |
| rubble                      | Randomized fragment splines from a three-dimensional launch line, spin and retained final records  |
| dust                        | Finite rise/fall paths, biased atlas selection and retained completed records                      |
| matrix_rain / matrix_snow   | Layered scalar mesh transforms, warm emission, spin and depth recycling                            |
| ice / ice2                  | Grouped random paths, independent CRT stream, flash stages and distinct opacity policies           |
| bang2 / photon / a_photon   | Radial velocity phases or ellipsoid-to-centre paths and cached activation                          |
| exprode / prism             | Animated cloud stages or line groups with recycled followers                                       |
| numeric story effects       | Reviewed atlas meshes, fan/envelope trails, radial/wandering emission and lit moving boxes         |
| fall_spark                  | Additive falling paths, per-vertex tints and short shrinking trails                                |
| filmnoise                   | Flicker, scratch and noise record groups                                                           |
| rain                        | Atlas selection, warm start, emission, velocity and lifetime                                       |
| square                      | Warm-started tilted falling coloured quads, three-phase opacity and parameter-triggered shift/zoom |
| steam                       | Random emission line/path, warm start and alpha phases                                             |

The kernels retain observed quirks: centered quads' third Y uses texture width,
cmnptcl color deltas wrap as bytes, dead records compact from the end, rain/dash
movement advances once per Exec, and zero-length splines retain their original
NaN behavior. No SDK sample is substituted for a different shipped algorithm.
All mutable path/particle buffers are allocated per instance and reused by Exec.

[Baseline records](../../tests/fixtures/ppi-js-plugins-golden.json) freeze all twelve
DLLs at Init, six frames and Stop. [Motion records](../../tests/fixtures/ppi-js-motion-golden.json)
add fifteen authored cases with nondegenerate paths, tail grouping, rapid resets,
radius/gravity emission, equal-frame callbacks, parameter/attachment changes and restart. These contain
public output bytes, RNG hashes and reviewed private velocity/lifetime/state fields, with no DLL or private game resources.
Both use the normal script environment's x87 control word0x007f. Existing0x037f
and changed-control-word evidence remains oracle evidence, outside the selected
JS cross-call contract. The differential requires **exact bytes**, control flags,
render/sampler states and RNG state; no floating tolerance was widened.
Fresh JS checkpoints continue each motion case against the frozen DLL output.
Each Exec also runs with TypedArray construction prohibited by the test.

To refresh the motion evidence with privately held original plugins:

```sh
node scripts/record-ppi-js-oracle.mjs --root /private/ptclpi --output tests/fixtures/ppi-js-motion-golden.json
node --test tests/differential/ppi-js-plugins.test.mjs
```

The recorder uses the existing public DLL lifecycle oracle and host-side read-only state fields, never an EXE,
patch or injected probe. Input and recorder hashes prevent stale frozen inputs.
The shipped DLL hashes in the small verified list identify the reviewed builds;
the default Node differential itself needs no private binary.

## Happy 2.1

`happy` uses the existing 2.1 host and owned 148-byte particle records. Its first
eight registers are X/Y, scale percent, speed percent, initial displacement,
fade-in end, hold end and fade-out end. The phase boundaries use absolute private
particle age; they are not three relative durations. Movement advances once per
Exec, while age advances by the unsigned frame difference converted by the
native float/integer path. Equal-frame callbacks still move particles.

Init resets the private 28-byte-equivalent state and preselects every particle's
velocity/spin, but starts with no active particles. One in fifteen integer RNG
results activates another particle. Direction selection normalizes a random XY
vector and tries at most ten samples; the last sample remains valid even if it
misses the preferred cone. Float and integer RNG streams stay independent.
The original yellow-white `0xffffeb` tint, texture quad/UVs and random Z depth are
preserved. This implementation does not use attachment offsets or modify blend,
sampler or render states. It consumes the ordinary texture and geometry owner.

Only the live first register controls suppression: values below -9000 stop
respawning completed particles, while existing particles finish their fade.
The remaining settings are captured by Init. Stop itself leaves particle bytes
unchanged; the host still stops the bank. Restart retains the public buffer and
runs Init again. Private arrays belong to the instance and survive fresh
checkpoints without a DLL or callback in saved data.

The original happy DLL's bytes are identical in two surveyed packages; this is
a shared plugin implementation, with no game selector. Its small verified entry
records PPI 2.1 and SHA-256. Unknown happy versions/hashes retain the registry's
existing warn-and-continue policy; other unimplemented names still fail.

The [authored lifecycle scenarios](../../tests/fixtures/ppi-happy-scenarios.mjs)
and [frozen public records](../../tests/fixtures/ppi-happy-golden.json) cover
emission/respawn, irregular and equal-frame calls, suppression, restarts, zero
particles and unsigned deltas. Records, private states and both RNG streams
match the existing original-DLL oracle exactly at 68 captured boundaries with
control word 0x007f. The tests also continue from a fresh JS checkpoint, change
irrelevant attachment input and prohibit new typed arrays during Exec.
The generator `scripts/record-ppi-happy-oracle.mjs --plugin /private/happy.ppi
--output tests/fixtures/ppi-happy-golden.json` uses authored parameters and the
public DLL lifecycle host; raw reverse-engineering data and game textures stay
outside Git.
