// SPDX-License-Identifier: MPL-2.0
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join, dirname, isAbsolute, posix, relative } from 'node:path';
import { build as esbuild } from 'esbuild';
import { productionFiles, validateOrdinaryDistribution } from './production-files.mjs';
import { checkPluginBoundary, validatePluginDistribution } from './check-plugin-boundary.mjs';
import { checkNativeEntry } from './check-native-entry.mjs';
import { walk } from './node-files.mjs';
import { NATIVE_ZLIB_FILES, NATIVE_ZLIB_SHA256 } from '../src/native/zlib-artifact.mjs';
import { NATIVE_FREETYPE_FILES, NATIVE_FREETYPE_SHA256 } from '../src/native/freetype-artifact.mjs';
import {
  NATIVE_OPENJTALK_FILES,
  NATIVE_OPENJTALK_SHA256,
} from '../src/native/openjtalk-artifact.mjs';

const BUNDLED_ENTRIES = Object.freeze([
  'src/engine.mjs',
  'src/files.mjs',
  'src/audio/openjtalk-worker.mjs',
  'src/emote/psz-worker.mjs',
  'src/native/hg3-prepare-worker.mjs',
  'web/app.mjs',
]);

function rewriteImportMetaUrls(rootDir, targetOutfile) {
  const targetDir = posix.dirname(targetOutfile);
  return {
    name: 'catsystem2-rewrite-import-meta-url',
    setup(build) {
      build.onLoad({ filter: /\.mjs$/ }, async (args) => {
        const relFile = relative(rootDir, args.path).replaceAll('\\', '/');
        const sourceDir = posix.dirname(relFile);
        const raw = await readFile(args.path, 'utf8');
        if (!raw.includes('import.meta.url')) {
          return { contents: raw, loader: 'js' };
        }
        const rewritten = raw.replace(
          /new\s+URL\(\s*(['"])([^'"]+)\1(\s*(?:\+[^,)]+)?)\s*,\s*import\.meta\.url\s*\)/g,
          (match, quote, literal, tail) => {
            if (/^(?:[a-z]+:|\/\/|\/)/i.test(literal)) return match;
            const trailingSlash = literal.endsWith('/');
            const resolved = posix.normalize(posix.join(sourceDir, literal));
            let rel = posix.relative(targetDir, resolved);
            if (!rel.startsWith('.')) rel = './' + rel;
            if (trailingSlash && !rel.endsWith('/')) rel += '/';
            return `new URL(${quote}${rel}${quote}${tail}, import.meta.url)`;
          },
        );
        return { contents: rewritten, loader: 'js' };
      });
    },
  };
}

async function bundleModules(rootDir, outputDir) {
  const common = {
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    logLevel: 'silent',
  };
  await mkdir(join(outputDir, 'src'), { recursive: true });
  await esbuild({
    ...common,
    stdin: {
      contents:
        "export * from './src/engine.mjs';\nexport { GameFiles, RangeFile } from './src/files.mjs';\n",
      resolveDir: rootDir,
      sourcefile: 'catsystem2-engine-entry.mjs',
    },
    outfile: join(outputDir, 'src/engine.mjs'),
    plugins: [rewriteImportMetaUrls(rootDir, 'src/engine.mjs')],
  });
  await writeFile(
    join(outputDir, 'src/files.mjs'),
    "export { GameFiles, RangeFile } from './engine.mjs';\n",
  );
  for (const entry of [
    'src/audio/openjtalk-worker.mjs',
    'src/emote/psz-worker.mjs',
    'src/native/hg3-prepare-worker.mjs',
    'web/app.mjs',
  ]) {
    await mkdir(dirname(join(outputDir, entry)), { recursive: true });
    await esbuild({
      ...common,
      entryPoints: [join(rootDir, entry)],
      outfile: join(outputDir, entry),
      ...(entry === 'web/app.mjs' ? { external: ['../src/engine.mjs', '../src/files.mjs'] } : {}),
      plugins: [rewriteImportMetaUrls(rootDir, entry)],
    });
  }
}

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--output' || !isAbsolute(args[1])))
  throw new Error('Usage: npm run build -- [--output <new absolute directory>]');
const output = args[1] ?? join(root, 'dist');
await checkNativeEntry(root);
const plan = await productionFiles(root);
await checkPluginBoundary(root);
if (!args.length) await rm(output, { recursive: true, force: true });
await mkdir(output);
const bundledModuleSet = new Set(plan.modules);
const staticFiles = plan.files.filter(
  (path) => !path.startsWith('vendor/') && !bundledModuleSet.has(path),
);
for (const path of staticFiles) {
  await mkdir(dirname(join(output, path)), { recursive: true });
  await cp(join(root, path), join(output, path));
}
await bundleModules(root, output);
await mkdir(join(output, 'vendor'));
const zlibRoot = join(root, '.local/vendor/zlib'),
  zlibManifest = JSON.parse(await readFile(join(zlibRoot, 'zlib-manifest.json'), 'utf8'));
if (zlibManifest.artifacts['native_zlib.mjs'].sha256 !== NATIVE_ZLIB_SHA256)
  throw new Error('zlib manifest does not identify the fixed native library');
for (const [name, artifact] of Object.entries(zlibManifest.artifacts)) {
  if (!NATIVE_ZLIB_FILES.includes(name)) throw new Error(`Unexpected zlib artifact ${name}`);
  const bytes = await readFile(join(zlibRoot, name));
  if (
    bytes.length !== artifact.bytes ||
    createHash('sha256').update(bytes).digest('hex') !== artifact.sha256
  )
    throw new Error(`zlib artifact does not match manifest: ${name}`);
}
for (const name of NATIVE_ZLIB_FILES) await cp(join(zlibRoot, name), join(output, 'vendor', name));
const fontRoot = join(root, '.local/vendor/freetype'),
  fontManifest = JSON.parse(await readFile(join(fontRoot, 'freetype-manifest.json'), 'utf8'));
for (const [name, sha256] of Object.entries(NATIVE_FREETYPE_SHA256))
  if (fontManifest.artifacts[name].sha256 !== sha256)
    throw new Error('FreeType manifest does not identify the fixed font backend: ' + name);
for (const [name, artifact] of Object.entries(fontManifest.artifacts)) {
  if (!NATIVE_FREETYPE_FILES.includes(name)) throw new Error(`Unexpected font artifact ${name}`);
  const bytes = await readFile(join(fontRoot, name));
  if (
    bytes.length !== artifact.bytes ||
    createHash('sha256').update(bytes).digest('hex') !== artifact.sha256
  )
    throw new Error(`FreeType artifact does not match manifest: ${name}`);
}
for (const name of NATIVE_FREETYPE_FILES)
  await cp(join(fontRoot, name), join(output, 'vendor', name));
const jtalkRoot = join(root, '.local/vendor/openjtalk'),
  jtalkManifest = JSON.parse(await readFile(join(jtalkRoot, 'openjtalk-manifest.json'), 'utf8'));
for (const [name, sha256] of Object.entries(NATIVE_OPENJTALK_SHA256))
  if (jtalkManifest.artifacts[name].sha256 !== sha256)
    throw new Error('Open JTalk manifest differs: ' + name);
for (const [name, artifact] of Object.entries(jtalkManifest.artifacts)) {
  if (!NATIVE_OPENJTALK_FILES.includes(name))
    throw new Error('Unexpected Open JTalk artifact: ' + name);
  const bytes = await readFile(join(jtalkRoot, name));
  if (
    bytes.length !== artifact.bytes ||
    createHash('sha256').update(bytes).digest('hex') !== artifact.sha256
  )
    throw new Error('Open JTalk artifact differs: ' + name);
}
for (const name of NATIVE_OPENJTALK_FILES)
  await cp(join(jtalkRoot, name), join(output, 'vendor', name));
const files = [];
for (const entry of (await walk(output)).sort((a, b) => a.path.localeCompare(b.path)))
  files.push({
    path: entry.path,
    size: entry.size,
    sha256: createHash('sha256')
      .update(await readFile(join(output, entry.path)))
      .digest('hex'),
  });
validatePluginDistribution(files);
validateOrdinaryDistribution(files);
const expected = [
  ...new Set([...staticFiles, ...BUNDLED_ENTRIES, ...plan.vendor.map((row) => row.file)]),
].sort();
const actual = files.map((row) => row.path).sort();
if (JSON.stringify(actual) !== JSON.stringify(expected))
  throw new Error('Actual distribution differs from its ordinary dependency/asset closure');
await writeFile(
  join(output, 'build.json'),
  JSON.stringify({ format: 'catsystem2-web-standalone', files }, null, 2) + '\n',
);
console.log(`Built ${files.length} standalone files; no game assets included.`);
