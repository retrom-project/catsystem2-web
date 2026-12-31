// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlobFile } from '../src/files.mjs';
import { sourceIdentity } from '../src/identity.mjs';
import { kif } from './helpers.mjs';
import {
  installationStartup,
  installedScene,
  installedStoryMain,
} from './fixtures/installation-media.mjs';
import { fileURLToPath } from 'node:url';

async function developmentServer(t, { nodeArgs = [], args = [] } = {}) {
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const { port } = reservation.address();
  await new Promise((resolve) => reservation.close(resolve));
  const root = fileURLToPath(new URL('..', import.meta.url));
  const child = spawn(
    process.execPath,
    [...nodeArgs, 'scripts/serve.mjs', '--port', String(port), ...args],
    {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await once(child, 'close');
    }
  });
  let output = '';
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (bytes) => {
      output += bytes;
      if (output.includes('CatSystem2 Web:')) resolve();
    });
    child.stderr.on('data', (bytes) => (output += bytes));
    child.once('error', reject);
    child.once('exit', (code) => reject(new Error(`Development server exited ${code}\n${output}`)));
  });
  return { url: `http://127.0.0.1:${port}`, output: () => output };
}

test('the normal development server serves the explicit transitional modules', async (t) => {
  const { url } = await developmentServer(t);
  for (const file of ['web/transitional-entry.mjs', 'oracle/transitional-exe.mjs']) {
    const response = await fetch(`${url}/${file}`);
    assert.equal(response.status, 200, file);
    assert.match(response.headers.get('content-type'), /javascript/);
    assert.equal(
      await response.text(),
      await readFile(new URL(`../${file}`, import.meta.url), 'utf8'),
    );
  }
  for (const file of [
    'oracle/ppi-native-original.mjs',
    'oracle/ppi-runtime-original.mjs',
    'oracle/ppi-dll-loader.mjs',
    'oracle/m2-device-original.mjs',
    'oracle/scalar-handlers.mjs',
    'oracle/scalar-invoke.mjs',
    'oracle/scalar-handlers.mjs/extra',
    'scripts/check-no-exe-addresses.mjs',
  ])
    assert.equal((await fetch(`${url}/${file}`)).status, 404, file);
});

test('the directory development server fingerprints installed files without reading FWP', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'cs2-installed-')),
    hook = join(directory, '.observe-node-files.mjs'),
    input = new Map([
      ['startup.xml', Uint8Array.from(installationStartup)],
      ['kcs.int', kif([['main.kcs', installedStoryMain]])],
      ['scene.int', kif([['start.cst', installedScene('server story')]])],
    ]);
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const [path, bytes] of input) await writeFile(join(directory, path), bytes);
  await writeFile(join(directory, 'scene.int.FWP'), kif([['start.cst', installedScene('media')]]));
  // Observe the actual directory backing, preserving its normal read implementation.
  await writeFile(
    hook,
    `
    import { NodeFile } from ${JSON.stringify(new URL('../scripts/node-files.mjs', import.meta.url).href)};
    const read = NodeFile.prototype.read;
    NodeFile.prototype.read = function (...args) {
      if (/\\.fwp$/i.test(this.path)) console.log('FWP_CONTENT_READ');
      return read.apply(this, args);
    };
  `,
  );
  const { url, output } = await developmentServer(t, {
      nodeArgs: ['--import', hook],
      args: ['--game', directory],
    }),
    manifest = await (await fetch(`${url}/game.json`)).json();
  assert.equal(
    manifest.identity,
    await sourceIdentity(
      new Map([...input].map(([path, bytes]) => [path, new BlobFile(new Blob([bytes]))])),
    ),
  );
  assert.ok(manifest.files.some(({ path }) => path === 'scene.int.FWP'));
  assert.doesNotMatch(output(), /FWP_CONTENT_READ/);
});

async function rawStatus(baseUrl, rawPath) {
  const { hostname, port } = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const req = httpRequest({ hostname, port, path: rawPath, method: 'GET' }, (res) => {
      res.resume();
      res.once('end', () => resolve(res.statusCode));
    });
    req.once('error', reject);
    req.end();
  });
}

test('the development server rejects encoded path traversal, backslashes and symlink escapes', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'cs2-serve-security-'));
  const outside = join(directory, 'outside.txt');
  const gameDir = join(directory, 'game');
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(outside, 'secret');
  const { mkdir } = await import('node:fs/promises');
  await mkdir(gameDir);
  await writeFile(join(gameDir, 'startup.xml'), Uint8Array.from(installationStartup));
  await symlink(outside, join(gameDir, 'escaped.txt'));
  const { url } = await developmentServer(t, { args: ['--game', gameDir] });

  for (const allowed of [
    '/',
    '/index.html',
    '/src/engine.mjs',
    '/web/app.mjs',
    '/third_party/fonts/noto-sans-jp/NotoSansJP.ttf',
    '/game/startup.xml',
  ])
    assert.equal(await rawStatus(url, allowed), 200, allowed);

  for (const rejected of [
    '/src%2f..%2f.git%2fHEAD',
    '/src%2f..%2fpackage.json',
    '/src/..%2fpackage.json',
    '/src/%2e%2e/package.json',
    '/web%2f..%2fpackage.json',
    '/web%2f..%2foracle%2fppi-native-original.mjs',
    '/src/..%5cpackage.json',
    '/src/foo%5cbar.mjs',
    '/src/%00/engine.mjs',
    '/src/%E0%A4%A',
    '/src/',
    '/src/formats',
    '/src//engine.mjs',
    '/src%2f.%2fengine.mjs',
    '/vendor/%2e%2e/zlib/native_zlib.mjs',
    '/game/%2e%2e/outside.txt',
    '/game/escaped.txt',
    '/game/%E0%A4%A',
    '/media/%E0%A4%A',
  ])
    assert.equal(await rawStatus(url, rejected), 404, rejected);
});
