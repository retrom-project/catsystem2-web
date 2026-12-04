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

export function compareSurveys(current, previous) {
  if (!Array.isArray(current?.scripts) || !Array.isArray(previous?.scripts))
    throw new Error('Survey comparison requires two script inventories');
  const key = (row) => `${row.kind}:${row.name.toLowerCase()}`,
    before = new Map(previous.scripts.map((row) => [key(row), row])),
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
  for (const script of current.scripts) {
    const prior = before.get(key(script)),
      shared = previous.scripts.filter(
        (row) =>
          row.analysis?.factsSha256 && row.analysis.factsSha256 === script.analysis?.factsSha256,
      ),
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
    const otherNames = shared.filter((row) => key(row) !== key(script)).map((row) => row.name);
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
  return {
    scope:
      'Literal content, decoded facts and freshly classified static call contexts only; no ABI, admission, reachability or runtime acceptance is inherited.',
    executableChanged: surveyHash(current.executable) !== surveyHash(previous.executable),
    profileChanged: current.profile !== previous.profile,
    counts,
    scripts,
  };
}
