# Original core releases

This repository maintains the original browser core on `main`. It has no
upstream baseline tag. Releases use immutable annotated `vX.Y.Z` tags or
numbered `vX.Y.Z-rc.N` candidates, with no leading zeroes. RC tags may identify
a reviewed feature commit; stable tags must already belong to `main`. Never
move a tag or overwrite Release assets. Stable releases (`v0.1.0`, `v0.2.0`,
etc.) follow this workflow and are consumed by `retrom-runtime` via pinned
asset digests.

`retrom-fork.json` owns the repository, default branch, standalone adapter ABI
and required two assets. `package.json` remains `0.0.0-dev`; tags identify
releases rather than a separate maintained package version.

## Fixed source and assets

Use a clean, attached source checkout with Node24 and the pinned zlib/FreeType
artifacts described in the README. Do not build from a joint development tree
or include private SDK/game/audio/save inputs. The ordinary dependency closure
excludes executable oracles and their PPI backend. It includes MPL2.0, the
applicable third-party notices, font license and corresponding library source.
See `NOTICE.md` and the licenses in the archive.

After required checks, run the official builder twice against the same fixed
source and vendor input. Each destination must be a new empty absolute directory:

```sh
.github/rpg-runtime/build-candidate.sh /absolute/path/core-first
.github/rpg-runtime/build-candidate.sh /absolute/path/core-second
node scripts/prepare-core-release.mjs \
  --first /absolute/path/core-first --second /absolute/path/core-second \
  --tag v0.1.0-rc.1 --output /absolute/path/core-release
```

The comparison verifies both complete candidate identities, actual archive and
license bytes, and full tar metadata. Equal JavaScript with different tar
metadata fails. The output contains `catsystem2-web.tar.gz`,
`catsystem2-web-LICENSE.txt` and `catsystem2-web-release.json`. The last records
the commit, complete source digest, adapter ABI, asset digests and reproducibility
result. Local preparation does not create a Git tag or publish these files.

## CI and publication order

The PR quality workflow runs source checks, four complete Node test shards,
public/PPI/E-mote browser suites and the ordinary build in separate jobs. Four
native-library jobs prepare PPI, zlib, FreeType and Open JTalk once per run and
share their artifacts with the consumers. Exact input caches skip compilation
when those scripts, wrappers and pinned toolchain inputs are unchanged. Native
input changes on `main` warm the default-branch caches for subsequent PRs.
Browser jobs use the official Playwright image matching the locked test version;
update that image together with `@playwright/test`.

The final `standalone` check succeeds only after every module succeeds. On a
fresh checkout it records the actual tested commit and complete Git tree, plus
the Actions run and attempt, in `catsystem2-quality-<tree>`. Both this receipt
and the four native artifacts are retained for 14 days. A PR normally tests a
synthetic merge commit, so its run's `head_sha` alone is not proof of the tested
contents.

The release workflow does not run quality again. It finds a successful `ci.yml`
PR or manual run for the tag's exact tree, verifies its repository, workflow,
receipt, tested commit and retained artifacts, and downloads native inputs from
that run. Merge, squash and rebase commit IDs may differ when their complete
tested trees are identical. A changed tree, failed or skipped module, expired
artifact or mismatched receipt stops publication. If evidence has expired, run
the `quality` workflow manually on the exact release commit (branch or tag),
then retry the release workflow; it never silently reruns the tests itself.

Publication still validates the annotated tag against the remote, enforces the
stable `main` ancestry rule, builds and compares both complete official archives,
and creates a Release without asset replacement. The tag job creates only a
temporary local build branch at the validated commit because the candidate
provenance interface records a branch. Source and asset identities remain tied
to the tag commit.

Only after the core Release exists can retrom-runtime replace its development
input with the real fixed repository/tag/commit/assets/ABI and run its formal
Provider gates. Retrom then pins the published runtime Release through its
normal pin command and revalidates formal product inputs. A PFB watcher or
local override is a development candidate, not a formal Provider release.
Push, PR, merge, tag and Release actions require the session's explicit scope.

See [current status and design trade-offs](status-and-design.md) for the active
compatibility scope and maintenance boundaries; the historical pre-`v0.1.0`
handoff snapshot is preserved under [docs/archive/handoff-20261128/](archive/handoff-20261128/README.md).
