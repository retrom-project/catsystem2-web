# Expression and spell particle effects

These implementations use the ordinary JS plugin registry, shared PPI host,
particle records, native texture upload, projection and stage renderer. No
game selector, executable interpreter or extra rendering service is involved.
The verified identity table records each reviewed binary independently; a
shared filename or PPI version is not evidence of a shared algorithm.

## Expression kernels

| Names                                                        | Recovered behavior                                   |
| ------------------------------------------------------------ | ---------------------------------------------------- |
| em_notice / em_common / em_suprise / em_dis / em_exclamation | Timed symbol, atlas and displacement phases          |
| asease / em_oko / warukira / ohanaburst                      | Random bursts, expanding radii and repeated emission |
| em_down / em_silent                                          | Repeated streaks and state-dependent opacity         |
| em_sigh / em_kyupin / kirakira                               | Moving trails, directional flashes and sparkle paths |
| em_shy                                                       | Grouped diagonal strokes and fade phases             |

The reviewed 2.1 builds of em_angry, em_note, em_question and em_sweat match
their existing kernels under the tested native contracts. The reviewed 2.1
em_double returns from its shake phase to a wait phase and then shakes again;
the reviewed 2.2 build remains in its shake phase. The complete registered
name/version/SHA selects `em-double-2.1`. An unfamiliar file merely reporting
2.1 retains the default behavior and warning, as described in [the registry
contract](ppi-js.md). Public RGB edits survive opacity changes, and integer
direction selection retains signed wrap behavior.

## Spell kernels

The original ring/wc_aoi, wc_thunder, wc_mirror, wc_prism, wc_slash and wc_steam
images declare2.2 through ordinal3. wc_dark and the round images declare2.1.
Their JS definitions implement host API2.1. Registry identity versions record the
original getter independently of the host service level used by the algorithm.

| Names                 | Recovered behavior                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| ring / wc_aoi         | One verified binary under two basenames; grouped expanding rings and delayed tails                                      |
| wc_dark               | Random curved trajectories, gravity and cyclic emission                                                                 |
| wc_thunder            | Pulse heads/tails, four atlas cells and module-owned CRT random state                                                   |
| wc_mirror / wc_prism  | Orbit-facing beams with two/four colored vertices respectively                                                          |
| wc_roundy / wc_roundz | Four/five mesh strips per controller, distinct mesh/UV data, transforms and normal-based lighting                       |
| wc_slash              | Hermite ribbon subdivision, a fixed tip and three opacity phases                                                        |
| wc_steam              | Random Hermite paths with mean-length tangents, independent warm phases, optional blending and movement-facing rotation |

wc_thunder's CRT generator is separate from the host's integer and floating
random streams. It belongs to module shared state, survives fresh restore and
restart, and is released with the last instance. The round effects reserve one
controller record and four/five mesh records per complete group; incomplete
groups keep their existing public records. Matrices retain each original
float32 product/addition and quantized trigonometric input. wc_slash retains
the original strict capacity boundary when emitting subdivisions.

wc_steam shares the existing steam implementation through explicit definition
parameters. The existing steam definition retains its prior tangent magnitude,
warm phase order and blending. The WC definition preserves public RGB,
selects the proved tangent rule, and reads its two additional options. Its
orientation changes only during the three motion phases, not during reset.

The original wc_dark zero-count object has an active leader but no populated
leader table. Extended artificial timelines can read uninitialized native
memory. That undefined lifecycle is not certified; the JS zero-count bank
performs no particle work. Nonempty buffers, including the original script's
particle count, are covered by the recorded differential.

The additional sixteen WC identities found only in self-referencing sample
scripts are outside this implementation set. Their presence in an archive or
sample script does not establish normal story reachability or equivalence.

## Numbered kernels

The numbered basenames also select reviewed algorithms, not a generic visual
approximation. They share only helpers proved to have the same arithmetic.

| Names               | Recovered behavior                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| s_080103 / s_080102 | Rotating atlas planes; separate depth ordering, activation and fade contracts                           |
| s_040102            | Random endpoint Hermite paths, shrinking particles and independent warm ages                            |
| o_150102            | Seven colored path controllers and independently emitted/reused trails                                  |
| s_040101 / erase    | Two source envelopes and bounded random wander; only the former selects random atlas cells              |
| s_040103            | Grouped fan paths, fading controllers and one reusable trail emission per callback                      |
| s_080107 / s_020402 | Staggered random wander, flicker and absolute hold timing; the latter has its own fixed source envelope |
| a_080102 / a_080101 | Radial color emission; separate vertical flame and quantized ring-direction kernels                     |
| o_150101            | Three moving six-face boxes, per-face lighting and view-dependent backface opacity                      |

The original o_150101 callback always visits eighteen face records. Tests use
its real eighteen-record script shape and larger buffers; smaller nonempty
native buffers have an out-of-bounds lifecycle and are not certified. Records
beyond the eighteen faces retain their initialized values. Movement and
rotation advance once per callback, while fades use the native elapsed clock.
The fan implementation preserves the original head-spin write during trail
emission rather than transferring it to each tail. Module-owned activation
state, public record edits, terminal phases and fresh checkpoint restoration
remain separate from each effect's random-reset behavior.

## Additional 2.2 identities

| Names              | Recovered behavior                                                                                                                       |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| energy / wc_energy | One reviewed binary under two resource basenames; random three-point paths, mean-length tangents and independently flickering vertex RGB |
| dark_tri           | Three source centers, staggered activation, gravity, randomized phase lengths and scale-gated center updates                             |
| digi / digiring    | Moving emission center with finite rebirth window; independent velocity and orbit-facing motion definitions                              |
| protect            | One controller plus twenty-five curved grid faces, normal-based lighting, the original asymmetric mask seam and decaying UV scrolling    |
| radiate            | Staggered radial controllers with segment-aligned trails and independent tail reuse                                                      |

All six original binaries report ordinal3 **2.2**. Their JS definitions request
only the host API actually used: protect needs 2.2 sampler state calls; the
other five use existing 2.1-or-earlier services. Original binary version and
implementation host API remain independent.

The two digital effects share their proved atlas/color reset and emission
window but retain different random schedules, lifetimes and orientation
behavior. The orbit definition retains the float32 angular-speed constant;
its original full-size bank is covered as well as smaller buffers. protect
sets wrapping for texture coordinates U and V through the existing sampler
service, and preserves incomplete groups' public records. The original
dark_tri zero-count active table is undefined and is not certified; the JS
empty bank performs no particle work.

## Verification and evidence boundaries

The public [expression](../../tests/fixtures/ppi-comic-golden.json),
[older expression](../../tests/fixtures/ppi-comic-v21-golden.json) and
[spell](../../tests/fixtures/ppi-spell-golden.json) and
[numbered](../../tests/fixtures/ppi-numeric-golden.json) and
[additional 2.2](../../tests/fixtures/ppi-geometry-golden.json) fixtures contain authored
parameters and hashes of original output records and both RNG streams. They
were captured with selected x87 control word **0x007f**. Exact source EXE
D3D9 initialization evidence for the reviewed happiness2, Yakusoku and Witch
builds shows device flags 0x44/0x24 without FPU_PRESERVE. Independent original
D3D9/Wine probes support the resulting 0x007f environment; this is not a direct
sample of those games' later script-thread registers.
The independent DLL host's default 0x037f is supplemental evidence, not the
selected game contract. Tests require exact bytes, active/blend flags and RNG
state; no float tolerance is substituted. Schedules include public record
edits, equal/irregular frames, respawn and unsigned clock wrap. Separate native
differentials cover Stop/restart and continuation from a fresh JS checkpoint.

```sh
node --test tests/ppi-comic.test.mjs tests/ppi-variants.test.mjs
node scripts/record-ppi-comic-oracle.mjs \
  --root /private/ptclpi --input tests/fixtures/ppi-spell-golden.json \
  --output /private/refreshed-spell-golden.json
```

The recorder verifies each original SHA before execution and executes the
original ordinal3 version getter. Registered original versions are checked
against those independent captures; a JS definition's host API version is a
separate field and is never used as the original binary version. Private DLLs,
decompilation, original CST and texture bytes, and screenshots remain outside
Git. Effect-level browser evidence executes actual non-sample CST commands
with original textures through ScenePlayer, native texture upload, projection
and StageRenderer. Those isolated command tests prove drawing and lifecycle,
but do not claim a naturally reached story scene or a Retrom Product Launch.
