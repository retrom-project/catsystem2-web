# Scene particle effects

The scene-effect modules implement the particle lifecycle in JavaScript. They do
not load native code. Registration of a particular original DLL is reviewed
separately from the algorithm module.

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

The private original fixtures are optional for normal tests. To run the lifecycle
comparison, set `CATSYSTEM2_PPI_SCENE_FIXTURES` to a directory containing
`<sha256>.ppi` files, then run `node --test tests/ppi-scene-effects.test.mjs`.
The test verifies the fixture digest before executing it in the oracle. It checks
public particle records, owned per-particle state, host callback counts, RNG state,
checkpoint continuation, stop/restart and release. Scenarios include the real
200-particle orbit and 400/600-particle burst parameter shapes, skipped frames,
non-square cells and short trails. The oracle uses a separate owning thread with
the engine's x87 control word `0x007f`; a standalone DLL sandbox's default extended
precision is not the engine's arithmetic environment.
This proves the effect lifecycle; it does not claim a complete story-route replay.
