// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { findReleaseQuality } from '../scripts/check-release-quality.mjs';

const repository = 'retrom-project/catsystem2-web',
  tree = 'a'.repeat(40),
  commit = 'b'.repeat(40),
  head = 'c'.repeat(40);

function fixture(change = {}) {
  const artifact = { name: `catsystem2-quality-${tree}`, expired: false, workflow_run: { id: 7 } };
  const run = {
    id: 7,
    repository: { full_name: repository },
    workflow_id: 8,
    path: '.github/workflows/ci.yml',
    event: 'pull_request',
    status: 'completed',
    conclusion: 'success',
    run_attempt: 1,
    head_sha: head,
    ...change.run,
  };
  const receipt = { repository, runId: 7, runAttempt: 1, tree, commit, ...change.receipt };
  const native = ['ppi', 'zlib', 'freetype', 'openjtalk'].map((library) => ({
    name: `catsystem2-native-${library}`,
    expired: false,
  }));
  const routes = {
    '/actions/workflows/ci.yml': { id: 8 },
    [`/actions/artifacts?name=catsystem2-quality-${tree}&per_page=100&page=1`]: {
      artifacts: [{ ...artifact, ...change.artifact }],
    },
    '/actions/runs/7': run,
    [`/git/commits/${receipt.commit}`]: {
      tree: { sha: tree },
      parents: [{ sha: head }],
      ...change.commit,
    },
    '/actions/runs/7/artifacts?per_page=100': { artifacts: change.native ?? native },
  };
  return {
    repository,
    tree,
    api: async (path) => {
      assert.ok(path in routes, `Unexpected API request ${path}`);
      return routes[path];
    },
    readReceipt: async () => receipt,
  };
}

test('accepts a tested synthetic merge tree even when the release SHA differs', async () => {
  assert.equal((await findReleaseQuality(fixture())).id, 7);
});

test('accepts a manual quality run on the exact release commit', async () => {
  const input = fixture({
    run: { event: 'workflow_dispatch', head_sha: commit },
    commit: { parents: [] },
  });
  assert.equal((await findReleaseQuality(input)).id, 7);
});

test('rejects an untested tree, unrelated commit, stale receipt or incomplete modules', async () => {
  for (const change of [
    { artifact: { expired: true } },
    { run: { conclusion: 'failure' } },
    { run: { status: 'in_progress' } },
    { run: { workflow_id: 9 } },
    { run: { path: '.github/workflows/release.yml' } },
    { run: { event: 'push' } },
    { run: { repository: { full_name: 'other/repo' } } },
    { receipt: { runId: 10 } },
    { receipt: { runAttempt: 2 } },
    { receipt: { repository: 'other/repo' } },
    { receipt: { tree: 'd'.repeat(40) } },
    { commit: { tree: { sha: 'd'.repeat(40) } } },
    { commit: { parents: [] } },
    { native: [] },
    {
      native: ['ppi', 'zlib', 'freetype', 'openjtalk'].map((library) => ({
        name: `catsystem2-native-${library}`,
        expired: library === 'freetype',
      })),
    },
  ])
    await assert.rejects(findReleaseQuality(fixture(change)), /No successful quality run/);
});

test('searches past an expired page of artifacts', async () => {
  const input = fixture(),
    api = input.api;
  input.api = async (path) => {
    if (path.endsWith('&page=1'))
      return { artifacts: Array.from({ length: 100 }, () => ({ expired: true })) };
    return api(path.replace('page=2', 'page=1'));
  };
  assert.equal((await findReleaseQuality(input)).id, 7);
});
