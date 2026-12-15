// SPDX-License-Identifier: MPL-2.0
// Offline source inventory. Never executes KCS, FES, CST or a native library.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodeGame } from './node-files.mjs';
import { inspectKCS } from './survey-native-corpus.mjs';
import { parseScript, ScriptParseCache } from './script-parse-cache.mjs';
import {
  scriptAnalysis,
  surveyHash,
  compareSurveys,
  surveyRowsBySource,
  surveyRowKinds,
} from './survey-delta.mjs';
import { cstCondition } from '../src/cst-syntax.mjs';
import { evaluate } from '../src/fes/expression.mjs';
import { parseProgram } from '../src/fes/program.mjs';
import { replaceFESMacros } from '../src/fes/source.mjs';
import { fesByteView } from '../src/fes/tokens.mjs';
import { commandBody } from './fes-audit.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { selectNativeProfile } from '../src/native/profile.mjs';
import { ppiName, ppiVersion } from '../src/ppi/plugin-identity.mjs';
import { PPI_IMPLEMENTATIONS } from '../src/ppi/plugins/index.mjs';
import { VERIFIED_PPI_VERSIONS } from '../src/ppi/verified-versions.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const errorReason = (error) =>
  error.message || `Decoder failed without a message (${error.name ?? typeof error})`;
const controls = new Set(['stop', 'set', 'alpha', 'fade', 'blend', 'start', 'pause', 'disp']);
const sampleSource = (name) => /(?:^|[/\\])sample[^/\\]*\.cst$/i.test(name);
const literalName = (value) => Boolean(value) && !/[#$%{}()[\]]/.test(value);
const stem = (name) => name.toLowerCase().replace(/\.cst$/, '');

function words(source) {
  const result = [];
  let start = 0,
    depth = 0;
  for (let at = 0; at <= source.length; at++) {
    if (source[at] === '(' || source[at] === '[') depth++;
    if (source[at] === ')' || source[at] === ']') depth--;
    if (depth < 0) throw new Error('Unbalanced command parameters');
    if (at === source.length || (!depth && /\s/.test(source[at]))) {
      if (at > start) result.push(source.slice(start, at));
      start = at + 1;
    }
  }
  if (depth) throw new Error('Unbalanced command parameters');
  return result;
}
function constants() {
  const numbers = new Map(),
    strings = new Map();
  const context = {
    global(index) {
      if (!numbers.has(index)) throw new Error('Unknown variable');
      return numbers.get(index);
    },
    setGlobal(index, value) {
      numbers.set(index, value);
    },
  };
  return {
    strings,
    clear() {
      numbers.clear();
      strings.clear();
    },
    number(text) {
      try {
        return evaluate(text.replace(/\$([\da-f]+)\b/gi, '0x$1'), context);
      } catch {
        return null;
      }
    },
    expand(text) {
      return text.replace(/\$str(\d+)/gi, (raw, n) => strings.get(Number(n)) ?? raw);
    },
  };
}
function particleCommand(tokens, at, state) {
  if (controls.has(tokens[1]?.toLowerCase()) || controls.has(tokens[2]?.toLowerCase()))
    return {
      ...at,
      kind: 'control',
      operation: tokens[2] && !controls.has(tokens[1]?.toLowerCase()) ? tokens[2] : tokens[1],
    };
  if (tokens.length < 7)
    return { ...at, kind: 'unresolved', reason: 'No complete plugin load argument list' };
  const program = state.expand(tokens[2]),
    texture = state.expand(tokens[3]);
  if (!literalName(program))
    return {
      ...at,
      kind: 'unresolved',
      program,
      reason: 'Plugin name requires runtime string state',
    };
  return {
    ...at,
    kind: 'load',
    program,
    plugin: ppiName(program),
    texture,
    input: {
      bank: state.number(tokens[1]),
      count: state.number(tokens[4]),
      priority: state.number(tokens[5]),
      attachment: state.number(tokens[6]),
      registers: tokens.slice(7).map((token) => state.number(token)),
    },
    argumentTokens: tokens.slice(1),
  };
}

export function inspectParticleCST(lines, source) {
  const state = constants(),
    sites = [],
    edges = [],
    dynamic = [],
    errors = [];
  for (const [index, row] of lines.entries()) {
    if (row.kind !== 0x30) {
      state.clear();
      continue;
    }
    const raw = row.text.trim(),
      at = { source, line: index + 1, raw };
    try {
      let body = state.expand(raw),
        guard = true;
      while (/^if\s*\(/.test(body)) {
        const condition = cstCondition(body),
          result = state.number(condition.expression);
        guard =
          guard === false || result === 0 ? false : guard === null || result === null ? null : true;
        body = condition.command;
      }
      const head = body.match(/^\S+/)?.[0]?.toLowerCase();
      if (
        !['particle3', 'str', 'strn', 'next', 'call', 'scene'].includes(head) &&
        !/^(?:\+\+|--)?#/.test(body) &&
        !/^\$str/i.test(head ?? '')
      ) {
        state.clear();
        continue;
      }
      const tokens = words(body);
      if (!head || head.startsWith(';') || head.startsWith('//')) continue;
      if (head === 'particle3') {
        sites.push(
          particleCommand(
            tokens,
            {
              ...at,
              body,
              guard,
              sourceRole: sampleSource(source) ? 'example-name-hint' : 'scene-source',
            },
            state,
          ),
        );
        state.clear();
        continue;
      }
      if (['next', 'call', 'scene'].includes(head))
        edges.push({ ...at, target: state.expand(tokens[1] ?? ''), guard });
      if (/^\$str/i.test(head))
        dynamic.push({ ...at, reason: 'Command head requires runtime string state' });
      if (guard === false) continue;
      if (guard === null) {
        state.clear();
        continue;
      }
      if (head === 'str' && /^\d+$/.test(tokens[1] ?? '')) {
        const value = state.expand(tokens.slice(2).join(' '));
        if (/\$str\d+/i.test(value)) state.strings.delete(Number(tokens[1]));
        else state.strings.set(Number(tokens[1]), value);
      } else if (head === 'strn' && /^\d+$/.test(tokens[1] ?? '')) {
        const value = state.number(tokens.slice(2).join(' '));
        if (value === null) state.strings.delete(Number(tokens[1]));
        else state.strings.set(Number(tokens[1]), String(value));
      } else if (/^(?:\+\+|--)?#/.test(body)) {
        if (state.number(body) === null) state.clear();
      } else state.clear();
    } catch (error) {
      state.clear();
      errors.push({ ...at, reason: errorReason(error) });
    }
  }
  return { sites, edges, dynamic, errors };
}

function hitInfo(hit) {
  return hit ? { path: hit.path, offset: hit.offset, size: hit.size } : null;
}
function kcsContainer(game, path, name) {
  const normalize = (value) => value.replaceAll('\\', '/').toLowerCase(),
    source = normalize(path),
    roles = new Set();
  for (const entry of game.nativeResources?.entries ?? []) {
    if (!['kcs', 'mot', 'ptcl'].includes(entry.name.toLowerCase())) continue;
    const archive = normalize(entry.archive),
      directory = normalize(entry.directory);
    if ((archive && source === archive) || (directory && source.startsWith(`${directory}/`)))
      roles.add(entry.name.toLowerCase());
  }
  if (roles.size === 1)
    return { container: `${[...roles][0]}.int`, basis: 'unique-startup-mount-role' };
  // A global update archive can replace all three namespaces. Its physical
  // filename does not identify the caller, even when it contains main scripts.
  if (roles.size > 1) return { container: '', basis: 'ambiguous-startup-mount-role' };
  const member = normalize(name),
    override = game.nativeSearch?.overrides?.find(
      (archive) => normalize(archive.entries.get(member)?.path ?? '') === source,
    ),
    contexts = [];
  if (override)
    for (const entry of game.nativeResources?.entries ?? []) {
      if (!['kcs', 'mot', 'ptcl'].includes(entry.name.toLowerCase())) continue;
      const archive = game.nativeSearch.archives.get(normalize(entry.archive));
      if (archive?.entries.has(member))
        contexts.push({ role: entry.name.toLowerCase(), archive: entry.archive });
    }
  const inheritedRoles = new Set(contexts.map((row) => row.role));
  if (inheritedRoles.size === 1)
    return {
      container: `${[...inheritedRoles][0]}.int`,
      basis: 'unique-overridden-startup-member',
      contexts,
    };
  return { container: path, basis: 'physical-container-name', contexts };
}
function shadowedKCSNamespaces(game) {
  const members = new Map();
  for (const entry of game.nativeResources?.entries ?? []) {
    if (!['kcs', 'mot', 'ptcl'].includes(entry.name.toLowerCase())) continue;
    const archive = entry.archive.replaceAll('\\', '/').toLowerCase(),
      table = game.nativeSearch?.archives?.get(archive);
    for (const name of table?.entries.keys() ?? []) {
      if (!name.endsWith('.kcs')) continue;
      const contexts = members.get(name) ?? [];
      contexts.push({ role: entry.name, archive: entry.archive });
      members.set(name, contexts);
    }
  }
  return [...members]
    .filter(([, contexts]) => new Set(contexts.map((row) => row.archive.toLowerCase())).size > 1)
    .map(([source, contexts]) => ({
      source,
      kind: 'kcs-shadowed-namespaces',
      contexts,
      reason:
        'Bare resource names cannot inventory all KCS mount namespaces; inspect the qualified containers',
    }));
}
async function resource(game, name, kind) {
  if (kind === 'ppi' && game.nativeResources && game.readLoose) {
    const path = game.nativeResources.resolveLoose(name, 'ptclpi');
    if (path === null) return null;
    const bytes = await game.readLoose(path);
    return bytes === null
      ? null
      : { bytes, source: { path, librarySearch: 'native-loose-library' } };
  }
  if (game.nativeCandidates) {
    const candidate = game.nativeCandidates(name, 3).find((row) => row.hit);
    if (!candidate) return null;
    const hit = candidate.hit;
    return { bytes: await hit.file.read(hit.offset, hit.size), source: hitInfo(hit) };
  }
  const bytes = await game.read(name);
  return bytes === null ? null : { bytes, source: hitInfo(game.lookup?.(name)) };
}

export async function surveyPPIUsage(
  game,
  {
    profile,
    implementations = PPI_IMPLEMENTATIONS,
    verified = VERIFIED_PPI_VERSIONS,
    cache,
    previous,
  } = {},
) {
  const cacheBefore = cache?.summary(),
    selected = profile ? null : await selectNativeProfile(game);
  profile ??= selected.profile;
  const abi = nativeABI(profile),
    result = {
      profile,
      sdk: abi.engineVersion,
      executable: selected
        ? { name: selected.executable.name, sha256: hash(selected.executable.bytes) }
        : null,
      scope:
        'Offline effective resources only. Source/entry paths are conservative candidates, not feasible execution proof. Example labels are filename hints. No media decoding or script/native execution.',
      plugins: [],
      scripts: [],
      sites: [],
      unresolved: [],
      references: [],
      roots: [],
      edges: [],
      errors: [],
    },
    texts = new Map(),
    scriptsByName = new Map();
  result.unresolved.push(...shadowedKCSNamespaces(game));
  for (const name of game.names('ppi')) {
    try {
      const loaded = await resource(game, name, 'ppi');
      if (!loaded) {
        result.references.push({
          source: name,
          kind: 'unavailable-library',
          reason: 'Not available through the native loose-library search',
        });
        continue;
      }
      const sha256 = hash(loaded.bytes),
        key = ppiName(name),
        version = ppiVersion(loaded.bytes),
        directReviewed = verified.find(
          (row) => row.name === key && row.version === version && row.sha256 === sha256,
        ),
        aliasReviewed =
          !directReviewed && !implementations[key] && version != null
            ? verified.find((row) => {
                if (row.version !== version || row.sha256 !== sha256) return false;
                const def = implementations[row.name];
                return Boolean(row.variant ? def?.variants?.[row.variant] : def);
              })
            : undefined,
        reviewed = directReviewed ?? aliasReviewed,
        definition =
          implementations[key] ?? (reviewed ? implementations[reviewed.name] : undefined),
        implementation = reviewed?.variant ? definition?.variants?.[reviewed.variant] : definition;
      result.plugins.push({
        name: key,
        path: name,
        source: loaded.source,
        sha256,
        version,
        implemented: Boolean(implementation),
        verified: Boolean(reviewed),
        variant: reviewed?.variant ?? null,
        implementation: implementation?.name ?? null,
      });
    } catch (error) {
      result.errors.push({ source: name, reason: errorReason(error) });
    }
  }
  for (const kind of ['cst', 'fes', 'h', 'kcs'])
    for (const name of game.names(kind)) {
      try {
        const loaded = await resource(game, name, kind);
        if (!loaded) {
          result.unresolved.push({
            source: name,
            reason: 'Listed resource is not mounted by native search',
          });
          continue;
        }
        const script = { name, kind, sha256: hash(loaded.bytes), source: loaded.source };
        result.scripts.push(script);
        if (!scriptsByName.has(name.toLowerCase())) scriptsByName.set(name.toLowerCase(), script);
        if (kind === 'cst') {
          const decoded = await parseScript('cst', loaded.bytes, cache),
            inspection = inspectParticleCST(decoded.facts.lines, name);
          script.analysis = scriptAnalysis(decoded);
          result.sites.push(...inspection.sites);
          result.edges.push(...inspection.edges);
          result.unresolved.push(...inspection.dynamic);
          result.errors.push(...inspection.errors);
        } else if (kind === 'fes' || kind === 'h') {
          const decoded = await parseScript(kind, loaded.bytes, cache);
          script.analysis = scriptAnalysis(decoded);
          texts.set(name.toLowerCase(), decoded.facts);
        } else {
          const namespace = kcsContainer(game, loaded.source?.path ?? name, name),
            inspection = await inspectKCS(loaded.bytes, namespace.container, { cache }),
            table = inspection.table;
          script.analysis = inspection.analysis;
          script.nativeCalls = inspection.calls.map((call) => ({
            ...call,
            table,
            semantic: abi.tables[table]?.entries[call.id]?.name ?? null,
          }));
          script.analysis.abiDeclarationsSha256 = surveyHash(
            inspection.calls.map((call) => abi.tables[table]?.entries[call.id] ?? null),
          );
          for (const call of inspection.calls) {
            const semantic = abi.tables[table]?.entries[call.id]?.name;
            if (semantic === 'particle.loadPlugin')
              result.references.push({
                source: name,
                kind: 'native-loader-definition',
                pc: call.pc,
                table,
                id: call.id,
                argumentWords: call.argumentWords,
                reason:
                  'Call arguments and reachability require the caller; this is not a game-use count',
              });
          }
          for (const value of inspection.strings)
            if (
              /\.ppi|particle3/i.test(value) ||
              result.plugins.some((p) => p.name === ppiName(value))
            )
              result.references.push({ source: name, kind: 'kcs-string-only', value });
          if (table === 'needs-review')
            result.unresolved.push({
              source: name,
              reason: 'KCS table namespace needs review',
              calls: inspection.calls.length,
            });
          script.table = table;
          script.tableBasis = namespace.basis;
          if (namespace.contexts?.length) script.tableContexts = namespace.contexts;
        }
      } catch (error) {
        result.errors.push({ source: name, reason: errorReason(error) });
      }
    }
  const scenes = new Set(result.scripts.filter((s) => s.kind === 'cst').map((s) => stem(s.name)));
  for (const [name, decoded] of texts) {
    const script = scriptsByName.get(name),
      includes = new Map();
    try {
      for (const [line, text] of decoded.text.split(/\r?\n/).entries())
        if (/\.ppi|particle3/i.test(text))
          result.references.push({
            source: name,
            line: line + 1,
            kind: 'fes-source-reference',
            value: text,
          });
      const program = parseProgram(decoded.bytes, {
        prepared: decoded.prepared,
        include: (name) => {
          const key = name.toLowerCase(),
            included = texts.get(key);
          includes.set(
            key,
            included
              ? {
                  sha256: hash(included.bytes),
                  prepared: included.prepared,
                }
              : null,
          );
          return included;
        },
      });
      const macros = new Map(
        program.macros
          .filter((row) => row.length > 1)
          .map(([name, value]) => [fesByteView(name), value]),
      );
      for (const [block, rows] of Object.entries(program.blocks))
        for (const [position, raw] of rows.entries()) {
          const body = commandBody(replaceFESMacros(raw, macros));
          if (!/^(?:particle3|strvar)\s/i.test(body)) continue;
          // FES strvar owns a raw string tail, not CST's balanced parameter
          // grammar. Only an exact bare scene assignment contributes an edge.
          const tokens = body.split(/\s+/);
          if (tokens[0]?.toLowerCase() === 'particle3')
            result.unresolved.push({
              source: name,
              block,
              position,
              kind: 'fes-forwarding-candidate',
              body,
              reason: 'Expanded FES command requires a proved external command receiver',
            });
          if (
            tokens[0]?.toLowerCase() === 'strvar' &&
            tokens.length === 3 &&
            scenes.has(stem(tokens[2] ?? ''))
          )
            result.roots.push({
              source: name,
              block,
              position,
              target: stem(tokens[2]) + '.cst',
              reason: 'FES literal scene assignment; may be conditional, menu or replay',
            });
        }
    } catch (error) {
      result.errors.push({ source: name, reason: errorReason(error) });
    } finally {
      script.includes = Object.fromEntries([...includes].sort(([a], [b]) => a.localeCompare(b)));
    }
  }
  const reachable = new Set(result.roots.map((root) => stem(root.target)));
  for (const root of ['start', 'default']) if (scenes.has(root)) reachable.add(root);
  for (let changed = true; changed; ) {
    changed = false;
    for (const edge of result.edges)
      if (
        edge.guard !== false &&
        reachable.has(stem(edge.source)) &&
        scenes.has(stem(edge.target)) &&
        !reachable.has(stem(edge.target))
      ) {
        reachable.add(stem(edge.target));
        changed = true;
      }
  }
  for (const site of result.sites) {
    site.entryPath =
      site.guard === false
        ? 'constant-false-guard'
        : reachable.has(stem(site.source))
          ? 'potential-from-entry'
          : 'not-established';
    if (site.kind === 'unresolved') result.unresolved.push(site);
    if (site.kind !== 'load') continue;
    const plugin = result.plugins.find((p) => p.name === site.plugin);
    site.identity = plugin
      ? {
          sha256: plugin.sha256,
          version: plugin.version,
          implemented: plugin.implemented,
          verified: plugin.verified,
        }
      : null;
  }
  for (const plugin of result.plugins) {
    const sites = result.sites.filter(
      (site) => site.kind === 'load' && site.plugin === plugin.name && site.guard !== false,
    );
    plugin.usage = !sites.length
      ? 'file-only'
      : sites.every(
            (site) =>
              site.sourceRole === 'example-name-hint' && site.entryPath !== 'potential-from-entry',
          )
        ? 'example-source-only'
        : 'scene-command';
    plugin.callSites = sites.length;
  }
  result.summary = {
    plugins: result.plugins.length,
    sceneCommands: result.sites.filter(
      (site) => site.kind === 'load' && site.sourceRole === 'scene-source' && site.guard !== false,
    ).length,
    controls: result.sites.filter((site) => site.kind === 'control').length,
    unresolved: result.unresolved.length,
    errors: result.errors.length,
    missingLibraries: result.sites.filter(
      (site) => site.kind === 'load' && site.guard !== false && !site.identity,
    ),
    missingImplementations: result.plugins
      .filter((p) => p.usage === 'scene-command' && !p.implemented)
      .map((p) => ({ name: p.name, sha256: p.sha256 })),
    unverifiedImplementations: result.plugins
      .filter((p) => p.usage === 'scene-command' && p.implemented && !p.verified)
      .map((p) => ({ name: p.name, sha256: p.sha256 })),
  };
  const rowsBySource = surveyRowsBySource(result),
    noRows = Object.fromEntries(surveyRowKinds.map((kind) => [kind, []]));
  for (const script of result.scripts) {
    if (!script.analysis) continue;
    const { sites, references, roots, edges, unresolved, errors } =
      rowsBySource.get(script.name.toLowerCase()) ?? noRows;
    script.analysis.callShapesSha256 = surveyHash({
      nativeCalls: script.nativeCalls,
      sites: sites.map(
        ({ identity: _identity, entryPath: _entryPath, sourceRole: _sourceRole, ...site }) => site,
      ),
      references,
      roots,
      edges,
      unresolved,
      errors,
    });
    script.analysis.contextSha256 = surveyHash({
      profile,
      executableSha256: result.executable?.sha256,
      table: script.table,
      tableBasis: script.tableBasis,
      tableContexts: script.tableContexts,
      abiDeclarationsSha256: script.analysis.abiDeclarationsSha256,
      includes: script.includes,
      sites,
      references,
      roots,
      edges,
      unresolved,
      errors,
      nativeCalls: script.nativeCalls,
    });
  }
  if (cache) result.analysisCache = cache.summary(cacheBefore);
  if (previous) result.delta = compareSurveys(result, previous);
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [directory, ...args] = process.argv.slice(2),
    outputAt = args.indexOf('--output');
  const usage =
    'Usage: node scripts/survey-ppi-usage.mjs <game-directory> [--output report.json] [--check] [--cache-dir DIR] [--compare REPORT_JSON]';
  if (!directory || directory.startsWith('-')) throw new Error(usage);
  for (let at = 0; at < args.length; at++) {
    if (args[at] === '--check') continue;
    if (
      ['--output', '--cache-dir', '--compare'].includes(args[at]) &&
      args[at + 1] &&
      !args[at + 1].startsWith('--')
    ) {
      at++;
      continue;
    }
    throw new Error(usage);
  }
  const cacheAt = args.indexOf('--cache-dir'),
    compareAt = args.indexOf('--compare'),
    cache = cacheAt >= 0 ? await ScriptParseCache.open(args[cacheAt + 1]) : undefined,
    previous = compareAt >= 0 ? JSON.parse(await readFile(args[compareAt + 1], 'utf8')) : undefined,
    report = await surveyPPIUsage(await nodeGame(directory), { cache, previous }),
    json = JSON.stringify(report, null, 2) + '\n';
  if (outputAt >= 0) {
    if (!args[outputAt + 1]) throw new Error('--output requires a path');
    await writeFile(args[outputAt + 1], json);
  } else process.stdout.write(json);
  if (
    args.includes('--check') &&
    (report.errors.length ||
      report.unresolved.length ||
      report.summary.missingLibraries.length ||
      report.summary.missingImplementations.length)
  )
    process.exitCode = 1;
}
