# PPI support boundary

The JS registry implements all 135 [reviewed names](ppi-js.md#reviewed-implementations)
(including 16 named compatibility variants backed by 157 verified DLL version
records in [verified-versions.mjs](../../src/ppi/verified-versions.mjs)).
Recognized fallback variants—including `rain-origin-scale`, `rain-v2.0`,
`dust-wander`, `ice-always-additive`, `photon-oneshot`, `wc-prism`, and
`s-080103-inset-uv`—are selected strictly by verified binary digest/metadata.
A different version or digest with one of these reviewed names warns once and
continues with the default algorithm for that name. This is the approved
diagnostic policy, rather than a certification of another build's behavior.
Missing JS implementations fail explicitly with name, observed PPI version and
SHA-256. No work name or game-specific allowlist participates in selection.

`sample_rain.ppi` 1.0 is explicitly unsupported. The reviewed binary SHA-256 is
`90266315c608b53e081fc2fa33a799178e245f621b9d49f56ee502b5bb3bb758`;
it is present both in the SDK and the surveyed older work. Its public export 3
returns 1.0. The adjacent SDK C++ describes 2.1 and is not evidence of the binary's
1.0 host/record layout. The inspected 2.x oracle loader itself rejects 1.0.
No verified cross-version host/record equivalence has been established, so it
is not renamed or mapped to the unrelated reviewed NEKO rain algorithm.

Amakano2's sample implementation remains deferred. Its different `steam` 2.1
build (`ad564d7eb6ed6ac271dd5f8dfd0bbf1e0ada699a87f54c671cd9194fde6faedc`)
is also deferred for certification: same-name selection warns and uses `steam-js`,
without claiming equivalence. Its `rain` bytes are identical to the verified
NEKO build.

E-mote driver identity diagnostics are handled separately in
[driver-identity.mjs](../../src/emote/driver-identity.mjs) (5 verified
`emotedriver.dll` builds, plus dynamic PE `xorshift128` PSB key extraction).
Unverified driver builds warn once and continue with the same `emote-js` path;
unsupported operations retain explicit errors. See
[emote-compatibility.md](emote-compatibility.md) and [emote-js.md](emote-js.md).

[Open JTalk text streams](openjtalk.md) use a separate sound capability and
original mounted dictionaries/models, with original-DLL PCM comparisons. They
do not substitute browser speech synthesis or execute a game DLL in production.
Passing a TTS/provider name through the PPI host retains its explicit
missing-implementation diagnostic. Unregistered native operations retain their
existing errors.
