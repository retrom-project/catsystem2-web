// SPDX-License-Identifier: MPL-2.0
// Optional offline facts only: no resource origin, ABI, includes or admission.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readKCS, KCSMachine } from '../src/kcs.mjs';
import { readFES, readScene } from '../src/formats/scene.mjs';

export const scriptHash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const jsonHash = (value) => scriptHash(JSON.stringify(value) ?? 'null');
const schemaVersion = 1;
const root = fileURLToPath(new URL('..', import.meta.url));

// Hash actual implementation sources, their transitive imports, package lock
// and Node (text/zlib providers). A Git HEAD or a manually bumped version would
// miss uncommitted parser/dependency changes. Do not memoize across surveys.
export async function scriptParserIdentity(sourceRoot = root) {
  const { nativeEntryGraph } = await import('./check-native-entry.mjs');
  const files = await nativeEntryGraph(sourceRoot, 'scripts/script-parse-cache.mjs');
  files.push('package-lock.json');
  const sources = [];
  for (const file of files.sort())
    sources.push({ file, sha256: scriptHash(await readFile(join(sourceRoot, file))) });
  return { sha256: jsonHash({ schemaVersion, runtime: process.versions, sources }), sources };
}

async function decode(kind, bytes) {
  if (kind === 'cst') return await readScene(bytes);
  if (kind === 'fes' || kind === 'h') {
    return await readFES(bytes);
  }
  if (kind !== 'kcs') throw new Error(`Unsupported script cache kind: ${kind}`);
  const script = await readKCS(bytes),
    decoder = Object.create(KCSMachine.prototype),
    calls = [];
  decoder.script = script;
  for (let pc = 0; pc < script.codeSize; ) {
    const instruction = decoder.instruction(pc);
    if (instruction.op === 43) {
      const [id, count] = instruction.args;
      calls.push({
        pc,
        id: id.mode & 0x50 ? null : id.value,
        idMode: id.mode,
        countMode: count.mode,
        argumentWords: !(count.mode & 0x50) && count.value % 4 === 0 ? count.value / 4 : null,
      });
    }
    pc += instruction.size;
  }
  return {
    formatVersion: script.formatVersion,
    scriptVersion: script.scriptVersion,
    debugBytes: script.debugSize,
    codeBytes: script.codeSize,
    calls,
    strings: [...script.strings.values()],
  };
}

function validFacts(kind, facts) {
  if (!facts || typeof facts !== 'object' || Array.isArray(facts)) return false;
  if (kind === 'cst')
    return (
      Array.isArray(facts.lines) &&
      facts.lines.every(
        (row) => row && Number.isInteger(row.kind) && typeof row.text === 'string',
      ) &&
      Array.isArray(facts.blocks) &&
      facts.blocks.every(
        (row) => Array.isArray(row) && row.length === 2 && row.every(Number.isInteger),
      )
    );
  if (kind === 'fes' || kind === 'h')
    return (
      typeof facts.prepared === 'boolean' &&
      typeof facts.text === 'string' &&
      Array.isArray(facts.bytes) &&
      facts.bytes.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
    );
  return (
    kind === 'kcs' &&
    ['formatVersion', 'scriptVersion', 'debugBytes', 'codeBytes'].every((key) =>
      Number.isInteger(facts[key]),
    ) &&
    Array.isArray(facts.strings) &&
    facts.strings.every((value) => typeof value === 'string') &&
    Array.isArray(facts.calls) &&
    facts.calls.every(
      (call) =>
        call &&
        ['pc', 'idMode', 'countMode'].every((key) => Number.isInteger(call[key])) &&
        ['id', 'argumentWords'].every((key) => call[key] === null || Number.isInteger(call[key])),
    )
  );
}

const restore = (kind, facts) => {
  if (kind === 'fes' || kind === 'h') return { ...facts, bytes: new Uint8Array(facts.bytes) };
  return structuredClone(facts);
};

export async function parseScript(kind, bytes, cache) {
  if (cache) return await cache.parse(kind, bytes);
  // Each reader already owns its result. No cache/pending caller can share it.
  return { facts: await decode(kind, bytes) };
}

export class ScriptParseCache {
  static async open(directory) {
    return new ScriptParseCache(directory, await scriptParserIdentity());
  }

  constructor(directory, parser) {
    this.directory = directory;
    this.parser = parser;
    this.pending = new Map();
    this.stats = {
      hits: 0,
      misses: 0,
      invalid: 0,
      readErrors: 0,
      writes: 0,
      writeErrors: 0,
      kinds: {},
    };
  }

  summary(since) {
    const stats = structuredClone(this.stats);
    if (since) {
      for (const key of Object.keys(stats).filter((key) => key !== 'kinds'))
        stats[key] -= since[key] ?? 0;
      for (const [kind, counts] of Object.entries(stats.kinds))
        for (const key of ['hits', 'misses']) counts[key] -= since.kinds?.[kind]?.[key] ?? 0;
    }
    return { parserSha256: this.parser.sha256, ...stats };
  }

  async parse(kind, bytes) {
    const contentSha256 = scriptHash(bytes),
      // .h and .fes use exactly the same decoder, so extensions cannot block reuse.
      codec = kind === 'h' ? 'fes' : kind,
      key = jsonHash({
        schemaVersion,
        parserSha256: this.parser.sha256,
        kind: codec,
        contentSha256,
      });
    const stats = (this.stats.kinds[codec] ??= { hits: 0, misses: 0 });
    if (this.pending.has(key)) {
      const { facts } = await this.pending.get(key);
      this.stats.hits++;
      stats.hits++;
      return {
        facts: restore(kind, facts),
        cache: { key, parserSha256: this.parser.sha256, hit: true },
      };
    }
    const pending = this.load(codec, bytes, key, contentSha256, stats);
    this.pending.set(key, pending);
    try {
      const { facts, hit } = await pending;
      return { facts: restore(kind, facts), cache: { key, parserSha256: this.parser.sha256, hit } };
    } finally {
      this.pending.delete(key);
    }
  }

  async load(kind, bytes, key, contentSha256, stats) {
    const path = join(this.directory, this.parser.sha256, `${key}.json`);
    try {
      const record = JSON.parse(await readFile(path, 'utf8'));
      if (
        record?.schemaVersion === schemaVersion &&
        record.key === key &&
        record.kind === kind &&
        record.contentSha256 === contentSha256 &&
        record.parserSha256 === this.parser.sha256 &&
        record.factsSha256 === jsonHash(record.facts) &&
        validFacts(kind, record.facts)
      ) {
        this.stats.hits++;
        stats.hits++;
        return { facts: record.facts, hit: true };
      }
      this.stats.invalid++;
    } catch (error) {
      if (error.code !== 'ENOENT') {
        if (error instanceof SyntaxError) this.stats.invalid++;
        else this.stats.readErrors++;
      }
    }
    this.stats.misses++;
    stats.misses++;
    // Failed decodes are never cached. Other processes may duplicate work but
    // atomically publish the same immutable value; no stale lock can block a run.
    const decoded = await decode(kind, bytes),
      facts = kind === 'fes' ? { ...decoded, bytes: [...decoded.bytes] } : decoded,
      record = {
        schemaVersion,
        key,
        kind,
        contentSha256,
        parserSha256: this.parser.sha256,
        factsSha256: jsonHash(facts),
        facts,
      },
      temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
    try {
      await mkdir(join(this.directory, this.parser.sha256), { recursive: true, mode: 0o700 });
      await writeFile(temporary, JSON.stringify(record), { flag: 'wx', mode: 0o600 });
      await rename(temporary, path);
      this.stats.writes++;
    } catch {
      this.stats.writeErrors++;
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
    return { facts, hit: false };
  }
}
