# Environment particle effects

`paper` builds fourteen-point randomized falling paths with the existing Hermite
spline primitives. Its seven registers select trail group size, lifetime, scale
percentage, emission frequency, batch size, warm start and repeated paths. The
reviewed 2.1 identity is registered through the ordinary CST particle host.
It retains the original seven-colour palette, three-axis rotation, strict phase
boundaries, Init-cached settings, per-callback tail retirement and empty Stop.

The first path segment uses the original DLL's separate CRT random stream.
It starts at one, is shared by the module's instances and continues through
Init/restart and fresh JS restore. Releasing the last instance releases that
state. Later segments use the engine integer stream; other randomized fields use
its real stream. Neither stream is substituted for the other.

`sakura` uses a two-cell atlas, varied petal proportions and a leftward falling
path. Its five registers supply group size, scale percentage, segment length,
floating-point lifespan and warm start. It shares the proved fixed-heading
random-walk primitive with paper, retaining its own wider angular range,
random early path termination, real-stream lengths and lifetime-derived tangents.
Its shrinking tails use their original depth ordering and opacity, and completed
leaders automatically reset. The private path buffers retain unused prior knots
when a new path is shorter. Cases include the resolved 400-particle shape,
fractional settings, grouped tails, warm/cold emission, equal/unsigned frames,
restart, zero particles and cold restore.

`fall_spark` shares the path and independent CRT primitives, with eight random
segments, fifteen-degree spread, path-length-based tangents, additive blending
and separate random green values on the four vertices. It rotates one axis,
fades its leaders from opacity190 and emits shrinking trails that retire after
six callbacks. The public lifecycle enters leader states0,1,10; the original's
additional states2–4 have no producer on this path. The tests compare both
resolved cold/warm 605-particle scene shapes with the real48×48 cell dimensions,
plus shorter grouped paths, finite completion, restart, unsigned frames and zero
particles. They preserve the original otherwise-unused integer random draw.

The reviewed `dust` identity launches independent three-point rise/fall paths,
uses a biased four-cell atlas and signed angular drift, then retains the final
records in a completed state. The bank remains active until its owner stops it.
Its four cached registers hold two origin fields, scale percentage and lifetime;
the recovered launch bounds remain fixed. Tests include both real30/10-record
command shapes, fractional settings, equal frames, cached input changes,
restart and zero records. A different same-name sample identity remains
uncertified: it receives the existing warning/default behavior rather than a
dedicated variant or a claim of algorithm equivalence.

`matrix_rain` and `matrix_snow` share their proved2.2 matrix/quad pipeline.
They move depth layers toward the camera, retain different atlas ordering,
opacity regions, entry depths and reset boundaries, and give snow its original
lateral drift and spin. The first two registers remain live origins; scaling,
angles, speeds, emission ranges, warm start and optional additive blending are
Init-cached. Motion and emission advance once per callback, including repeated
frames. Attachment changes feed the global origin through the ordinary host.
The scalar float32 matrix arithmetic is shared with the reviewed round meshes.
Frozen/live differentials include all192/196-byte per-particle state, the global
matrix and meaningful owner cache, real500/400-particle shapes, real256/512-cell
dimensions, moving attachments, warm/cold phases, respawn, restart, zero count
and unsigned frame wrap. Dust's two original cells are also tested at512×512.

`star` sends seven fan-shaped leader paths toward a cached target. Its group
size is particle-count divided by seven, so the real630-record command has
89 reusable tails per leader. The four-cell atlas, seven colours, reversed
moving-head direction, forward stationary fallback, per-tail paths, randomized
opacity, strict travel boundary and delayed private retirement match the original.
It shrinks on every callback, emits up to batch+1 free tails and retains an
active bank after the particles fade until Stop. Cases include the real scene
shape, opposite origin, unequal image dimensions, repeated frames, cached inputs,
restart, zero travel, leaders without tails, zero particles and cold resume.
Inputs which would exceed the original's seven-entry colour table fail explicitly.

`rubble` distributes the particles along a cached three-dimensional launch line,
then gives each fragment a separate randomized upward spline, signed spin and
fade-in. Its nine registers supply the two launch-line endpoints, scale
percentage, lifetime range and activation batch. It keeps the original final
visible records after its strict lifetime boundary, with Stop owned by the
caller. Tests cover both real500-record line shapes, the global launch spline,
all684-byte per-record state, fractional settings, equal/skipped frames, cached
input changes, finite completion, restart, zero count and cold continuation.
The original's alternate fading phase has no producer in the public lifecycle.

The separately reviewed `rain-origin-scale` identity uses eleven registers and
full-cell UVs, with random scale, an explicit horizontal origin/span and optional
additive blend. It shares the rain lifecycle while retaining different Init RNG
order, alpha-only updates and a strict bottom boundary. The central registry
selects this definition only for its complete reviewed identity; the original
atlas-rain definition remains the default for unknown same-name inputs. Its
separate module key preserves both variants through fresh checkpoints. Full
44-byte private records and all cached fields are compared for cold/warm start,
clamps, repeated frames, respawn, changed inputs, restart, zero count and wrapping.

The shared `oracle/ppi-probe.mjs` drives existing public DLL lifecycle callbacks
under the real engine's `0x007f` floating-point control word. Environment scenarios
retain only complete-state frame fingerprints in Git. Each fingerprint covers
all public records, semantic private/cache fields, RNG, flags and host calls.
Original DLLs and full per-frame recordings stay outside Git. One unused stack
word per spline point is excluded, as in the existing scene-curve oracle; no
reader consumes it. No code or heap addresses are persisted in the golden data.

Run frozen regressions with `node --test tests/differential/ppi-environment.test.mjs`.
Set `CATSYSTEM2_PPI_ENVIRONMENT_FIXTURES` to a private directory of `<sha256>.ppi`
files to also compare full live records and owned state. The paper cases cover
the resolved 75-particle scene parameter shape, warm activation, grouped tails,
finite retirement, respawn, equal/skipped frames, changed live registers,
stop/restart, zero particles and cold continuation. A separate two-owner case
checks shared CRT lifetime, owner release and fresh module initialization.
These tests prove the effect algorithm and ordinary host entry; they do not
claim a complete story replay for every referring scene.

The effect-level acceptance uses unmodified non-sample CST commands with their
resolved input globals, original HG3 bytes, the native texture/projection services
and the ordinary StageRenderer. Normal bank inputs distinguish cropped image
sizes from HG3 canvas sizes and power-of-two uploads. Per-callback public records,
RNG and host counts are replayed against the original DLL; selected frames also
compare complete meaningful private/cache state. Pixel counts and changing frame
hashes prove drawing, and Stop returns texture, instance and module counts to
baseline. These are isolated effect scenes, separate from happy's normal story
checkpoint replay; they do not establish another game's natural story progress
or compare a native whole-game framebuffer. No private image is redistributed.
The oracle pins CW0x007f, supported by the game's CreateDevice flags without
FPU preservation and independent D3D9/Wine probes; a later live game-thread FPCW
read has not been captured.
