// SPDX-License-Identifier: MPL-2.0
// Synchronizes and validates generated Native ABI and PPI summary sections in docs.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';
import { NATIVE_ABIS } from '../src/native/abi/index.mjs';
import { NATIVE_SEMANTICS } from '../src/native/abi/semantics.mjs';
import { nativeCatalog } from '../src/native/catalog.mjs';
import { PPI_IMPLEMENTATIONS } from '../src/ppi/plugins/index.mjs';
import { VERIFIED_PPI_VERSIONS } from '../src/ppi/verified-versions.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const fmtInt = (n) => n.toLocaleString('en-US');
const REFERENCE_PROFILES = Object.freeze([
  'sdk-4.01-engine-2.6.1.74',
  'nekopara-vol3-engine-2.6.1.76',
]);
const PROSE_ANTI_DRIFT_DOCS = Object.freeze([
  'docs/native/native-abi-data.md',
  'docs/status-and-design.md',
]);
const STALE_RECOVERED_PROSE_PATTERNS = Object.freeze([
  /\bMain\s+(\d+)\s+stays\s+(?:guarded|unknown)\b/gi,
  /\bMain\s+(\d+)\s+(?:is|remains)\s+(?:still\s+)?(?:guarded|unproved)\b/gi,
  /\bunproved\s*(\d+)\b/gi,
  /Main\s*(\d+)[^。\n]*处于\s*guard\s*状态/gi,
]);

export function referenceRecoveredMainIds() {
  const recovered = new Set();
  for (const profile of REFERENCE_PROFILES) {
    if (!Object.hasOwn(NATIVE_ABIS, profile)) continue;
    for (const slot of nativeCatalog(profile, 'main')) {
      if (slot.status === 'recovered') recovered.add(slot.id);
    }
  }
  return recovered;
}

export function validateProseAntiDrift(
  content,
  relPath,
  recoveredIds = referenceRecoveredMainIds(),
) {
  const violations = [];
  for (const pattern of STALE_RECOVERED_PROSE_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of content.matchAll(pattern)) {
      const id = Number(match[1]);
      if (!Number.isInteger(id) || !recoveredIds.has(id)) continue;
      const line = content.slice(0, match.index).split('\n').length;
      violations.push(`${relPath}:${line} claims recovered Main ${id} is stale: "${match[0]}"`);
    }
  }
  if (violations.length) {
    throw new Error(
      `Stale ABI prose contradicts recovered reference slots:\n${violations.join('\n')}`,
    );
  }
}

function compareVersion(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function collectNativeDocsStats() {
  const semantics = {
    main: Object.keys(NATIVE_SEMANTICS.main).length,
    generic: Object.keys(NATIVE_SEMANTICS.generic).length,
    particleV1: Object.keys(NATIVE_SEMANTICS['particle-v1']).length,
    particleV2: Object.keys(NATIVE_SEMANTICS['particle-v2']).length,
  };

  const profiles = Object.entries(NATIVE_ABIS)
    .map(([profile, abi]) => {
      const main = nativeCatalog(profile, 'main');
      const generic = nativeCatalog(profile, 'generic');
      const particleV1 = nativeCatalog(profile, 'particle-v1');
      const particleV2 = nativeCatalog(profile, 'particle-v2');
      const counts = {
        recovered: 0,
        declared: 0,
        reserved: 0,
        constantZero: 0,
        unknown: 0,
      };
      for (const slot of main) {
        if (slot.status === 'recovered') counts.recovered++;
        else if (slot.status === 'declared') counts.declared++;
        else if (slot.status === 'reserved') counts.reserved++;
        else if (slot.status === 'constant-zero') counts.constantZero++;
        else counts.unknown++;
      }
      const auxTotal = generic.length + particleV1.length + particleV2.length;
      return {
        profile,
        version: abi.engineVersion,
        mainSlots: main.length,
        ...counts,
        aux: `${generic.length} / ${particleV1.length} / ${particleV2.length}`,
        totalSlots: main.length + auxTotal,
      };
    })
    .sort((a, b) => compareVersion(a.version, b.version) || a.profile.localeCompare(b.profile));

  const versions = [...new Set(profiles.map((p) => p.version))].sort(compareVersion);
  const totalSlots = profiles.reduce((sum, p) => sum + p.totalSlots, 0);
  const sdk74 = profiles.find((p) => p.profile === 'sdk-4.01-engine-2.6.1.74')?.totalSlots ?? 0;
  const game76 =
    profiles.find((p) => p.profile === 'nekopara-vol3-engine-2.6.1.76')?.totalSlots ?? 0;

  const ppiEntries = Object.entries(PPI_IMPLEMENTATIONS);
  const ppiVariantCount = ppiEntries.reduce(
    (sum, [, impl]) => sum + (impl?.variants ? Object.keys(impl.variants).length : 0),
    0,
  );
  const ppi = {
    plugins: ppiEntries.length,
    variants: ppiVariantCount,
    verifiedVersions: VERIFIED_PPI_VERSIONS.length,
    verifiedPluginNames: new Set(VERIFIED_PPI_VERSIONS.map((v) => v.name)).size,
  };

  return {
    semantics,
    profiles,
    versions,
    totalSlots,
    sdk74AndGame76Slots: sdk74 + game76,
    ppi,
  };
}

function renderNativeAbiDataBlock(stats) {
  const { semantics, profiles, versions, totalSlots, sdk74AndGame76Slots } = stats;
  const rows = profiles.map(
    (p) =>
      `| ${p.version} | \`${p.profile}\` | ${p.mainSlots} | ${p.recovered} | ${p.declared} | ${p.reserved} | ${p.constantZero} | ${p.unknown} | ${p.aux} |`,
  );
  return [
    '<!-- GENERATED:NATIVE-ABI-DATA:START -->',
    `Native meanings live once in`,
    `[semantics.mjs](../../src/native/abi/semantics.mjs), indexed by table namespace and`,
    `numeric ID. Main, generic/MOT and the two particle namespaces remain separate.`,
    `The catalog contains ${fmtInt(semantics.main)} reviewed main meanings and ${semantics.generic}/${semantics.particleV1}/${semantics.particleV2} auxiliary meanings.`,
    `These are the union of the registered engines' recovered declarations, not a`,
    `list of functions enabled in every engine. Project descriptive names do not`,
    `claim to recover the compiler's original symbols.`,
    '',
    `The dedicated engine modules [2.6.1.23.mjs](../../src/native/abi/2.6.1.23.mjs),`,
    `[2.6.1.63.mjs](../../src/native/abi/2.6.1.63.mjs),`,
    `[2.6.1.67.mjs](../../src/native/abi/2.6.1.67.mjs),`,
    `[2.6.1.74.mjs](../../src/native/abi/2.6.1.74.mjs) and`,
    `[2.6.1.76.mjs](../../src/native/abi/2.6.1.76.mjs), together with the profile`,
    `registrations in [index.mjs](../../src/native/abi/index.mjs), register`,
    `${profiles.length} explicit profiles across ${versions.length} engine versions`,
    `(${versions.map((v) => `\`${v}\``).join(', ')}). Unregistered \`2.3.x\`/\`2.5.x\`/\`2.6.x\` unpacked`,
    `executables may additionally derive a runtime ABI through PE static anchor`,
    `analysis (\`deriveRuntimeNativeABI\`) while preserving fail-closed guards on`,
    `unproved slots.`,
    '',
    '| Version | Profile | Main slots | Recovered | Declared | Reserved | Constant zero | Unknown | Generic / particle v1 / v2 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    ...rows,
    '',
    `The static registry represents ${fmtInt(totalSlots)} slots across ${profiles.length} profiles,`,
    `including ${fmtInt(sdk74AndGame76Slots)} SDK74/Game76 baseline slots.`,
    `This block is synchronized by \`node scripts/native-abi-docs.mjs --write\` and`,
    `verified in CI by \`node scripts/native-abi-docs.mjs --check\`.`,
    '<!-- GENERATED:NATIVE-ABI-DATA:END -->',
  ].join('\n');
}

function renderNativeCompatibilityBlock(stats) {
  const { semantics, profiles, versions, totalSlots } = stats;
  return [
    '<!-- GENERATED:NATIVE-COMPATIBILITY-SUMMARY:START -->',
    `Reviewed table/ID meanings and signatures live once in`,
    `\`src/native/abi/semantics.mjs\` (${fmtInt(semantics.main)} main meanings and`,
    `${semantics.generic}/${semantics.particleV1}/${semantics.particleV2} auxiliary meanings).`,
    `The engine modules (\`2.6.1.23.mjs\`, \`2.6.1.63.mjs\`, \`2.6.1.67.mjs\`, \`2.6.1.74.mjs\`,`,
    `\`2.6.1.76.mjs\`) and \`src/native/abi/index.mjs\` explicitly register ${profiles.length}`,
    `profiles across ${versions.length} engine versions (${fmtInt(totalSlots)} total slots),`,
    `with PE-anchor dynamic ABI derivation (\`deriveRuntimeNativeABI\`) available for`,
    `unregistered unpacked \`2.3.x\`/\`2.5.x\`/\`2.6.x\` executables. The ABI loader resolves`,
    `complete main, generic and particle tables and freezes all data. Unknown slots`,
    `and stubs never inherit another engine's meaning. See`,
    `[the registration contract](native-abi-data.md).`,
    '<!-- GENERATED:NATIVE-COMPATIBILITY-SUMMARY:END -->',
  ].join('\n');
}

function renderNativeCompatibilityBaselineTableBlock(stats) {
  const sdk74 = stats.profiles.find((p) => p.profile === 'sdk-4.01-engine-2.6.1.74');
  const game76 = stats.profiles.find((p) => p.profile === 'nekopara-vol3-engine-2.6.1.76');
  if (!sdk74 || !game76) {
    throw new Error('Missing baseline SDK74 or Game76 profile in NATIVE_ABIS');
  }
  const row = (label, p) =>
    `| ${label} | ${fmtInt(p.mainSlots)} | ${fmtInt(p.recovered)} | ${fmtInt(p.declared)} | ${fmtInt(p.reserved)} | ${fmtInt(p.constantZero)} | ${fmtInt(p.unknown)} |`;
  return [
    '<!-- GENERATED:NATIVE-COMPATIBILITY-BASELINE-TABLE:START -->',
    '| Main table | Slots | Recovered | Declared | Original no-op | Original constant zero | Unknown |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    row('SDK / 2.6.1.74', sdk74),
    row('Game / 2.6.1.76', game76),
    '<!-- GENERATED:NATIVE-COMPATIBILITY-BASELINE-TABLE:END -->',
  ].join('\n');
}

function renderPpiSummaryBlock(stats) {
  const { ppi } = stats;
  return [
    '<!-- GENERATED:PPI-COVERAGE-SUMMARY:START -->',
    `Product PPI execution is JavaScript. [Particles](../../src/particles.mjs) owns`,
    `banks and clocks; [JSPluginRuntime](../../src/ppi/js-runtime.mjs) owns module statics,`,
    `private particle state, RNG and lifecycle. The ${ppi.plugins} implemented plugin`,
    `algorithms (with ${ppi.variants} named compatibility variants) live under`,
    `[src/ppi/plugins](../../src/ppi/plugins), backed by ${ppi.verifiedVersions} verified DLL`,
    `version records across ${ppi.verifiedPluginNames} plugin names in`,
    `[verified-versions.mjs](../../src/ppi/verified-versions.mjs). StageRenderer owns textures,`,
    `geometry submission and the common destination/depth target. No DLL is mapped,`,
    `initialized or executed by the product plugin path.`,
    '<!-- GENERATED:PPI-COVERAGE-SUMMARY:END -->',
  ].join('\n');
}

function replaceMarkedSection(content, startMarker, endMarker, replacement, relPath) {
  const start = content.indexOf(startMarker);
  const end = content.indexOf(endMarker);
  if (start < 0 || end < 0 || end < start) {
    throw new Error(`Missing or malformed markers ${startMarker}..${endMarker} in ${relPath}`);
  }
  return `${content.slice(0, start)}${replacement}${content.slice(end + endMarker.length)}`;
}

export async function syncNativeABIDocs({ write = false, check = false } = {}) {
  const stats = collectNativeDocsStats();
  const targets = [
    {
      relPath: 'docs/native/native-abi-data.md',
      sections: [
        {
          start: '<!-- GENERATED:NATIVE-ABI-DATA:START -->',
          end: '<!-- GENERATED:NATIVE-ABI-DATA:END -->',
          block: renderNativeAbiDataBlock(stats),
        },
      ],
    },
    {
      relPath: 'docs/native/native-compatibility.md',
      sections: [
        {
          start: '<!-- GENERATED:NATIVE-COMPATIBILITY-SUMMARY:START -->',
          end: '<!-- GENERATED:NATIVE-COMPATIBILITY-SUMMARY:END -->',
          block: renderNativeCompatibilityBlock(stats),
        },
        {
          start: '<!-- GENERATED:NATIVE-COMPATIBILITY-BASELINE-TABLE:START -->',
          end: '<!-- GENERATED:NATIVE-COMPATIBILITY-BASELINE-TABLE:END -->',
          block: renderNativeCompatibilityBaselineTableBlock(stats),
        },
      ],
    },
    {
      relPath: 'docs/subsystems/ppi-compatibility.md',
      sections: [
        {
          start: '<!-- GENERATED:PPI-COVERAGE-SUMMARY:START -->',
          end: '<!-- GENERATED:PPI-COVERAGE-SUMMARY:END -->',
          block: renderPpiSummaryBlock(stats),
        },
      ],
    },
  ];

  const stale = [];
  for (const target of targets) {
    const absPath = path.join(root, target.relPath);
    const current = await readFile(absPath, 'utf8');
    let updated = current;
    for (const section of target.sections) {
      updated = replaceMarkedSection(
        updated,
        section.start,
        section.end,
        section.block,
        target.relPath,
      );
    }
    const formatted = await format(updated, {
      ...(await resolveConfig(absPath)),
      filepath: absPath,
    });
    if (write && formatted !== current) {
      await writeFile(absPath, formatted);
    }
    if (check && formatted !== current) {
      stale.push(target.relPath);
    }
  }
  if (stale.length) {
    throw new Error(
      `Native ABI / PPI documentation is stale (${stale.join(', ')}); run node scripts/native-abi-docs.mjs --write`,
    );
  }
  if (check) {
    const recoveredIds = referenceRecoveredMainIds();
    for (const relPath of PROSE_ANTI_DRIFT_DOCS) {
      const content = await readFile(path.join(root, relPath), 'utf8');
      validateProseAntiDrift(content, relPath, recoveredIds);
    }
  }
  return stats;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes('--write');
  const check = process.argv.includes('--check');
  const stats = await syncNativeABIDocs({ write, check });
  console.log(
    JSON.stringify(
      {
        semantics: stats.semantics,
        profiles: stats.profiles.length,
        versions: stats.versions.length,
        totalSlots: stats.totalSlots,
        ppi: stats.ppi,
      },
      null,
      2,
    ),
  );
}
