# Native ABI observation

Unregistered executables still use the existing structural fallback or runtime
family derivation. This phase adds no admission restriction and does not change
table status, canonical aliases, handlers, messages, or native control replies.
Existing unknown-slot and table-boundary failures remain in force.

For these two admission paths, actual KCS GCALLs are sampled separately from
proposed gates. Reusing a registered family's stable contract is recorded as
`native-abi-observed`, without claiming current-build semantic proof. Missing
current-build proof by itself does not propose blocking every inherited slot. Exact reviewed
builds and executable-free explicit authoring produce no such records. Loading
a program, taking a checkpoint, scanning calls, an unexecuted branch and a
direct low-level native test call also produce none.

Collect the current runtime's bounded, detached JSON snapshot:

```js
const observation = engine.world.runtime.abiObservations.snapshot();
```

`observed.calls` counts actual VM native entries and `records` optionally gives
at most 1024 distinct table/slot/canonical mappings (pass `{ details: false }`
to omit those details). `wouldBlock` has separate counts and records for actual
entries matching explicit proposed conditions: a slot beyond the executable's
observed table, a missing or conflicting anchor at the affected wrapper, or a
modern tail semantic supplied by table length without its existing recognizer.
These conditions remain observations, never enforced restrictions. Repeated
calls update `calls`, first/last script PC and source file/line, argument widths,
completion/error counts and the last control word. `dropped` counts calls whose
distinct slots could not be retained. The first would-block entry for a slot also emits
a detached `native-abi-would-block` event through the existing native diagnostic
service (`engine.nativeDiagnostics` in the browser host); use the runtime
snapshot for final counts and outcomes. A new World, including cold restore,
owns a fresh collector. Observations are not checkpoint state.

Raw native message IDs are not compared directly to internal JavaScript
canonical IDs when a recognized subcontract establishes the mapping. The Draw
value-gate recognizer requires the whole two-word/control2 wrapper, an RTTI-bound
ImageList receiver, its bounded message jump-table entry and the local
pending/enabled/dirty write branch. It keeps native raw292 and internal
canonical286 distinct. Similar wrappers without that receiver proof retain the
conflict. Five camera wrappers supply their actual argument roles, control2
replies and reset/attach/detach message group; matching selected messages is
separate from a declaration inferred only from table length. These recognizers
correct observations and do not change admission, dispatch or owner layouts.

Every record identifies the selected profile, executable SHA-256, version,
structural/dynamic route, table slot, actual canonical ID, selected semantic and
dispatch branch. `lowConfidence` keeps inherited declarations without
independent build proof separate from `reasons` for an actual proposed gate.
`unverified-stub-semantics` includes inherited reserved/noop and constant-zero
dispatch; family stubs are not independent proof for a new build. Existing
unknown-slot errors are sampled with `existingProtection`, without counting as
a new proposed gate. Modern tail declarations and camera messages inferred from table length
are marked `table-length-semantic`. Existing canonical aliases and the UTF-8
wrapper recognizer remain visible and keep their current dispatch.

`evidence` separates inherited declaration evidence from observed wrapper
anchors. Anchor matches, missing observations and conflicts are reported
individually; family offset consistency is only an anchor check, not a wrapper
or callee proof. A recognized UTF-8 wrapper shape likewise does not establish
complete semantics. `missingEvidence` and `confirmation: missing-evidence-only`
mean that the record is **not confirmed misdispatch**. It must not be counted as
one merely because the executable is unregistered.

Observer begin/finish errors and synchronous or asynchronous diagnostic
subscriber errors cannot change native results or guest execution. Exact
profiles keep their original reply and Promise handling, omit observation call
sites and do not query observation tables.

GCALL observations do not claim to cover direct FES/common-object or engine
message paths that bypass the VM native entry. Their ordinary errors and route
receipts remain separate evidence. In particular a missing E-mote driver can
fail before any differing native slot executes.

At the existing missing-M2 `definition.applySpecial` failure, a separate bounded
`native-abi-existing-fes-failure` diagnostic and `existingFESFailures` snapshot
list identify the profile/route, unavailable driver, FES script, stack, object
and record index. Collection occurs only at that actual failing entry and
preserves its original error; it is neither a GCALL nor a new proposed gate.

This phase has no enforcement switch. A later change may enable only a narrow
gate after returning an exact, real-game execution receipt that proves the
wrong selected mapping against the executable's actual semantics, and after
startup plus save/load acceptance passes for the affected family. Synthetic
tests, static differences, analysis, missing evidence or a blanket category of
unknown builds cannot enable a gate. Reuse established family/subfamily
evidence and identifiable remappings rather than game names or version-specific
exceptions.
