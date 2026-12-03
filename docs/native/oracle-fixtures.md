# Explicit original fixtures

Ordinary execution uses `src/native/world.mjs`. `web/transitional-entry.mjs`
selects the original process and its platform services explicitly; it does not
replace every JavaScript service with an x86 implementation.

Tests which inspect actual guest FES objects use `OriginalFESWorld` from
`tests/fixtures/original-fes-world.mjs`. Its reference task shell and control
factories retain the pre-JavaScript FES composition. Object constructors,
commands and drivers execute the reviewed mounted PE. Their shared data,
bitmap, image-owner and retained-draw projections belong to the same World.
The reference modules are outside the production dependency graph.

A JavaScript/original differential must retain its JavaScript endpoint. For an
ordinary World which only needs a foreign pointer observation, select the
transitional constructor before construction, then install the required
projection. `dataWorld` accepts an explicit `World` constructor for this seam;
its default still rejects attempts to open an executable. Assigning an adapter
after construction cannot install its process ownership or feature factories.

Fixtures must author the same receiver context on both sides: a live device
before commands which require one, an actual scoped recipient for checked
wrappers, current ABI argument counts, and matching known initial fields.
Unwritten task fields are distinct from deliberately zero-initialized inputs.
Compare borrowed payload bytes rather than VM-specific temporary addresses.

Guest bitmap and image-owner views are projections, not canonical source
owners. Consumers prepare an `image-owner-projection` before using its pointer;
JavaScript model queries continue through `world.imageOwners`. Original image
operations install the existing rectangle host contracts. Native resource
names and physical Win32 paths are separate observation boundaries.

The private fixture resolver verifies the reviewed executable, driver and PPI
identities. Source binaries, captured frames, full diagnostics and run ledgers
remain in ignored storage. Neither source identity drift nor a changed recorder
provenance field authorizes replacing an existing behavioral golden.

A device attachment belongs to the live host, not a checkpoint. A fresh fixture
attaches its own logical device before restoring particle state. Script save
directories are captured from the Top at Script creation; changing a later KCS
context name does not change that captured directory. Standalone tile-table
probes author the native default MT seed because they have not executed the
Application's later local-clock seeding producer.

E-mote recordings keep their frozen behavioral goldens. Provenance checks verify
the current recorder hash independently, allow only the reviewed original-host
import relocation in the generator, and retain the complete frozen E-mote
harness prefix. Unrelated PPI helper extraction does not replace geometry,
material, variable, phase or vertex-byte comparisons.
