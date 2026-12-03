# Scene particle effects

The scene-effect modules implement the particle lifecycle in JavaScript. They do
not load native code. Registration of a particular original DLL is reviewed
separately from the algorithm module.
The reviewed rising3 and spiral images declare2.0 through ordinal3; their JS
definitions implement the2.1 host service interface. These are separate
identity and implementation fields, checked against the actual original getter.

`modify` divides the particles into up to five leaders and their trails. Its first
three registers select the group size, initial orbit duration and expansion
duration. It preserves the original strict phase boundaries, one trail emission
per callback, fixed five-colour table, float32 arithmetic and empty Stop callback.
More than five leaders exceed the original fixed table and are rejected.

`hanabi` is a radial burst with independently selected atlas cells, five colours,
random speed and duration, colour/opacity cycles and a final gravity/fade stage.
Its seven registers supply the centre, scale percentage, speed, end time, atlas
cell count and phase duration. It preserves the original colour-byte ordering,
strict end tests, callback-based movement, empty Stop and visibility release.
The fixed atlas has four cells; larger selectors exceed the original table.

`rising3` moves one leader between register-supplied endpoints and continually
reuses its shrinking, fading spline trails. Emission updates the leader's spin,
as in the original. `spiral` builds five-point inward paths, activates leaders
with a module-wide counter and emits oriented segments between successive
positions. Its final register chooses a single cycle or repeated paths. Both
reuse the existing Hermite spline arithmetic, with their own parameter layouts,
initialisation, phase boundaries and tail lifetime rules.

`spark` and `spark_ex` create upward random multi-segment paths, choose one of
three atlas cells, rotate while active and fade into an inert final phase.
Complete original callbacks differ in tangent magnitude: fixed 400 for `spark`,
duration times 0.55 for `spark_ex`. They share an implementation while retaining
separate names and original identities. Their native activation counter consumes
RNG and persists across callbacks, although it does not bound the particle loop.

`ice` and `ice2` build downward random spline walks with a module-owned CRT
stream for each first segment and the engine MT streams for later segments.
Groups activate gradually and can restart after fading. Followers retain the
original larger scale and copy their leader's position. `ice` has three extra
flash/fade stages and an optional additive blend; `ice2` uses its seventh
register as the initial opacity and skips those stages. These differences are
selected by the independently registered implementation, not by a filename
test in the lifecycle. Each variant retains its own original identity.

`bang2` emits a radial burst with one full-velocity stage, a slower stage and a
final fade. Motion and spin advance per callback while phase timing uses frame
deltas. It retains the original quantised angle, alpha-byte wrapping, optional
four-cell atlas, additive blend and strict transition boundaries.

`photon` (also shipped as the identical `a_photon` DLL) fades particles in around
an ellipsoid, follows a two-point path to the supplied centre and fades out.
Initial parameters, activation batches and optional restart are retained in the
checkpoint. Allocated followers remain untouched, as in the original callback.
Later register changes do not replace the settings captured by Init.

`exprode` animates a five-by-five cloud atlas across fade-in, drift and shrinking
rise/fade stages. Its shared activation counter grows by ten per callback and
persists across owners and restarts. The seven Init settings retain the original
minimum stage durations, frozen values and callback-based rise.

`prism` moves groups down a line with random sparkle opacity, an optional depth
range and probabilistic restart. Followers reuse their original callback-based
lifetime and copy the leader's current position. Its Init mode can leave all
groups inactive; that original path remains inactive. Restart direction and
initial path state are deliberately distinct and checked against owned records.

`a_light` samples an initial position around a fixed centre, derives the colour
gradient from its distance and reuses a slow rising/fading cycle. It activates
two more particles per callback. Centre and size are captured by Init, while
each recycle regenerates the original colour and depth without touching its
unused private spline storage.

`s_arrow` moves an oriented leader between Init-supplied endpoints and emits
small shrinking four-point spline trails. It preserves the original atlas
quadrants, random early exit from emission, shared activation counter and the
leader-spin field written during emission. The fixed absolute 60-frame second
phase boundary is retained even when travel time differs.

`swordspark` uses private positions and Euler angles to transform each quad in
three dimensions, then derives vertex brightness from the transformed normal.
It reuses the reviewed mesh matrix arithmetic, with separately retained XYZ
accumulation orders for its own vertex callback. The original phase-dependent
movement, angular speed, atlas and alpha-byte rules are checked together with all
180 owned bytes, including the complete matrix and template quad.

`rolling` fades groups in, rolls them between staggered Init endpoints and fades
them out. It emits one shrinking spline follower per movement callback, updating
the leader's spin rather than the follower's spin as in the original. Its real
script obtains endpoints from the model owner; differential fixtures state that
dynamic position input explicitly instead of claiming a captured story state.

`rising4` continuously spins one leader and reuses shrinking spline followers.
Its original Init path has no automatic phase-zero travel transition, even when
endpoint or wait registers are supplied. This differs from `rising3` and is
preserved. Original comparisons cover that naturally reachable phase-zero path
and follower lifetimes; they do not claim a naturally entered travel branch.

`a_wind` samples a frozen line, builds directed random spline walks and emits
oriented segments between successive leader positions. Group activation and the
sixty-frame segment lifecycle retain their separate RNG and timing rules.
Differential checks include the full owned instance settings, initial line and
activation state, in addition to every meaningful private curve field. Vertical
modes, frozen Init settings, reset and fresh runtime continuation are covered.

`hadou` emits staggered expanding rings with fade-in, fade-out, pause and recycle.
It retains the original callback counter, minimum scale, attachment offset and
forty-callback follower opacity. Followers become invisible without becoming
reusable until the group resets; that lifecycle is preserved.

`concent` (also shipped under `concent_o` with identical bytes) builds inward
paths from a rectangular spawn area and emits oriented segments. A module-owned
activation counter and both engine RNG streams survive checkpoints and restarts.
The travel duration and spawn region remain live register inputs at recycle.
The independently qualified `concent_captured` body captures its settings in
Init, adds a scale register and a fixed depth of 500, and retains a floating
cutoff without the older body’s rounding callback. Each original identity selects
its own definition and module state through the registry; the lifecycle never
looks at a hash or game profile.

`createsquare` fades a fixed quarter-atlas quad through a captured three-dimensional
transform. Its staggered module counter, both fade boundaries and complete private
matrix/quad state are checked against the original. The second fade retains the
original absolute timer because the transition does not reset its mark.

`a_spark` uses a captured line and directed spline walks, with independently
randomised green vertex channels, three atlas cells and optional initial prewarm.
Its native allocator creates only leaders and ignores the first register; the
unreachable follower branches are not treated as an enabled feature. Recycled
shorter paths retain unused prior point storage, while the active point count
continues to bound evaluation. Tests compare this storage and every owned path,
line, settings and activation field through naturally reached recycle stages.

`spark2` independently captures its line, scale, clamped stage durations,
activation interval/increment, blend mode and three angular velocity ranges.
It uses four atlas cells and the same bounded directed-walk mathematics, with
its own tangent magnitude, prewarm phase/mark rules and rotation updates.
Original tests include both real 800/1600-particle command shapes and all three
angular axes. Complete private path, angular, instance and RNG state survive
fresh runtime continuation; the naturally allocated particles are all leaders.

The private original fixtures are optional for normal tests. To run the lifecycle
comparison, set `CATSYSTEM2_PPI_SCENE_FIXTURES` to a directory containing
`<sha256>.ppi` files, then run
`node --test tests/ppi-scene-effects.test.mjs tests/ppi-curve-trails.test.mjs tests/ppi-spark.test.mjs tests/ppi-ice.test.mjs tests/ppi-bang.test.mjs tests/ppi-photon.test.mjs tests/ppi-exprode.test.mjs tests/ppi-prism.test.mjs tests/ppi-a-light.test.mjs tests/ppi-s-arrow.test.mjs tests/ppi-swordspark.test.mjs tests/ppi-rolling.test.mjs tests/ppi-rising4.test.mjs tests/ppi-a-wind.test.mjs tests/ppi-hadou.test.mjs tests/ppi-concent.test.mjs tests/ppi-createsquare.test.mjs tests/ppi-a-spark.test.mjs tests/ppi-spark2.test.mjs`.
The test verifies the fixture digest before executing it in the oracle. It checks
public particle records, owned per-particle state, host callback counts, RNG state,
checkpoint continuation, stop/restart and release. Scenarios include the real
200-particle orbit and 400/600-particle burst parameter shapes, skipped frames,
non-square cells and short trails. The oracle uses a separate owning thread with
the engine's x87 control word `0x007f`; a standalone DLL sandbox's default extended
precision is not the engine's arithmetic environment.
This proves the effect lifecycle; it does not claim a complete story-route replay.
Curve tests also compare every meaningful owned spline field. They exclude one
unused word per original point record: the original writes uninitialised stack
contents there, and no curve reader consumes it. The JS checkpoint stores the
owned positions, tangents, distances and timing rather than native scratch data.
The spiral test interleaves two instances, restores the shared counter and RNG,
releases one owner, then checks that a fresh module resets after the last release.

`node --test tests/ppi-scene-golden.test.mjs` runs without private files or native
execution. Its small public golden records come from the same original DLLs and
thread precision: each capture hashes all particle record bytes and both full
RNG streams, alongside host callback counts. The JS driver replays every callback
between the captures and restores a fresh runtime midway. The original digest
identifies the reference; the runtime receives only an independently authored
identity fixture with the recorded original ordinal-3 version. This metadata is
separate from the JS implementation's host API version; the original `rising3`
and `spiral` export 2.0. These active-stage checks keep the ordinary JS test group
sensitive to algorithm regressions even when private oracle tests are skipped.
New differential cases can use `runPPIDifferential` with input schedules and an
owned-field layout. The driver performs the same digest, public/private state,
callback, RNG, fresh restore, stop/restart and release checks for each identity;
algorithm-specific state is described separately from the run sequence.

The default production registry includes the complete reviewed scene family.
`concent` uses the live-settings definition; only the separately reviewed bytes
select `captured-settings`, with a distinct module-state key. Unknown same-name
bytes retain the established default implementation and diagnostic. Production
entry regressions use original DLL inputs through CST particle loading, drawing,
fresh restore and release; raw ordinal-3 and native getter audits remain
independent of the registration metadata.
