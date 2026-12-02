# Native ABI observation

Unregistered executables still use the existing structural fallback or runtime
family derivation. This phase adds no admission restriction and does not change
table status, canonical aliases, handlers, messages, or native control replies.
Existing unknown-slot and table-boundary failures remain in force.

For these two admission paths, each actual KCS GCALL records the proposed gate
that would require this build's slot semantics to be established. Exact reviewed
builds and executable-free explicit authoring produce no such records. Loading
a program, taking a checkpoint, scanning calls, an unexecuted branch and a
direct low-level native test call also produce none.

Collect the current runtime's bounded, detached JSON snapshot:

```js
const observation = engine.world.runtime.abiObservations.snapshot();
```

`records` contains at most 1024 distinct table/slot/canonical mappings. Repeated
calls update `calls`, first/last script PC and source file/line, argument widths,
completion/error counts and the last control word. `dropped` counts calls whose
distinct slots could not be retained. The first entry for each slot also emits
a detached `native-abi-would-block` event through the existing native diagnostic
service (`engine.nativeDiagnostics` in the browser host); use the runtime
snapshot for final counts and outcomes. A new World, including cold restore,
owns a fresh collector. Observations are not checkpoint state.

Every record identifies the selected profile, executable SHA-256, version,
structural/dynamic route, table slot, actual canonical ID, selected semantic and
dispatch branch. `unverified-stub-semantics` includes inherited reserved/noop
and constant-zero dispatch; family stubs are not independent proof for a new
build. Modern tail declarations and camera messages inferred from table length
are marked `table-length-semantic`. Existing canonical aliases and the UTF-8
wrapper recognizer remain visible and keep their current dispatch.

`evidence` separates inherited declaration evidence from observed wrapper
anchors. Anchor matches, missing observations and conflicts are reported
individually; family offset consistency is only an anchor check, not a wrapper
or callee proof. A recognized UTF-8 wrapper shape likewise does not establish
complete semantics. `missingEvidence` and `confirmation: missing-evidence-only`
mean that the record is **not confirmed misdispatch**. It must not be counted as
one merely because the executable is unregistered.

GCALL observations do not claim to cover direct FES/common-object or engine
message paths that bypass the VM native entry. Their ordinary errors and route
receipts remain separate evidence. In particular a missing E-mote driver can
fail before any differing native slot executes.

This phase has no enforcement switch. A later change may enable only a narrow
gate after returning an exact, real-game execution receipt that proves the
wrong selected mapping against the executable's actual semantics, and after
startup plus save/load acceptance passes for the affected family. Synthetic
tests, static differences, analysis, missing evidence or a blanket category of
unknown builds cannot enable a gate. Reuse established family/subfamily
evidence and identifiable remappings rather than game names or version-specific
exceptions.
