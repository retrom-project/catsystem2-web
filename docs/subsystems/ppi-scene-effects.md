# Scene particle effects

The scene-effect modules implement the particle lifecycle in JavaScript. They do
not load native code. Registration of a particular original DLL is reviewed
separately from the algorithm module.

`modify` divides the particles into up to five leaders and their trails. Its first
three registers select the group size, initial orbit duration and expansion
duration. It preserves the original strict phase boundaries, one trail emission
per callback, fixed five-colour table, float32 arithmetic and empty Stop callback.
More than five leaders exceed the original fixed table and are rejected.

The private original fixtures are optional for normal tests. To run the lifecycle
comparison, set `CATSYSTEM2_PPI_SCENE_FIXTURES` to a directory containing
`<sha256>.ppi` files, then run `node --test tests/ppi-scene-effects.test.mjs`.
The test verifies the fixture digest before executing it in the oracle. It checks
public particle records, owned per-particle state, host callback counts, RNG state,
checkpoint continuation, stop/restart and release. Scenarios include the real
200-particle parameter shape, skipped frames, non-square cells and short trails.
This proves the effect lifecycle; it does not claim a complete story-route replay.
