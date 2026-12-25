// SPDX-License-Identifier: MPL-2.0
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { nodeGame } from './node-files.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const CHUNK_BYTES = 4 * 1024 * 1024;
const VIDEO_EXT_RE = /\.(wmv|avi|mpg|mpeg|ogv)$/i;

async function digestFile(filePath) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(filePath)) hash.update(bytes);
  return hash.digest('hex');
}

async function digestHit(hit) {
  const hash = createHash('sha256');
  for (let pos = 0; pos < hit.size; pos += CHUNK_BYTES) {
    const take = Math.min(CHUNK_BYTES, hit.size - pos);
    hash.update(await hit.file.read(hit.offset + pos, take));
  }
  return hash.digest('hex');
}

async function extractHitToFile(hit, destPath) {
  const writer = createWriteStream(destPath, { flags: 'w', mode: 0o600 });
  try {
    for (let pos = 0; pos < hit.size; pos += CHUNK_BYTES) {
      const take = Math.min(CHUNK_BYTES, hit.size - pos);
      const chunk = await hit.file.read(hit.offset + pos, take);
      if (!writer.write(chunk)) {
        await new Promise((res, rej) => {
          writer.once('drain', res);
          writer.once('error', rej);
        });
      }
    }
    await new Promise((res, rej) => writer.end((error) => (error ? rej(error) : res())));
  } catch (error) {
    writer.destroy();
    await rm(destPath, { force: true });
    throw error;
  }
}

export async function prepareMedia(
  gamePath,
  { outputRoot, ffmpeg = 'ffmpeg', quiet = false } = {},
) {
  const game = await nodeGame(gamePath);
  try {
    const sourceIdentity = await game.fingerprint();
    const destination = outputRoot
      ? resolve(outputRoot)
      : resolve(root, '.local/media', sourceIdentity);
    const groups = new Map();
    const fileIds = new WeakMap();
    let nextFileId = 1;
    const fileKey = (hit) => {
      let id = fileIds.get(hit.file);
      if (!id) {
        id = nextFileId++;
        fileIds.set(hit.file, id);
      }
      return `${id}:${hit.offset}:${hit.size}`;
    };
    const records = [];
    await mkdir(destination, { recursive: true });
    let previous;
    try {
      previous = JSON.parse(await readFile(resolve(destination, 'provenance.json'), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    // Qualified resources keep archives with duplicate basenames independent.
    for (const [name, hit] of [...game.qualifiedIndex, ...game.index]) {
      if (!VIDEO_EXT_RE.test(name)) continue;
      if (hit.size <= 0) continue;
      const key = fileKey(hit);
      if (!groups.has(key)) groups.set(key, { hit, sources: [] });
      groups.get(key).sources.push(name);
    }
    const byDigest = new Map();
    for (const { hit, sources } of groups.values()) {
      const sourceSha256 = await digestHit(hit),
        sourceSize = hit.size,
        digestKey = `${sourceSize}:${sourceSha256}`,
        existing = byDigest.get(digestKey);
      if (existing) {
        for (const name of sources) existing.sources.add(name);
      } else {
        byDigest.set(digestKey, { hit, sourceSize, sourceSha256, sources: new Set(sources) });
      }
    }
    const usedOutputs = new Set();
    let clipSeq = 0;
    for (const { hit, sourceSize, sourceSha256, sources: sourceSet } of byDigest.values()) {
      const sources = [...sourceSet].sort(),
        stem = sources[0]
          .split('/')
          .at(-1)
          .replace(/\.[^.]+$/, '');
      let output = `${stem}.mp4`;
      if (usedOutputs.has(output.toLowerCase())) {
        output = `${stem}-${sourceSha256.slice(0, 12)}.mp4`;
        let collision = 2;
        while (usedOutputs.has(output.toLowerCase())) {
          output = `${stem}-${sourceSha256.slice(0, 12)}-${collision++}.mp4`;
        }
      }
      usedOutputs.add(output.toLowerCase());
      const outputPath = resolve(destination, output),
        temporary = `${outputPath}.partial.mp4`;
      const known =
        previous?.sourceIdentity === sourceIdentity &&
        previous.records.find(
          (record) => record.sourceSha256 === sourceSha256 && record.output === output,
        );
      let reused = false;
      if (known)
        try {
          reused = (await digestFile(outputPath)) === known.outputSha256;
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      if (!reused) {
        const tempInput = resolve(
          destination,
          `.source-${++clipSeq}-${sourceSha256.slice(0, 12)}.bin`,
        );
        await extractHitToFile(hit, tempInput);
        try {
          const child = spawn(
            ffmpeg,
            [
              '-nostdin',
              '-hide_banner',
              '-loglevel',
              'error',
              '-i',
              tempInput,
              '-map',
              '0:v:0',
              '-map',
              '0:a:0?',
              '-c:v',
              'libx264',
              '-preset',
              'fast',
              '-crf',
              '18',
              '-pix_fmt',
              'yuv420p',
              '-vf',
              'scale=max(2\\,trunc(iw/2)*2):max(2\\,trunc(ih/2)*2)',
              '-c:a',
              'aac',
              '-b:a',
              '192k',
              '-ac',
              '2',
              '-movflags',
              '+faststart',
              '-y',
              temporary,
            ],
            { stdio: ['ignore', 'inherit', 'inherit'] },
          );
          await new Promise((res, rej) => {
            child.once('error', rej);
            child.once('close', (code) =>
              code === 0 ? res() : rej(new Error(`FFmpeg failed for ${sources[0]}: ${code}`)),
            );
          });
          await rename(temporary, outputPath);
        } catch (error) {
          await rm(temporary, { force: true });
          throw error;
        } finally {
          await rm(tempInput, { force: true });
        }
      }
      records.push({
        sources,
        sourceSize,
        sourceSha256,
        output,
        outputSha256: await digestFile(outputPath),
        mime: 'video/mp4',
      });
      if (!quiet) console.log(`Prepared ${sources[0]}${reused ? ' (verified cache)' : ''}`);
    }
    await writeFile(
      resolve(destination, 'provenance.json'),
      JSON.stringify(
        { sourceIdentity, command: 'ffmpeg libx264 crf18 yuv420p + AAC 192k', records },
        null,
        2,
      ) + '\n',
    );
    return { destination, sourceIdentity, videos: records.length, records };
  } finally {
    await game.close?.();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) {
    console.error('Usage: node scripts/prepare-media.mjs <game-directory-or-zip>');
    process.exit(1);
  }
  const result = await prepareMedia(process.argv[2]);
  console.log(JSON.stringify({ destination: result.destination, videos: result.videos }));
}
