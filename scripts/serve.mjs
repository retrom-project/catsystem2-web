// SPDX-License-Identifier: MPL-2.0
import { createServer } from 'node:http';
import { realpath, stat, readFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, sep, extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { nativeEntryGraph } from './check-native-entry.mjs';
import { walk, NodeFile } from './node-files.mjs';
import { GameFiles } from '../src/files.mjs';
import { PPI_BACKEND_FILES } from '../oracle/ppi-backend-artifact.mjs';
import { NATIVE_ZLIB_FILES } from '../src/native/zlib-artifact.mjs';
import { NATIVE_FREETYPE_FILES } from '../src/native/freetype-artifact.mjs';
import { NATIVE_OPENJTALK_FILES } from '../src/native/openjtalk-artifact.mjs';
const args = process.argv.slice(2),
  option = (key, fallback) => (args.includes(key) ? args[args.indexOf(key) + 1] : fallback);
const root = await realpath(fileURLToPath(new URL('..', import.meta.url))),
  srcRoot = await realpath(resolve(root, 'src')),
  webRoot = await realpath(resolve(root, 'web')),
  indexFile = await realpath(resolve(root, 'index.html')),
  defaultFontFile = await realpath(resolve(root, 'third_party/fonts/noto-sans-jp/NotoSansJP.ttf')),
  port = Number(option('--port', '4101'));
const oracleFiles = new Map();
for (const file of await nativeEntryGraph(root, 'web/transitional-entry.mjs')) {
  const resolved = await realpath(resolve(root, file));
  if (!resolved.startsWith(root + sep)) throw new Error(`Oracle path escaped root: ${file}`);
  oracleFiles.set(file, resolved);
}
const gameRoot = option('--game') ? await realpath(option('--game')) : null;
const gameFiles = gameRoot ? await walk(gameRoot) : [];
const files = new Map(gameFiles.map((f) => [f.path, f]));
const identity = gameRoot
  ? await new GameFiles(
      new Map(gameFiles.map((f) => [f.path, new NodeFile(resolve(gameRoot, f.path), f.size)])),
    ).fingerprint()
  : null;
const mediaRoot = identity ? resolve(root, '.local/media', identity) : null;
let mediaRealRoot = null;
let mediaFiles = [];
const media = {};
try {
  if (mediaRoot) {
    mediaRealRoot = await realpath(mediaRoot);
    const provenance = JSON.parse(
      await readFile(resolve(mediaRealRoot, 'provenance.json'), 'utf8'),
    );
    if (provenance.sourceIdentity !== identity)
      throw new Error('Prepared movie source identity differs');
    const candidates = (await walk(mediaRealRoot)).filter((f) => /\.(mp4|webm)$/i.test(f.path));
    for (const record of provenance.records) {
      const file = candidates.find((f) => f.path === record.output);
      if (!file || !Array.isArray(record.sources) || !/^[0-9a-f]{64}$/.test(record.sourceSha256))
        throw new Error('Prepared movie record is incomplete; run prepare:media');
      const hash = createHash('sha256');
      for await (const bytes of createReadStream(resolve(mediaRealRoot, file.path)))
        hash.update(bytes);
      if (hash.digest('hex') !== record.outputSha256)
        throw new Error('Prepared movie output hash differs');
      mediaFiles.push(file);
      for (const source of record.sources)
        media[source] = {
          sourceIdentity: identity,
          sourceSize: record.sourceSize,
          sourceSha256: record.sourceSha256,
          outputSha256: record.outputSha256,
          mime: record.mime,
          url: `/media/${encodeURIComponent(file.path)}`,
        };
    }
  }
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
const mime = {
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.js': 'text/javascript',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};
function decodeRequestPath(raw) {
  let decoded;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) return null;
  return decoded;
}
const server = createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405);
      response.end();
      return;
    }
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/game.json') {
      if (!gameRoot) {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(
        JSON.stringify({
          identity,
          media,
          files: gameFiles.map((f) => ({
            ...f,
            url: `/game/${f.path.split('/').map(encodeURIComponent).join('/')}`,
          })),
        }),
      );
      return;
    }
    let path;
    if (url.pathname.startsWith('/vendor/')) {
      const name = decodeRequestPath(url.pathname.slice(8));
      const vendor =
        !name || name.includes('/')
          ? null
          : PPI_BACKEND_FILES.includes(name)
            ? 'ppi'
            : NATIVE_ZLIB_FILES.includes(name)
              ? 'zlib'
              : NATIVE_FREETYPE_FILES.includes(name)
                ? 'freetype'
                : NATIVE_OPENJTALK_FILES.includes(name)
                  ? 'openjtalk'
                  : null;
      if (!vendor) {
        response.writeHead(404);
        response.end();
        return;
      }
      const vendorDir = await realpath(resolve(root, '.local/vendor', vendor));
      path = await realpath(resolve(vendorDir, name));
      if (!path.startsWith(vendorDir + sep)) {
        response.writeHead(404);
        response.end();
        return;
      }
    } else if (url.pathname.startsWith('/media/')) {
      const name = decodeRequestPath(url.pathname.slice(7));
      if (!name || !mediaRealRoot || !mediaFiles.some((f) => f.path === name)) {
        response.writeHead(404);
        response.end();
        return;
      }
      path = await realpath(resolve(mediaRealRoot, name));
      if (!path.startsWith(mediaRealRoot + sep)) {
        response.writeHead(404);
        response.end();
        return;
      }
    } else if (url.pathname.startsWith('/game/')) {
      const name = decodeRequestPath(url.pathname.slice(6));
      if (!name || !gameRoot || !files.has(name)) {
        response.writeHead(404);
        response.end();
        return;
      }
      path = await realpath(resolve(gameRoot, name));
      if (!path.startsWith(gameRoot + sep)) {
        response.writeHead(404);
        response.end();
        return;
      }
    } else {
      const name = url.pathname === '/' ? 'index.html' : decodeRequestPath(url.pathname.slice(1));
      if (!name) {
        response.writeHead(404);
        response.end();
        return;
      }
      let allowedFile = null,
        allowedDir = null;
      if (name === 'index.html') allowedFile = indexFile;
      else if (name === 'third_party/fonts/noto-sans-jp/NotoSansJP.ttf')
        allowedFile = defaultFontFile;
      else if (oracleFiles.has(name)) allowedFile = oracleFiles.get(name);
      else if (name.startsWith('src/')) allowedDir = srcRoot;
      else if (name.startsWith('web/')) allowedDir = webRoot;
      else {
        response.writeHead(404);
        response.end();
        return;
      }
      path = await realpath(resolve(root, name));
      if (allowedFile ? path !== allowedFile : !path.startsWith(allowedDir + sep)) {
        response.writeHead(404);
        response.end();
        return;
      }
    }
    const info = await stat(path),
      range = request.headers.range;
    if (!info.isFile()) {
      response.writeHead(404);
      response.end();
      return;
    }
    const headers = {
      'Content-Type':
        extname(path) === '.mp4' ? 'video/mp4' : mime[extname(path)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'Accept-Ranges': 'bytes',
    };
    let streamRange;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (match && !match[2]) match[2] = String(info.size - 1);
      if (!match || +match[1] > +match[2] || +match[2] >= info.size) {
        response.writeHead(416, { 'Content-Range': `bytes */${info.size}` });
        response.end();
        return;
      }
      const start = +match[1],
        end = +match[2];
      streamRange = { start, end };
      response.writeHead(206, {
        ...headers,
        'Content-Length': end - start + 1,
        'Content-Range': `bytes ${start}-${end}/${info.size}`,
      });
    } else response.writeHead(200, { ...headers, 'Content-Length': info.size });
    if (request.method === 'HEAD') response.end();
    else await pipeline(createReadStream(path, streamRange), response);
  } catch (error) {
    if (error.code === 'ERR_STREAM_PREMATURE_CLOSE') return;
    if (response.headersSent || response.destroyed) response.destroy();
    else {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500);
      response.end(error.code === 'ENOENT' ? 'Not found' : 'Read failed');
    }
    console.error(error);
  }
});
server.listen(port, '127.0.0.1', () =>
  console.log(
    `CatSystem2 Web: http://localhost:${port}${gameRoot ? ' (read-only game directory mounted)' : ''}`,
  ),
);
let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  const deadline = setTimeout(() => server.closeAllConnections(), 1000);
  deadline.unref();
  server.close(() => clearTimeout(deadline));
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, shutdown);
