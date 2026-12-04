// SPDX-License-Identifier: MPL-2.0
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [library] = process.argv.slice(2);
if (!['ppi', 'zlib', 'freetype', 'openjtalk'].includes(library))
  throw new Error('Expected ppi, zlib, freetype or openjtalk');
const source = resolve('.local/vendor', library),
  destination = resolve('.local/ci-native', library),
  manifestName = library === 'ppi' ? 'manifest.json' : `${library}-manifest.json`,
  manifest = JSON.parse(await readFile(resolve(source, manifestName), 'utf8'));
await mkdir(destination, { recursive: true });
for (const [name, artifact] of Object.entries(manifest.artifacts)) {
  if (name.includes('/') || name.includes('\\') || name === '.' || name === '..')
    throw new Error(`Invalid native artifact name: ${name}`);
  const bytes = await readFile(resolve(source, name));
  if (
    createHash('sha256').update(bytes).digest('hex') !== artifact.sha256 ||
    (artifact.bytes !== undefined && bytes.length !== artifact.bytes)
  )
    throw new Error(`Native artifact differs from its manifest: ${library}/${name}`);
  await copyFile(resolve(source, name), resolve(destination, name));
}
await copyFile(resolve(source, manifestName), resolve(destination, manifestName));
