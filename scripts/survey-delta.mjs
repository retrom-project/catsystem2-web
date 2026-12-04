// SPDX-License-Identifier: MPL-2.0
import { scriptHash } from './script-parse-cache.mjs';

export const surveyHash = (value) => scriptHash(JSON.stringify(value) ?? 'null');

// Hash the current facts separately from cache provenance. A hit never means
// that the current executable, namespace, include environment or use is proved.
export function scriptAnalysis(parsed) {
  return {
    factsSha256: surveyHash(parsed.facts),
    ...(parsed.cache ? { cache: parsed.cache } : {}),
  };
}

export const surveyRowKinds = Object.freeze([
  'sites',
  'references',
  'roots',
  'edges',
  'unresolved',
  'errors',
]);

// Each collection is traversed once. Buckets retain the report's row order,
// including repeated sites; callers can hash them without global rescans.
export function surveyRowsBySource(report) {
  const index = new Map();
  for (const kind of surveyRowKinds)
    for (const row of report[kind]) {
      const source = row.source?.toLowerCase();
      if (source === undefined) continue;
      let bucket = index.get(source);
      if (!bucket) {
        bucket = Object.fromEntries(surveyRowKinds.map((kind) => [kind, []]));
        index.set(source, bucket);
      }
      bucket[kind].push(row);
    }
  return index;
}

const executableDigest = (report) =>
  typeof report.executable?.sha256 === 'string' && /^[\da-f]{64}$/i.test(report.executable.sha256)
    ? report.executable.sha256.toLowerCase()
    : null;
const profileIdentity = (report) =>
  typeof report.profile === 'string' && report.profile.length ? report.profile : null;

export function compareSurveys(current, previous) {
  if (!Array.isArray(current?.scripts) || !Array.isArray(previous?.scripts))
    throw new Error('Survey comparison requires two script inventories');
  const key = (row) => `${row.kind}:${row.name.toLowerCase()}`,
    before = new Map(previous.scripts.map((row) => [key(row), row])),
    beforeFacts = new Map(),
    now = new Set(current.scripts.map(key)),
    counts = {
      added: 0,
      removed: 0,
      contentChanged: 0,
      contentIdentical: 0,
      contentUnknown: 0,
      factsIdentical: 0,
      contextChanged: 0,
      contextUnchanged: 0,
      contextUnknown: 0,
      callShapesChanged: 0,
      originChanged: 0,
      sharedFactsOtherName: 0,
    },
    scripts = [];
  for (const row of previous.scripts) {
    const digest = row.analysis?.factsSha256;
    if (!digest) continue;
    const bucket = beforeFacts.get(digest) ?? [];
    bucket.push({ key: key(row), name: row.name });
    beforeFacts.set(digest, bucket);
  }
  for (const script of current.scripts) {
    const scriptKey = key(script),
      prior = before.get(scriptKey),
      shared = beforeFacts.get(script.analysis?.factsSha256) ?? [],
      content = prior
        ? typeof prior.sha256 === 'string' && typeof script.sha256 === 'string'
          ? prior.sha256 === script.sha256
            ? 'identical'
            : 'changed'
          : 'unknown'
        : 'added',
      facts =
        prior?.analysis?.factsSha256 && script.analysis?.factsSha256
          ? prior.analysis.factsSha256 === script.analysis.factsSha256
            ? 'identical'
            : 'changed'
          : 'unknown',
      context =
        prior?.analysis?.contextSha256 && script.analysis?.contextSha256
          ? prior.analysis.contextSha256 === script.analysis.contextSha256
            ? 'unchanged'
            : 'changed'
          : 'unknown',
      callShapes =
        prior?.analysis?.callShapesSha256 && script.analysis?.callShapesSha256
          ? prior.analysis.callShapesSha256 === script.analysis.callShapesSha256
            ? 'identical'
            : 'changed'
          : 'unknown',
      originChanged = Boolean(prior && surveyHash(prior.source) !== surveyHash(script.source));
    counts[
      content === 'added'
        ? 'added'
        : content === 'changed'
          ? 'contentChanged'
          : content === 'identical'
            ? 'contentIdentical'
            : 'contentUnknown'
    ]++;
    if (facts === 'identical') counts.factsIdentical++;
    counts[
      context === 'changed'
        ? 'contextChanged'
        : context === 'unchanged'
          ? 'contextUnchanged'
          : 'contextUnknown'
    ]++;
    if (callShapes === 'changed') counts.callShapesChanged++;
    if (originChanged) counts.originChanged++;
    const otherNames = shared.filter((row) => row.key !== scriptKey).map((row) => row.name);
    if (otherNames.length) counts.sharedFactsOtherName++;
    scripts.push({
      name: script.name,
      kind: script.kind,
      content,
      facts,
      context,
      callShapes,
      originChanged,
      ...(otherNames.length ? { sharedFactsOtherNames: otherNames } : {}),
    });
  }
  for (const script of previous.scripts)
    if (!now.has(key(script))) {
      counts.removed++;
      scripts.push({ name: script.name, kind: script.kind, content: 'removed' });
    }
  const currentExecutable = executableDigest(current),
    previousExecutable = executableDigest(previous),
    currentProfile = profileIdentity(current),
    previousProfile = profileIdentity(previous);
  return {
    scope:
      'Literal content, decoded facts and freshly classified static call contexts only; no ABI, admission, reachability or runtime acceptance is inherited.',
    executableChanged:
      currentExecutable && previousExecutable ? currentExecutable !== previousExecutable : null,
    profileChanged: currentProfile && previousProfile ? currentProfile !== previousProfile : null,
    counts,
    scripts,
  };
}
