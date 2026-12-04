// SPDX-License-Identifier: MPL-2.0
import { execFile } from 'node:child_process';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const command = promisify(execFile);
const nativeNames = ['ppi', 'zlib', 'freetype', 'openjtalk'].map(
  (library) => `catsystem2-native-${library}`,
);

// Artifact names index the actual checkout tree, rather than run.head_sha:
// pull_request runs normally test a synthetic merge commit.
export async function findReleaseQuality({ repository, tree, api, readReceipt }) {
  const workflow = await api('/actions/workflows/ci.yml'),
    name = `catsystem2-quality-${tree}`;
  for (let page = 1; ; page++) {
    const { artifacts } = await api(`/actions/artifacts?name=${name}&per_page=100&page=${page}`);
    for (const artifact of artifacts) {
      if (artifact.name !== name || artifact.expired || !artifact.workflow_run?.id) continue;
      const run = await api(`/actions/runs/${artifact.workflow_run.id}`);
      if (
        run.repository?.full_name !== repository ||
        run.workflow_id !== workflow.id ||
        run.path !== '.github/workflows/ci.yml' ||
        !['pull_request', 'workflow_dispatch'].includes(run.event) ||
        run.status !== 'completed' ||
        run.conclusion !== 'success'
      )
        continue;
      const receipt = await readReceipt(run, artifact);
      if (
        receipt.repository !== repository ||
        receipt.runId !== run.id ||
        receipt.runAttempt !== run.run_attempt ||
        receipt.tree !== tree ||
        !/^[a-f0-9]{40}$/.test(receipt.commit)
      )
        continue;
      const commit = await api(`/git/commits/${receipt.commit}`);
      if (
        commit.tree.sha !== tree ||
        (receipt.commit !== run.head_sha && !commit.parents.some(({ sha }) => sha === run.head_sha))
      )
        continue;
      const available = await api(`/actions/runs/${run.id}/artifacts?per_page=100`);
      if (
        nativeNames.every((native) =>
          available.artifacts.some((file) => file.name === native && !file.expired),
        )
      )
        return run;
    }
    if (artifacts.length < 100) break;
  }
  throw new Error(
    'No successful quality run with retained native artifacts matches this source tree. Run quality on the release commit with workflow_dispatch, or update and recheck its PR before tagging.',
  );
}

async function main() {
  const git = async (...args) => (await command('git', args)).stdout.trim();
  const tree = await git('rev-parse', 'HEAD^{tree}');
  if (process.argv[2] === '--record') {
    const commit = await git('rev-parse', 'HEAD');
    if (commit !== process.env.GITHUB_SHA) throw new Error('Quality checkout changed');
    if (await git('status', '--porcelain')) throw new Error('Quality checkout is dirty');
    await mkdir('.local', { recursive: true });
    await writeFile(
      '.local/quality-source.json',
      JSON.stringify({
        repository: process.env.GITHUB_REPOSITORY,
        runId: Number(process.env.GITHUB_RUN_ID),
        runAttempt: Number(process.env.GITHUB_RUN_ATTEMPT),
        commit,
        tree,
      }) + '\n',
    );
    await appendFile(process.env.GITHUB_OUTPUT, `tree=${tree}\n`);
    return;
  }
  if (process.argv.length !== 2) throw new Error('Expected no arguments or --record');
  const repository = process.env.GITHUB_REPOSITORY;
  if (!repository || !process.env.GH_TOKEN) throw new Error('Expected GitHub repository and token');
  const api = async (path) =>
    JSON.parse((await command('gh', ['api', `repos/${repository}${path}`])).stdout);
  const run = await findReleaseQuality({
    repository,
    tree,
    api,
    readReceipt: async (run, artifact) => {
      const directory = await mkdtemp(join(tmpdir(), 'catsystem2-quality-'));
      try {
        await command('gh', [
          'run',
          'download',
          String(run.id),
          '--repo',
          repository,
          '--name',
          artifact.name,
          '--dir',
          directory,
        ]);
        return JSON.parse(await readFile(join(directory, 'quality-source.json'), 'utf8'));
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  });
  console.log(`Reusing successful quality run ${run.html_url} for source tree ${tree}`);
  await appendFile(process.env.GITHUB_OUTPUT, `run-id=${run.id}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
