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

## Verification and evidence boundaries

The public [expression](../../tests/fixtures/ppi-comic-golden.json),
[older expression](../../tests/fixtures/ppi-comic-v21-golden.json) and
[spell](../../tests/fixtures/ppi-spell-golden.json) fixtures contain authored
parameters and hashes of original output records and both RNG streams. They
were captured with the normal script thread's x87 control word **0x007f**.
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

The recorder verifies each original SHA before execution. Private DLLs,
decompilation, original CST and texture bytes, and screenshots remain outside
Git. Effect-level browser evidence executes actual non-sample CST commands
with original textures through ScenePlayer, native texture upload, projection
and StageRenderer. Those isolated command tests prove drawing and lifecycle,
but do not claim a naturally reached story scene or a Retrom Product Launch.
